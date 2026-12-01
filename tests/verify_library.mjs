#!/usr/bin/env node
/**
 * Virtual Library Integration & Verification Suite
 * Covers:
 *  a. Data integrity (data/books.csv & data/books.json: 1,000 books, schema, unique IDs/titles)
 *  b. Related books graph (getRelatedBooksGraph across all 1,000 books + fallback)
 *  c. Search relevance & performance (< 50ms avg across Japanese/partial/synonym/author/AND queries)
 *  d. Daily recommendations (10 consecutive days vary, same-day deterministic)
 *  e. Visual assets (manifest.json + 5 valid JPEGs > 10KB)
 *  f. HTTP server endpoints & static/asset serving (ephemeral port, all HTTP 200)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const REQUIRED_COLUMNS = [
  'id',
  'title',
  'author',
  'category',
  'sub_category',
  'published_year',
  'shelf_code',
  'keywords',
  'summary',
  'related_ids',
  'related_reasons',
  'recommended_seed',
  'cover_prompt',
  'pages',
  'rating',
  'availability',
];

const EXPECTED_SCENES = [
  { id: 'entrance', filename: 'scene_entrance.jpg' },
  { id: 'stacks', filename: 'scene_stacks.jpg' },
  { id: 'reading', filename: 'scene_reading_room.jpg' },
  { id: 'constellation', filename: 'scene_archive_constellation.jpg' },
  { id: 'evening', filename: 'scene_evening_atrium.jpg' },
];

const results = [];

async function runCheck(code, name, fn) {
  const start = performance.now();
  try {
    const detail = await fn();
    const elapsed = (performance.now() - start).toFixed(1);
    results.push({ code, name, passed: true, elapsed, detail });
    console.log(`[PASS] (${code}) ${name} (${elapsed}ms)${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    const elapsed = (performance.now() - start).toFixed(1);
    results.push({ code, name, passed: false, elapsed, error: err });
    console.error(`[FAIL] (${code}) ${name} (${elapsed}ms)`);
    console.error(`       ${err?.message || err}`);
  }
}

function isValidJpeg(buf) {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function katakanaToHiragana(str) {
  return str.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

async function waitForHealth(baseUrl, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return res;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become healthy within ${timeoutMs}ms: ${lastErr?.message || lastErr}`);
}

async function main() {
  console.log('=== Virtual Library Integration Verification ===');
  console.log(`Project root: ${ROOT_DIR}\n`);

  const enginePath = path.join(ROOT_DIR, 'public/js/library_engine.js');
  let engine;
  try {
    engine = await import(pathToFileURL(enginePath).href);
  } catch (err) {
    console.error(`[FATAL] Failed to import library_engine.js at ${enginePath}: ${err.message}`);
    process.exit(1);
  }

  for (const fnName of [
    'parseBooksCSV',
    'serializeBooksCSV',
    'getDailyRecommendations',
    'searchBooks',
    'getRelatedBooksGraph',
  ]) {
    assert.equal(
      typeof engine[fnName],
      'function',
      `library_engine.js must export function ${fnName}`
    );
  }

  let csvBooks = [];
  let jsonBooks = [];

  // (a) Data integrity
  await runCheck('a', 'Data integrity (data/books.csv & data/books.json)', async () => {
    const csvPath = path.join(ROOT_DIR, 'data/books.csv');
    const jsonPath = path.join(ROOT_DIR, 'data/books.json');

    const [csvRawBuf, jsonRaw] = await Promise.all([
      fs.readFile(csvPath),
      fs.readFile(jsonPath, 'utf8'),
    ]);

    // Check UTF-8 BOM on CSV
    assert.ok(
      csvRawBuf.length >= 3 &&
        csvRawBuf[0] === 0xef &&
        csvRawBuf[1] === 0xbb &&
        csvRawBuf[2] === 0xbf,
      'data/books.csv must be UTF-8 with BOM'
    );

    const csvText = csvRawBuf.toString('utf8');
    csvBooks = engine.parseBooksCSV(csvText);
    const parsedJson = JSON.parse(jsonRaw);
    jsonBooks = Array.isArray(parsedJson) ? parsedJson : parsedJson.books;

    assert.equal(csvBooks.length, 1000, `Expected 1000 books in CSV, got ${csvBooks.length}`);
    assert.equal(jsonBooks.length, 1000, `Expected 1000 books in JSON, got ${jsonBooks.length}`);

    const csvIdSet = new Set();
    const csvTitleSet = new Set();
    const categories = new Set();

    for (let i = 0; i < csvBooks.length; i++) {
      const b = csvBooks[i];
      for (const col of REQUIRED_COLUMNS) {
        const val = b[col];
        assert.ok(
          val !== undefined && val !== null && String(val).trim() !== '',
          `CSV row ${i + 1} (${b.id || 'unknown'}) missing required column "${col}"`
        );
      }
      assert.ok(!csvIdSet.has(b.id), `Duplicate ID in CSV: ${b.id}`);
      assert.ok(!csvTitleSet.has(b.title), `Duplicate title in CSV: ${b.title}`);
      csvIdSet.add(b.id);
      csvTitleSet.add(b.title);
      categories.add(b.category);
    }

    const jsonIdSet = new Set();
    for (let i = 0; i < jsonBooks.length; i++) {
      const b = jsonBooks[i];
      for (const col of REQUIRED_COLUMNS) {
        const val = b[col];
        assert.ok(
          val !== undefined && val !== null && String(val).trim() !== '',
          `JSON index ${i} (${b.id || 'unknown'}) missing required column "${col}"`
        );
      }
      assert.ok(!jsonIdSet.has(b.id), `Duplicate ID in JSON: ${b.id}`);
      assert.ok(csvIdSet.has(b.id), `JSON ID ${b.id} not found in CSV`);
      jsonIdSet.add(b.id);
    }

    // Verify related_ids references in CSV
    for (const b of csvBooks) {
      const relIds = Array.isArray(b.relatedIds)
        ? b.relatedIds
        : String(b.related_ids)
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean);
      const uniqueRel = new Set(relIds);
      assert.equal(uniqueRel.size, 3, `Book ${b.id} must have 3 distinct related_ids, got ${relIds.join(',')}`);
      assert.ok(!uniqueRel.has(b.id), `Book ${b.id} self-references in related_ids`);
      for (const rid of uniqueRel) {
        assert.ok(csvIdSet.has(rid), `Book ${b.id} references nonexistent related_id ${rid}`);
      }
    }

    // Round-trip CSV serialization check
    const reserialized = engine.serializeBooksCSV(csvBooks);
    assert.ok(reserialized.startsWith('\uFEFF'), 'serializeBooksCSV must include UTF-8 BOM');
    const reparsed = engine.parseBooksCSV(reserialized);
    assert.equal(reparsed.length, 1000, 'Round-trip parseBooksCSV(serializeBooksCSV()) must yield 1000 books');
    assert.equal(reparsed[0].id, csvBooks[0].id);
    assert.equal(reparsed[999].title, csvBooks[999].title);

    return `1,000 CSV & JSON records valid, ${categories.size} categories, 0 missing/duplicates, CSV round-trip OK`;
  });

  // (b) Related books graph for all 1,000 books
  await runCheck('b', 'Related books graph (all 1,000 books + missing-link fallback)', async () => {
    assert.equal(csvBooks.length, 1000, 'Prerequisite: csvBooks loaded');
    const idMap = new Map(csvBooks.map((b) => [b.id, b]));

    let totalEdges = 0;
    let secondaryEdgeGraphs = 0;

    for (const book of csvBooks) {
      const graph = engine.getRelatedBooksGraph(csvBooks, book.id);
      assert.ok(graph && graph.center, `Graph missing center for ${book.id}`);
      assert.equal(graph.center.id, book.id, `Graph center mismatch for ${book.id}`);
      assert.ok(Array.isArray(graph.nodes), `Graph nodes not array for ${book.id}`);
      assert.equal(graph.nodes.length, 4, `Graph for ${book.id} expected 4 nodes (1 center + 3 related), got ${graph.nodes.length}`);

      const centerNodes = graph.nodes.filter((n) => n.isCenter);
      const relatedNodes = graph.nodes.filter((n) => !n.isCenter);
      assert.equal(centerNodes.length, 1, `Graph for ${book.id} must have exactly 1 center node`);
      assert.equal(relatedNodes.length, 3, `Graph for ${book.id} must have exactly 3 related nodes`);

      const nodeIds = new Set(graph.nodes.map((n) => n.id));
      assert.equal(nodeIds.size, 4, `Graph for ${book.id} has duplicate node IDs`);
      for (const nid of nodeIds) {
        assert.ok(idMap.has(nid), `Graph for ${book.id} contains unknown book ID ${nid}`);
      }

      assert.ok(Array.isArray(graph.edges), `Graph edges not array for ${book.id}`);
      assert.ok(graph.edges.length >= 3, `Graph for ${book.id} must have >= 3 edges, got ${graph.edges.length}`);

      const primaryEdges = graph.edges.filter((e) => e.isPrimary !== false && (e.source === book.id || e.target === book.id));
      assert.ok(primaryEdges.length >= 3, `Graph for ${book.id} must have 3 primary edges`);
      for (const e of primaryEdges) {
        assert.ok(e.label && String(e.label).trim().length > 0, `Primary edge missing label for ${book.id}`);
        assert.ok(typeof e.score === 'number' && !Number.isNaN(e.score), `Primary edge missing numeric score for ${book.id}`);
      }

      totalEdges += graph.edges.length;
      if (graph.edges.length > 3) secondaryEdgeGraphs++;
    }

    // Fallback test when related_ids is cleared on a book
    const mutated = csvBooks.map((b, idx) =>
      idx === 0
        ? { ...b, related_ids: '', relatedIds: [], related_reasons: '', relatedDetails: [] }
        : b
    );
    const fallbackGraph = engine.getRelatedBooksGraph(mutated, mutated[0].id);
    assert.equal(fallbackGraph.nodes.length, 4, 'Fallback graph must still return 4 nodes when related_ids is empty');
    assert.ok(fallbackGraph.edges.length >= 3, 'Fallback graph must still return >= 3 edges');

    return `All 1,000 graphs valid (avg ${(totalEdges / 1000).toFixed(2)} edges, ${secondaryEdgeGraphs} with secondary links, fallback OK)`;
  });

  // (c) Search relevance & speed
  await runCheck('c', 'Keyphrase search speed (<50ms avg) & relevance', async () => {
    assert.equal(csvBooks.length, 1000, 'Prerequisite: csvBooks loaded');

    const sampleBook = csvBooks[42];
    const sampleBook2 = csvBooks[300];
    const titlePartial = sampleBook.title.slice(0, Math.min(4, sampleBook.title.length));
    const sampleKeywords = Array.isArray(sampleBook2.keywordsList)
      ? sampleBook2.keywordsList
      : String(sampleBook2.keywords).split('|').map((s) => s.trim()).filter(Boolean);
    const multiAndQuery = `${sampleBook2.author} ${sampleKeywords[0] || sampleBook2.category}`;

    // Find a book with katakana in title or keywords for kana equivalence check
    const katakanaBook = csvBooks.find((b) => /[\u30a1-\u30f6]{2,}/.test(`${b.title} ${b.keywords}`));
    let kanaQuery = 'みすてりー';
    if (katakanaBook) {
      const m = `${katakanaBook.title} ${katakanaBook.keywords}`.match(/[\u30a1-\u30f6]{2,}/);
      if (m) kanaQuery = katakanaToHiragana(m[0]);
    }

    const testCases = [
      { label: 'Japanese keyword (宇宙)', query: '宇宙', minHits: 1 },
      { label: 'Japanese keyword (建築)', query: '建築', minHits: 1 },
      { label: 'Partial title match', query: titlePartial, minHits: 1, mustIncludeId: sampleBook.id },
      { label: 'Synonym/thesaurus (AI)', query: 'AI', minHits: 1 },
      { label: 'Synonym/thesaurus (ミステリー)', query: 'ミステリー', minHits: 1 },
      { label: 'Author search', query: sampleBook.author, minHits: 1, mustIncludeId: sampleBook.id },
      { label: 'Multi-word AND', query: multiAndQuery, minHits: 1, mustIncludeId: sampleBook2.id },
      { label: `Hiragana/Katakana (${kanaQuery})`, query: kanaQuery, minHits: 1 },
    ];

    const timings = [];
    for (const tc of testCases) {
      const t0 = performance.now();
      const res = engine.searchBooks(csvBooks, tc.query, {
        category: 'all',
        sort: 'relevance',
        limit: 1000,
      });
      const dt = performance.now() - t0;
      timings.push(dt);

      assert.ok(res && Array.isArray(res.results), `searchBooks invalid response for "${tc.query}"`);
      assert.ok(
        res.total >= tc.minHits && res.results.length >= tc.minHits,
        `Query "${tc.label}" (${tc.query}) expected >= ${tc.minHits} hits, got ${res.total}`
      );
      if (tc.mustIncludeId) {
        const found = res.results.some((r) => r.book.id === tc.mustIncludeId);
        assert.ok(found, `Query "${tc.label}" (${tc.query}) should include ${tc.mustIncludeId}`);
      }
    }

    // Category filter check
    const catName = sampleBook.category;
    const catRes = engine.searchBooks(csvBooks, '', { category: catName, sort: 'rating', limit: 1000 });
    assert.ok(catRes.total > 0, `Category filter for "${catName}" returned 0 books`);
    assert.ok(
      catRes.results.every((r) => r.book.category === catName),
      `Category filter leaked non-matching category for "${catName}"`
    );

    const avgMs = timings.reduce((a, b) => a + b, 0) / timings.length;
    const maxMs = Math.max(...timings);
    assert.ok(avgMs < 50, `Average search latency ${avgMs.toFixed(2)}ms exceeded 50ms threshold`);

    return `${testCases.length} queries passed, avg ${avgMs.toFixed(2)}ms (max ${maxMs.toFixed(2)}ms < 50ms)`;
  });

  // (d) Daily recommendations across 10 consecutive days
  await runCheck('d', 'Daily recommendations (10 consecutive days variation & determinism)', async () => {
    assert.equal(csvBooks.length, 1000, 'Prerequisite: csvBooks loaded');

    const dates = [];
    for (let day = 1; day <= 10; day++) {
      dates.push(`2026-05-${String(day).padStart(2, '0')}`);
    }

    const signatures = new Set();
    const featuredIds = new Set();
    let prevSig = null;

    for (const dateStr of dates) {
      const rec1 = engine.getDailyRecommendations(csvBooks, dateStr, 4);
      const rec2 = engine.getDailyRecommendations(csvBooks, dateStr, 4);

      assert.ok(rec1 && rec1.featured && rec1.featured.id, `Missing featured book for ${dateStr}`);
      assert.ok(Array.isArray(rec1.picks) && rec1.picks.length >= 3, `Expected >= 3 picks for ${dateStr}`);
      assert.ok(rec1.theme && String(rec1.theme).trim().length > 0, `Missing theme for ${dateStr}`);
      assert.ok(rec1.curatorNote && String(rec1.curatorNote).trim().length > 0, `Missing curatorNote for ${dateStr}`);

      const sig1 = [rec1.featured.id, ...rec1.picks.map((b) => b.id)].join(',');
      const sig2 = [rec2.featured.id, ...rec2.picks.map((b) => b.id)].join(',');
      assert.equal(sig1, sig2, `Non-deterministic recommendations for ${dateStr}: ${sig1} vs ${sig2}`);
      assert.equal(rec1.theme, rec2.theme, `Non-deterministic theme for ${dateStr}`);

      assert.notEqual(sig1, prevSig, `Consecutive day ${dateStr} repeated identical picks`);
      prevSig = sig1;
      signatures.add(sig1);
      featuredIds.add(rec1.featured.id);
    }

    assert.equal(
      signatures.size,
      10,
      `Expected 10 distinct daily recommendation sets across 10 days, got ${signatures.size}`
    );
    assert.ok(
      featuredIds.size >= 8,
      `Expected varied featured books across 10 days, got only ${featuredIds.size} unique featured IDs`
    );

    return `10/10 distinct daily sets, ${featuredIds.size}/10 unique featured books, deterministic verified`;
  });

  // (e) Visual assets & manifest
  await runCheck('e', 'Visual assets (manifest.json & 5 valid JPEGs > 10KB)', async () => {
    const manifestPath = path.join(ROOT_DIR, 'public/assets/manifest.json');
    const manifestRaw = await fs.readFile(manifestPath, 'utf8');
    const manifest = JSON.parse(manifestRaw);

    assert.ok(Array.isArray(manifest.scenes), 'manifest.json must contain a "scenes" array');
    assert.equal(manifest.scenes.length, 5, `manifest.json must define 5 scenes, got ${manifest.scenes.length}`);

    const sceneIds = new Set(manifest.scenes.map((s) => s.id));
    const sizes = [];

    for (const exp of EXPECTED_SCENES) {
      assert.ok(sceneIds.has(exp.id), `manifest.json missing scene id "${exp.id}"`);
      const imgPath = path.join(ROOT_DIR, 'public/assets', exp.filename);
      const buf = await fs.readFile(imgPath);
      assert.ok(
        buf.length > 10 * 1024,
        `${exp.filename} is too small (${buf.length} bytes <= 10KB)`
      );
      assert.ok(
        isValidJpeg(buf),
        `${exp.filename} does not have valid JPEG magic bytes (FF D8 FF)`
      );
      sizes.push(`${exp.filename}:${Math.round(buf.length / 1024)}KB`);
    }

    for (const sc of manifest.scenes) {
      assert.ok(
        sc.file && (sc.file.startsWith('./assets/') || sc.file.startsWith('/assets/')),
        `Scene ${sc.id} has invalid file path "${sc.file}"`
      );
      const rel = sc.file.replace(/^\.?\//, '');
      await fs.access(path.join(ROOT_DIR, 'public', rel));
    }

    return `manifest.json valid, 5 JPEGs OK (${sizes.join(', ')})`;
  });

  // (f) HTTP Server integration test on ephemeral port
  await runCheck('f', 'HTTP server endpoints, frontend assets & 5 images (HTTP 200)', async () => {
    const port = await getFreePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    const serverPath = path.join(ROOT_DIR, 'server/server.mjs');

    let serverLogs = '';
    const child = spawn(process.execPath, [serverPath], {
      cwd: ROOT_DIR,
      env: { ...process.env, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (d) => (serverLogs += d.toString()));
    child.stderr.on('data', (d) => (serverLogs += d.toString()));

    try {
      await waitForHealth(baseUrl, 10000);

      // 1. /api/health
      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.equal(healthRes.status, 200, 'GET /api/health must return 200');
      const healthJson = await healthRes.json();
      assert.ok(healthJson, 'GET /api/health returned empty JSON');

      // 2. /api/books
      const booksRes = await fetch(`${baseUrl}/api/books`);
      assert.equal(booksRes.status, 200, 'GET /api/books must return 200');
      const booksPayload = await booksRes.json();
      const apiBooks = Array.isArray(booksPayload) ? booksPayload : booksPayload.books;
      assert.equal(apiBooks.length, 1000, `GET /api/books expected 1000 books, got ${apiBooks?.length}`);

      // 3. /api/recommendations
      const recRes = await fetch(`${baseUrl}/api/recommendations?date=2026-05-01`);
      assert.equal(recRes.status, 200, 'GET /api/recommendations must return 200');
      const recJson = await recRes.json();
      assert.ok(recJson.featured && Array.isArray(recJson.picks), 'GET /api/recommendations invalid shape');

      // 4. /api/books/BK-0001/graph
      const graphRes = await fetch(`${baseUrl}/api/books/BK-0001/graph`);
      assert.equal(graphRes.status, 200, 'GET /api/books/BK-0001/graph must return 200');
      const graphJson = await graphRes.json();
      assert.equal(graphJson.nodes.length, 4, 'GET /api/books/BK-0001/graph expected 4 nodes');
      assert.ok(graphJson.edges.length >= 3, 'GET /api/books/BK-0001/graph expected >= 3 edges');

      // 5. /api/books/export.csv
      const exportRes = await fetch(`${baseUrl}/api/books/export.csv`);
      assert.equal(exportRes.status, 200, 'GET /api/books/export.csv must return 200');
      const exportCsv = await exportRes.text();
      const exportedBooks = engine.parseBooksCSV(exportCsv);
      assert.equal(exportedBooks.length, 1000, `GET /api/books/export.csv expected 1000 books, got ${exportedBooks.length}`);

      // 6. Frontend static assets
      const staticPaths = [
        '/',
        '/css/styles.css',
        '/js/app.js',
        '/js/library_engine.js',
        '/js/scene_controller.js',
        '/js/graph.js',
        '/assets/manifest.json',
      ];
      for (const p of staticPaths) {
        const res = await fetch(`${baseUrl}${p}`);
        assert.equal(res.status, 200, `GET ${p} expected 200, got ${res.status}`);
        const text = await res.text();
        assert.ok(text.length > 0, `GET ${p} returned empty body`);
      }

      // 7. All 5 scene images
      for (const exp of EXPECTED_SCENES) {
        const p = `/assets/${exp.filename}`;
        const res = await fetch(`${baseUrl}${p}`);
        assert.equal(res.status, 200, `GET ${p} expected 200, got ${res.status}`);
        const ab = await res.arrayBuffer();
        const buf = Buffer.from(ab);
        assert.ok(buf.length > 10 * 1024, `GET ${p} returned ${buf.length} bytes <= 10KB`);
        assert.ok(isValidJpeg(buf), `GET ${p} did not return valid JPEG bytes`);
      }

      return `Port ${port}: 5 API routes, ${staticPaths.length} frontend assets, 5 JPEG scenes all HTTP 200`;
    } catch (err) {
      if (serverLogs.trim()) {
        err.message += `\nServer logs:\n${serverLogs.trim()}`;
      }
      throw err;
    } finally {
      child.kill('SIGTERM');
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          resolve();
        }, 2000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  });

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\n=== Summary: ${passed}/${results.length} passed, ${failed} failed ===`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
