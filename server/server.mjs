#!/usr/bin/env node
/**
 * AURELIA VIRTUAL LIBRARY - Zero-Dependency HTTP & Spreadsheet Sync Server
 *
 * Node.js built-in modules only.
 * Default port: process.env.PORT || 4173
 *
 * Static routes:
 *   /            -> public/ (index.html default)
 *   /data/*      -> data/
 *
 * API routes:
 *   GET  /api/health
 *   GET  /api/books
 *   POST /api/books
 *   GET  /api/books/export.csv
 *   GET  /api/books/:id/graph
 *   POST /api/sheets/sync
 *   GET  /api/recommendations?date=YYYY-MM-DD&count=4
 *   GET  /api/search?q=...&category=...&sort=...&limit=...
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CATEGORIES,
  parseBooksCSV,
  serializeBooksCSV,
  getDailyRecommendations,
  searchBooks,
  getRelatedBooksGraph,
} from '../public/js/library_engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const CSV_PATH = path.join(DATA_DIR, 'books.csv');
const JSON_PATH = path.join(DATA_DIR, 'books.json');

const PORT = Number.parseInt(process.env.PORT || '4173', 10) || 4173;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_BODY_BYTES = 20 * 1024 * 1024; // 20MB for large CSV uploads

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

let catalogCache = {
  mtimeMs: 0,
  updatedAt: null,
  source: 'data/books.csv',
  books: [],
};

async function loadCatalog(force = false) {
  try {
    const stat = await fs.stat(CSV_PATH);
    if (!force && catalogCache.books.length > 0 && catalogCache.mtimeMs === stat.mtimeMs) {
      return catalogCache;
    }
    const csvText = await fs.readFile(CSV_PATH, 'utf8');
    const books = parseBooksCSV(csvText);
    catalogCache = {
      mtimeMs: stat.mtimeMs,
      updatedAt: stat.mtime.toISOString(),
      source: catalogCache.source || 'data/books.csv',
      books,
    };
    return catalogCache;
  } catch (err) {
    // Fallback to books.json if books.csv does not exist yet
    try {
      const stat = await fs.stat(JSON_PATH);
      const raw = await fs.readFile(JSON_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      const books = Array.isArray(parsed) ? parsed : parsed.books || [];
      catalogCache = {
        mtimeMs: stat.mtimeMs,
        updatedAt: stat.mtime.toISOString(),
        source: 'data/books.json',
        books,
      };
      return catalogCache;
    } catch {
      throw new Error(`Failed to load catalog from ${CSV_PATH}: ${err.message}`);
    }
  }
}

async function persistCatalog(books, sourceLabel = 'data/books.csv') {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const csvContent = serializeBooksCSV(books);
  // Re-parse to guarantee CSV and JSON representations are 100% normalized & aligned
  const normalizedBooks = parseBooksCSV(csvContent);
  const jsonContent = JSON.stringify(normalizedBooks, null, 2);

  const tmpCsv = `${CSV_PATH}.tmp`;
  const tmpJson = `${JSON_PATH}.tmp`;
  await fs.writeFile(tmpCsv, csvContent, 'utf8');
  await fs.writeFile(tmpJson, jsonContent, 'utf8');
  await fs.rename(tmpCsv, CSV_PATH);
  await fs.rename(tmpJson, JSON_PATH);

  const stat = await fs.stat(CSV_PATH);
  catalogCache = {
    mtimeMs: stat.mtimeMs,
    updatedAt: stat.mtime.toISOString(),
    source: sourceLabel,
    books: normalizedBooks,
  };
  return catalogCache;
}

/**
 * Convert standard Google Sheets URLs into direct CSV export URLs.
 * Supports:
 *  - https://docs.google.com/spreadsheets/d/{ID}/edit#gid=123
 *  - https://docs.google.com/spreadsheets/d/{ID}/edit?usp=sharing&gid=123
 *  - https://docs.google.com/spreadsheets/d/{ID}/export?format=csv
 *  - https://docs.google.com/spreadsheets/d/e/{PUB_ID}/pub?output=csv
 */
export function normalizeGoogleSheetsUrl(inputUrl) {
  const trimmed = String(inputUrl || '').trim();
  if (!trimmed) {
    throw new Error('sheetUrl is empty');
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format for sheetUrl');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http/https URLs are supported');
  }

  // Already a published CSV URL (/pub?output=csv)
  if (parsed.hostname === 'docs.google.com' && parsed.pathname.includes('/pub')) {
    if (!parsed.searchParams.has('output')) {
      parsed.searchParams.set('output', 'csv');
    }
    return parsed.toString();
  }

  // Standard Google Sheets document URL: /spreadsheets/d/{ID}/...
  const match = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (parsed.hostname === 'docs.google.com' && match && match[1] !== 'e') {
    const sheetId = match[1];
    let gid = parsed.searchParams.get('gid');
    if (!gid && parsed.hash) {
      const hashMatch = parsed.hash.match(/gid=([0-9]+)/);
      if (hashMatch) gid = hashMatch[1];
    }
    const exportUrl = new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/export`);
    exportUrl.searchParams.set('format', 'csv');
    if (gid) exportUrl.searchParams.set('gid', gid);
    return exportUrl.toString();
  }

  return parsed.toString();
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-cache',
  });
  res.end(body);
}

function sendError(res, statusCode, message, details = undefined) {
  sendJson(res, statusCode, {
    ok: false,
    error: message,
    ...(details ? { details } : {}),
  });
}

async function readRequestBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error(`Request body exceeded ${MAX_BODY_BYTES} bytes limit`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function generateNextBookId(books) {
  let maxNum = 0;
  for (const b of books) {
    const m = /^BK-(\d+)$/.exec(String(b.id || ''));
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `BK-${String(maxNum + 1).padStart(4, '0')}`;
}

function validateAndRepairBooks(books) {
  if (!Array.isArray(books) || books.length === 0) {
    throw new Error('CSV contains no valid book records');
  }

  const warnings = [];
  const seenIds = new Set();
  const repaired = books.map((raw, idx) => {
    const id = String(raw.id || '').trim() || `BK-${String(idx + 1).padStart(4, '0')}`;
    if (seenIds.has(id)) {
      throw new Error(`Duplicate book ID detected in CSV: ${id}`);
    }
    seenIds.add(id);

    const title = String(raw.title || '').trim();
    const author = String(raw.author || '').trim();
    const category = String(raw.category || '').trim() || CATEGORIES[0];
    if (!title) {
      throw new Error(`Row ${idx + 1} (${id}) is missing required column "title"`);
    }
    if (!author) {
      throw new Error(`Row ${idx + 1} (${id}) is missing required column "author"`);
    }

    return {
      ...raw,
      id,
      title,
      author,
      category,
      sub_category: String(raw.sub_category || category).trim(),
      published_year: Number.isFinite(Number(raw.published_year)) ? Number(raw.published_year) : new Date().getFullYear(),
      shelf_code: String(raw.shelf_code || `Z1-000-${String((idx % 99) + 1).padStart(2, '0')}`).trim(),
      keywords: raw.keywords || (Array.isArray(raw.keywordsList) ? raw.keywordsList.join('|') : category),
      summary: String(raw.summary || `${author}による${category}分野の蔵書『${title}』。`).trim(),
      recommended_seed: Number.isFinite(Number(raw.recommended_seed)) ? Number(raw.recommended_seed) : ((idx + 1) * 7919) % 100000,
      cover_prompt: String(raw.cover_prompt || `editorial library book cover for ${title}, no text`).trim(),
      pages: Number.isFinite(Number(raw.pages)) && Number(raw.pages) > 0 ? Number(raw.pages) : 280,
      rating: Number.isFinite(Number(raw.rating)) && Number(raw.rating) >= 1 && Number(raw.rating) <= 5
        ? Math.round(Number(raw.rating) * 10) / 10
        : 4.2,
      availability: ['開架', '特別書庫', '貸出中'].includes(String(raw.availability || '').trim())
        ? String(raw.availability).trim()
        : '開架',
    };
  });

  // Ensure every book has 3 valid distinct related_ids when catalog has >= 4 books
  if (repaired.length >= 4) {
    let repairedLinks = 0;
    for (const book of repaired) {
      const validIds = (book.relatedIds || []).filter((rid) => rid !== book.id && seenIds.has(rid));
      const uniqueValid = Array.from(new Set(validIds));
      if (uniqueValid.length < 3) {
        const g = getRelatedBooksGraph(repaired, book.id);
        const relNodes = g.nodes.filter((n) => !n.isCenter).slice(0, 3);
        book.relatedIds = relNodes.map((n) => n.id);
        book.related_ids = book.relatedIds.join('|');
        book.relatedDetails = relNodes.map((n) => ({
          id: n.id,
          reason: n.relation,
          score: n.score,
        }));
        book.related_reasons = book.relatedDetails
          .map((d) => `${d.reason}:${Number(d.score).toFixed(2)}`)
          .join('|');
        repairedLinks++;
      }
    }
    if (repairedLinks > 0) {
      warnings.push(`${repairedLinks}件の欠損・不整合な関連図書リンクをリアルタイム類似度で自動補完しました`);
    }
  }

  return { books: repaired, warnings };
}

async function serveStaticFile(res, baseDir, relPath) {
  const safeRel = path.normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.resolve(baseDir, safeRel);
  if (!fullPath.startsWith(baseDir)) {
    sendError(res, 403, 'Forbidden');
    return;
  }

  try {
    let targetPath = fullPath;
    const stat = await fs.stat(targetPath);
    if (stat.isDirectory()) {
      targetPath = path.join(targetPath, 'index.html');
    }
    const content = await fs.readFile(targetPath);
    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isMedia = ['.jpg', '.jpeg', '.png', '.webp', '.svg', '.woff2'].includes(ext);

    setCorsHeaders(res);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': content.length,
      'Cache-Control': isMedia ? 'public, max-age=3600' : 'no-cache',
    });
    res.end(content);
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') {
      sendError(res, 404, 'Not Found');
    } else {
      sendError(res, 500, 'Failed to read static resource');
    }
  }
}

async function handleApi(req, res, urlObj) {
  const { pathname, searchParams } = urlObj;
  const method = req.method || 'GET';

  // GET /api/health
  if (method === 'GET' && pathname === '/api/health') {
    const cat = await loadCatalog();
    sendJson(res, 200, {
      status: 'ok',
      service: 'aurelia-virtual-library',
      bookCount: cat.books.length,
      updatedAt: cat.updatedAt,
      source: cat.source,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  // GET /api/books/export.csv
  if (method === 'GET' && pathname === '/api/books/export.csv') {
    const cat = await loadCatalog();
    const csvText = serializeBooksCSV(cat.books);
    const buf = Buffer.from(csvText, 'utf8');
    setCorsHeaders(res);
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="aurelia_books.csv"',
      'Content-Length': buf.length,
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
    return;
  }

  // GET /api/books/:id/graph
  const graphMatch = method === 'GET' && pathname.match(/^\/api\/books\/([^/]+)\/graph$/);
  if (graphMatch) {
    const bookId = decodeURIComponent(graphMatch[1]);
    const cat = await loadCatalog();
    const exists = cat.books.some((b) => b.id === bookId);
    if (!exists) {
      sendError(res, 404, `Book not found: ${bookId}`);
      return;
    }
    const graph = getRelatedBooksGraph(cat.books, bookId);
    sendJson(res, 200, graph);
    return;
  }

  // GET /api/books
  if (method === 'GET' && pathname === '/api/books') {
    const cat = await loadCatalog();
    const q = searchParams.get('q');
    const category = searchParams.get('category') || 'all';
    const sort = searchParams.get('sort') || 'relevance';
    const limitParam = searchParams.get('limit');

    if ((q && q.trim()) || (category && category !== 'all')) {
      const searchRes = searchBooks(cat.books, q || '', {
        category,
        sort,
        limit: limitParam ? Number.parseInt(limitParam, 10) : cat.books.length,
      });
      sendJson(res, 200, {
        total: searchRes.total,
        catalogTotal: cat.books.length,
        updatedAt: cat.updatedAt,
        source: cat.source,
        elapsedMs: searchRes.elapsedMs,
        categories: CATEGORIES,
        books: searchRes.results.map((r) => r.book),
      });
      return;
    }

    sendJson(res, 200, {
      total: cat.books.length,
      updatedAt: cat.updatedAt,
      source: cat.source,
      categories: CATEGORIES,
      books: cat.books,
    });
    return;
  }

  // POST /api/books
  if (method === 'POST' && pathname === '/api/books') {
    const rawBody = await readRequestBody(req);
    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      sendError(res, 400, 'Invalid JSON body');
      return;
    }

    const title = String(payload.title || '').trim();
    const author = String(payload.author || '').trim();
    const category = String(payload.category || CATEGORIES[0]).trim();
    if (!title || !author) {
      sendError(res, 400, 'Fields "title" and "author" are required');
      return;
    }

    const cat = await loadCatalog();
    const newId = String(payload.id || '').trim() || generateNextBookId(cat.books);
    if (cat.books.some((b) => b.id === newId)) {
      sendError(res, 409, `Book ID already exists: ${newId}`);
      return;
    }

    const keywordsArr = Array.isArray(payload.keywordsList)
      ? payload.keywordsList
      : String(payload.keywords || category)
          .split(/[|,、\s]+/)
          .map((s) => s.trim())
          .filter(Boolean);

    const draftBook = {
      id: newId,
      title,
      author,
      category,
      sub_category: String(payload.sub_category || category).trim(),
      published_year: Number.parseInt(payload.published_year, 10) || new Date().getFullYear(),
      shelf_code: String(payload.shelf_code || `N1-900-${String((cat.books.length % 99) + 1).padStart(2, '0')}`).trim(),
      keywords: keywordsArr.join('|'),
      keywordsList: keywordsArr,
      summary: String(payload.summary || `${author}による${category}分野の新着蔵書『${title}』。`).trim(),
      related_ids: String(payload.related_ids || '').trim(),
      related_reasons: String(payload.related_reasons || '').trim(),
      recommended_seed: Number.parseInt(payload.recommended_seed, 10) || ((cat.books.length + 1) * 7919) % 100000,
      cover_prompt: String(payload.cover_prompt || `editorial library book cover inspired by '${title}', no text`).trim(),
      pages: Number.parseInt(payload.pages, 10) || 280,
      rating: Number.isFinite(Number.parseFloat(payload.rating))
        ? Math.min(5.0, Math.max(1.0, Math.round(Number.parseFloat(payload.rating) * 10) / 10))
        : 4.3,
      availability: ['開架', '特別書庫', '貸出中'].includes(String(payload.availability || '').trim())
        ? String(payload.availability).trim()
        : '開架',
    };

    const nextBooks = [...cat.books, draftBook];
    // Auto-compute 3 related books if not explicitly provided
    if (!draftBook.related_ids) {
      const g = getRelatedBooksGraph(nextBooks, draftBook.id);
      const relNodes = g.nodes.filter((n) => !n.isCenter).slice(0, 3);
      draftBook.relatedIds = relNodes.map((n) => n.id);
      draftBook.related_ids = draftBook.relatedIds.join('|');
      draftBook.relatedDetails = relNodes.map((n) => ({
        id: n.id,
        reason: n.relation,
        score: n.score,
      }));
      draftBook.related_reasons = draftBook.relatedDetails
        .map((d) => `${d.reason}:${Number(d.score).toFixed(2)}`)
        .join('|');
    }

    const saved = await persistCatalog(nextBooks, cat.source);
    const createdBook = saved.books.find((b) => b.id === newId) || draftBook;
    sendJson(res, 201, {
      ok: true,
      book: createdBook,
      total: saved.books.length,
      updatedAt: saved.updatedAt,
    });
    return;
  }

  // POST /api/sheets/sync
  if (method === 'POST' && pathname === '/api/sheets/sync') {
    const rawBody = await readRequestBody(req);
    const contentType = String(req.headers['content-type'] || '').toLowerCase();

    let sheetUrl = '';
    let csvText = '';

    if (contentType.includes('text/csv') || contentType.includes('text/plain')) {
      csvText = rawBody;
    } else {
      let payload;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        sendError(res, 400, 'Invalid JSON body. Provide { sheetUrl } or { csvText }.');
        return;
      }
      sheetUrl = String(payload.sheetUrl || '').trim();
      csvText = String(payload.csvText || '');
    }

    let normalizedUrl = null;
    let sourceLabel = 'csv-upload';

    if (sheetUrl) {
      try {
        normalizedUrl = normalizeGoogleSheetsUrl(sheetUrl);
      } catch (err) {
        sendError(res, 400, err.message);
        return;
      }
      sourceLabel = normalizedUrl;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const remoteRes = await fetch(normalizedUrl, {
          signal: controller.signal,
          headers: { Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.8' },
        });
        if (!remoteRes.ok) {
          sendError(
            res,
            502,
            `Failed to fetch Google Sheet CSV (HTTP ${remoteRes.status}). Make sure the sheet is shared publicly ("Anyone with the link" or "Publish to web").`
          );
          return;
        }
        csvText = await remoteRes.text();
        if (csvText.trimStart().startsWith('<!DOCTYPE html') || csvText.trimStart().startsWith('<html')) {
          sendError(
            res,
            400,
            'Received HTML instead of CSV. Ensure the Google Sheet is publicly accessible or published as CSV.'
          );
          return;
        }
      } catch (err) {
        sendError(res, 502, `Error fetching sheetUrl: ${err.message}`);
        return;
      } finally {
        clearTimeout(timeout);
      }
    }

    if (!csvText.trim()) {
      sendError(res, 400, 'Either "sheetUrl" or non-empty "csvText" is required');
      return;
    }

    let parsedBooks;
    try {
      parsedBooks = parseBooksCSV(csvText);
    } catch (err) {
      sendError(res, 400, `CSV parse error: ${err.message}`);
      return;
    }

    let validated;
    try {
      validated = validateAndRepairBooks(parsedBooks);
    } catch (err) {
      sendError(res, 422, `Schema validation failed: ${err.message}`);
      return;
    }

    const saved = await persistCatalog(validated.books, sourceLabel);
    sendJson(res, 200, {
      ok: true,
      total: saved.books.length,
      updatedAt: saved.updatedAt,
      source: saved.source,
      normalizedUrl,
      warnings: validated.warnings,
    });
    return;
  }

  // GET /api/recommendations?date=YYYY-MM-DD&count=4
  if (method === 'GET' && pathname === '/api/recommendations') {
    const cat = await loadCatalog();
    const dateStr = searchParams.get('date') || undefined;
    const count = Number.parseInt(searchParams.get('count') || '4', 10) || 4;
    const rec = getDailyRecommendations(cat.books, dateStr, count);
    sendJson(res, 200, rec);
    return;
  }

  // GET /api/search?q=...&category=...&sort=...&limit=...
  if (method === 'GET' && pathname === '/api/search') {
    const cat = await loadCatalog();
    const q = searchParams.get('q') || '';
    const category = searchParams.get('category') || 'all';
    const sort = searchParams.get('sort') || 'relevance';
    const limit = Number.parseInt(searchParams.get('limit') || '1000', 10) || 1000;
    const result = searchBooks(cat.books, q, { category, sort, limit });
    sendJson(res, 200, result);
    return;
  }

  sendError(res, 404, `Unknown API endpoint: ${method} ${pathname}`);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }

    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(urlObj.pathname);

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
      return;
    }

    if (pathname.startsWith('/data/')) {
      const rel = pathname.slice('/data/'.length);
      await serveStaticFile(res, DATA_DIR, rel);
      return;
    }

    const relPublic = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    await serveStaticFile(res, PUBLIC_DIR, relPublic);
  } catch (err) {
    console.error('[server error]', err);
    if (!res.headersSent) {
      sendError(res, 500, 'Internal Server Error');
    }
  }
});

// Start server when run directly
const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  loadCatalog()
    .then((cat) => {
      server.listen(PORT, HOST, () => {
        console.log(
          `[AURELIA Virtual Library] Server listening on http://localhost:${PORT} (${cat.books.length} books loaded from ${cat.source})`
        );
      });
    })
    .catch((err) => {
      console.error('[AURELIA Virtual Library] Failed to start:', err);
      process.exit(1);
    });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export { server, loadCatalog, persistCatalog };
