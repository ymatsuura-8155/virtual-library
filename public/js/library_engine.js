/**
 * AURELIA VIRTUAL LIBRARY - Core Library Engine (ES Module)
 * Compatible with both modern browsers and Node.js (zero external dependencies).
 *
 * Named exports:
 *  - parseBooksCSV(csvText)
 *  - serializeBooksCSV(books)
 *  - getDailyRecommendations(books, dateStr, count = 4)
 *  - searchBooks(books, query, options)
 *  - getRelatedBooksGraph(books, bookId)
 *  - REQUIRED_COLUMNS, CATEGORIES, normalizeText
 */

export const REQUIRED_COLUMNS = [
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

export const CATEGORIES = [
  '文学・小説',
  '歴史・地理',
  '哲学・思想',
  '科学・テクノロジー',
  '芸術・建築',
  '社会・経済',
  '心理学・教育',
  '自然科学・宇宙',
  'ミステリー・SF',
  'エッセイ・紀行',
];

const CURATION_THEMES = [
  {
    theme: '記憶と時間の回廊を歩く',
    note: '過去と現在が静かに交差する4冊を選びました。記憶の奥行きや時間の流れを、異なるジャンルの視点から味わってみてください。',
    affinity: ['記憶', '時間', '歴史', '図書館', '現象学'],
  },
  {
    theme: '知性とテクノロジーの未来地図',
    note: '人工知能・量子計算・倫理・SFが織りなす知の最前線。技術が人間の思考と社会をどう変えていくのかを見つめる選書です。',
    affinity: ['AI', '人工知能', '量子', 'アルゴリズム', 'AI倫理', 'SF'],
  },
  {
    theme: '光と静寂を設計する空間論',
    note: '図書館や都市、庭園の美しさを紐解く4冊。建築と暮らし、そして空間に宿る物語に耳を澄ませる一日におすすめです。',
    affinity: ['建築', '空間', '都市', '光と影', '図書館', '静寂'],
  },
  {
    theme: '星屑と生命の壮大なクロニクル',
    note: '宇宙の彼方からミクロの量子世界、そして地球の生命史まで。世界の見え方が少し広がる自然科学とフィクションの組み合わせです。',
    affinity: ['宇宙', '天文', '星', '量子', '生命', '物理'],
  },
  {
    theme: '謎と暗号を解く書庫の冒険',
    note: '緻密な推理と歴史の謎、知的なトリックが交差するセレクション。ページをめくる手が止まらない濃密な読書体験をどうぞ。',
    affinity: ['ミステリー', '推理', '探偵', '密室', '暗号', '地図'],
  },
  {
    theme: '問いを立て、世界を編み直す',
    note: '哲学・認知心理学・教育・経済学を横断し、「考える力」と「学びの歓び」を深める4冊を司書デスクからセレクトしました。',
    affinity: ['哲学', '心理学', '教育', '探究', '対話', '経済'],
  },
  {
    theme: '珈琲の香りと世界を巡る旅の手帖',
    note: '異国の港町や古書店、美しい図書館をめぐるエッセイと物語。日常のなかに穏やかな余白を取り戻したい日に寄り添います。',
    affinity: ['旅', '紀行', 'エッセイ', '古書店', '珈琲', '読書'],
  },
  {
    theme: '帝国・交易・都市の記憶をたどる',
    note: '古地図や外交文書、都市文化史から浮かび上がる人間の営み。過去を知ることは、いま私たちが立つ場所を知る手がかりになります。',
    affinity: ['歴史', '戦国', '交易', '都市史', '文明', '近代'],
  },
  {
    theme: '共創と信頼が拓くこれからの社会',
    note: 'イノベーション、行動経済学、コミュニティ設計、そして人間の心理。変化の時代に確かな羅針盤となる4冊を揃えました。',
    affinity: ['経済', 'イノベーション', '行動経済学', 'コミュニティ', '社会', '未来'],
  },
  {
    theme: '言葉と美意識が響きあう書斎へ',
    note: '文学、美学、タイポグラフィ、随筆が静かに共鳴する選書。美しい文章と造形に触れ、感性をゆっくり整えるひとときを。',
    affinity: ['文学', '美学', '言葉', 'デザイン', '美術史', '書簡'],
  },
];

// Bidirectional thesaurus groups for semantic expansion
const THESAURUS_GROUPS = [
  ['宇宙', '天文', '星', '銀河', 'ブラックホール', '量子', '相対性理論', '惑星', '物理', '天体'],
  ['ai', '人工知能', '機械学習', '深層学習', '生成ai', 'llm', 'アルゴリズム', '知識グラフ', 'コンピュータ', '計算', 'データ'],
  ['歴史', '戦国', '古代', '近代', '江戸', '中世', '帝国', '交易', '考古学', '地図', '文明', '城下町', '外交'],
  ['ミステリー', '推理', '探偵', '密室', '暗号', 'サスペンス', 'トリック', '事件', 'sf', 'タイムトラベル', '並行世界'],
  ['建築', '空間', '都市', 'デザイン', '庭園', 'ランドスケープ', '美術', '絵画', '公共空間', '木造', 'インテリア', '光と影'],
  ['哲学', '思想', '倫理', '存在', '現象学', '意識', '認識', '美学', '言語', '自由', '禅', '東洋思想'],
  ['経済', '金融', '経営', '社会', '市場', 'イノベーション', '資本主義', '行動経済学', '公共政策', '組織', '統計'],
  ['心理学', '心理', '教育', '認知科学', '学習', '脳科学', '探究', '対話', 'メンタルヘルス', '習慣', '発達', '集中力'],
  ['文学', '小説', '物語', '幻想', '書簡', '短編', '翻訳', '古書', '青春', '孤独'],
  ['エッセイ', '紀行', '旅', '読書', '珈琲', 'コーヒー', '暮らし', '街歩き', '古書店', '書斎', '随筆'],
  ['記憶', '時間', '忘却', '過去', '未来', '静寂', '図書館', '司書'],
  ['生命', '進化', '自然', '地球', '海洋', '生態系', '数学', '複雑系'],
];

/**
 * Normalize text for fast Japanese/English matching:
 * NFKC -> lowercase -> Katakana to Hiragana -> trim
 */
export function normalizeText(input) {
  if (input === null || input === undefined) return '';
  const nfkc = String(input).normalize('NFKC').toLowerCase();
  let out = '';
  for (let i = 0; i < nfkc.length; i++) {
    const code = nfkc.charCodeAt(i);
    // Katakana U+30A1..U+30F6 -> Hiragana U+3041..U+3096
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += nfkc[i];
    }
  }
  return out.trim();
}

// Precompute normalized thesaurus lookup map
const SYNONYM_MAP = (() => {
  const map = new Map();
  for (const group of THESAURUS_GROUPS) {
    const normGroup = Array.from(new Set(group.map((w) => normalizeText(w)).filter(Boolean)));
    for (const term of normGroup) {
      let set = map.get(term);
      if (!set) {
        set = new Set();
        map.set(term, set);
      }
      for (const peer of normGroup) {
        if (peer !== term) set.add(peer);
      }
    }
  }
  return map;
})();

function getSynonyms(normTerm) {
  const direct = SYNONYM_MAP.get(normTerm);
  if (direct) return Array.from(direct);
  // Check substring match for short Japanese compound terms (length >= 2)
  if (normTerm.length >= 2) {
    const collected = new Set();
    for (const [key, peers] of SYNONYM_MAP.entries()) {
      if (key.length >= 2 && (normTerm.includes(key) || key.includes(normTerm))) {
        collected.add(key);
        for (const p of peers) collected.add(p);
      }
    }
    collected.delete(normTerm);
    if (collected.size > 0) return Array.from(collected).slice(0, 12);
  }
  return [];
}

/**
 * Parse RFC-4180 CSV text into a 2D array of strings.
 */
function parseRawCSVRows(csvText) {
  let text = String(csvText || '');
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  while (i < len) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += ch;
        i += 1;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
        i += 1;
      } else if (ch === ',') {
        row.push(field);
        field = '';
        i += 1;
      } else if (ch === '\r') {
        row.push(field);
        field = '';
        rows.push(row);
        row = [];
        i += i + 1 < len && text[i + 1] === '\n' ? 2 : 1;
      } else if (ch === '\n') {
        row.push(field);
        field = '';
        rows.push(row);
        row = [];
        i += 1;
      } else {
        field += ch;
        i += 1;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop trailing empty lines
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function parsePipeList(str) {
  if (Array.isArray(str)) {
    return str.map((s) => String(s).trim()).filter(Boolean);
  }
  if (!str) return [];
  return String(str)
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseRelatedDetails(relatedIds, relatedReasonsStr) {
  const reasonParts = parsePipeList(relatedReasonsStr);
  return relatedIds.map((id, idx) => {
    const raw = reasonParts[idx] || '';
    const lastColon = raw.lastIndexOf(':');
    let reason = '関連テーマ';
    let score = 0.8;
    if (lastColon > 0) {
      reason = raw.slice(0, lastColon).trim() || reason;
      const parsedScore = Number.parseFloat(raw.slice(lastColon + 1).trim());
      if (Number.isFinite(parsedScore)) {
        score = Math.min(0.99, Math.max(0.5, Math.round(parsedScore * 100) / 100));
      }
    } else if (raw) {
      reason = raw;
    }
    return { id, reason, score };
  });
}

function normalizeBookRecord(raw) {
  const keywordsList = parsePipeList(raw.keywordsList || raw.keywords);
  const relatedIds = parsePipeList(raw.relatedIds || raw.related_ids);
  const relatedDetails = Array.isArray(raw.relatedDetails) && raw.relatedDetails.length === relatedIds.length
    ? raw.relatedDetails.map((d) => ({
        id: String(d.id || '').trim(),
        reason: String(d.reason || '関連テーマ').trim(),
        score: Number.isFinite(Number(d.score)) ? Number(d.score) : 0.8,
      }))
    : parseRelatedDetails(relatedIds, raw.related_reasons);

  const publishedYear = Number.parseInt(raw.published_year, 10);
  const pages = Number.parseInt(raw.pages, 10);
  const rating = Number.parseFloat(raw.rating);
  const recommendedSeed = Number.parseInt(raw.recommended_seed, 10);

  return {
    id: String(raw.id || '').trim(),
    title: String(raw.title || '').trim(),
    author: String(raw.author || '').trim(),
    category: String(raw.category || '').trim(),
    sub_category: String(raw.sub_category || '').trim(),
    published_year: Number.isFinite(publishedYear) ? publishedYear : 2024,
    shelf_code: String(raw.shelf_code || '').trim(),
    keywords: keywordsList.join('|'),
    keywordsList,
    summary: String(raw.summary || '').trim(),
    related_ids: relatedIds.join('|'),
    relatedIds,
    related_reasons: relatedDetails
      .map((d) => `${d.reason}:${Number(d.score).toFixed(2)}`)
      .join('|'),
    relatedDetails,
    recommended_seed: Number.isFinite(recommendedSeed) ? recommendedSeed : 0,
    cover_prompt: String(raw.cover_prompt || '').trim(),
    pages: Number.isFinite(pages) ? pages : 280,
    rating: Number.isFinite(rating) ? Math.round(rating * 10) / 10 : 4.2,
    availability: String(raw.availability || '開架').trim() || '開架',
  };
}

/**
 * Parse RFC-4180 CSV text (UTF-8 with or without BOM) into normalized Book[] objects.
 */
export function parseBooksCSV(csvText) {
  const rows = parseRawCSVRows(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  const books = [];

  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    if (!cells || cells.length === 0) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      obj[key] = cells[c] !== undefined ? cells[c] : '';
    }
    if (!obj.id && !obj.title) continue;
    books.push(normalizeBookRecord(obj));
  }

  return books;
}

function escapeCSVField(value) {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serialize Book[] to UTF-8 with BOM, RFC-4180 compliant CSV string.
 */
export function serializeBooksCSV(books) {
  const lines = [REQUIRED_COLUMNS.join(',')];
  for (const raw of books || []) {
    const b = normalizeBookRecord(raw);
    const values = REQUIRED_COLUMNS.map((col) => {
      if (col === 'rating') {
        return escapeCSVField(Number(b.rating).toFixed(1));
      }
      return escapeCSVField(b[col]);
    });
    lines.push(values.join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Deterministic 32-bit FNV-1a hash + Mulberry32 PRNG for date-driven selection.
 */
function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatLocalDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateToDayNumber(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return Math.floor(Date.now() / 86400000);
  const utc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.floor(utc / 86400000);
}

/**
 * Deterministic daily curated recommendations.
 * Returns { date, theme, curatorNote, featured: Book, picks: Book[] }
 * Default count = 4 => 1 featured + 3 picks (4 distinct books total across varied categories).
 */
export function getDailyRecommendations(books, dateStr, count = 4) {
  const safeDate =
    typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
      ? dateStr.trim()
      : formatLocalDate();

  if (!Array.isArray(books) || books.length === 0) {
    return {
      date: safeDate,
      theme: '本日の選書準備中',
      curatorNote: '蔵書データが読み込まれると、日替わりのおすすめが表示されます。',
      featured: null,
      picks: [],
    };
  }

  const totalCount = Math.max(2, Math.min(books.length, Number.parseInt(count, 10) || 4));
  const dayNum = parseDateToDayNumber(safeDate);
  const seed = fnv1a32(`aurelia-daily::${safeDate}::v1`);
  const rng = mulberry32(seed);

  // Pick daily theme cyclically with deterministic offset so consecutive days feel fresh
  const themeEntry = CURATION_THEMES[((dayNum % CURATION_THEMES.length) + CURATION_THEMES.length) % CURATION_THEMES.length];
  const affinitySet = new Set(themeEntry.affinity.map((k) => normalizeText(k)));

  // Score every book deterministically for this date using book seed + rating + theme affinity
  const scored = books.map((book, idx) => {
    const bSeed = fnv1a32(`${safeDate}::${book.id}::${book.recommended_seed || idx}`);
    const jitter = (bSeed % 10000) / 10000;
    const kwList = Array.isArray(book.keywordsList) ? book.keywordsList : parsePipeList(book.keywords);
    let affinityHits = 0;
    for (const kw of kwList) {
      if (affinitySet.has(normalizeText(kw))) affinityHits++;
    }
    const ratingBoost = ((Number(book.rating) || 4.0) - 3.5) * 0.25;
    const score = jitter * 1.45 + affinityHits * 0.42 + ratingBoost + rng() * 0.15;
    return { book, score };
  });

  scored.sort((a, b) => b.score - a.score || a.book.id.localeCompare(b.book.id));

  // Select diverse categories for featured + picks
  const selected = [];
  const usedCategories = new Set();
  const usedIds = new Set();

  for (const entry of scored) {
    if (selected.length >= totalCount) break;
    if (usedIds.has(entry.book.id)) continue;
    if (!usedCategories.has(entry.book.category)) {
      selected.push(entry.book);
      usedCategories.add(entry.book.category);
      usedIds.add(entry.book.id);
    }
  }

  // Fallback if fewer unique categories than totalCount
  for (const entry of scored) {
    if (selected.length >= totalCount) break;
    if (!usedIds.has(entry.book.id)) {
      selected.push(entry.book);
      usedIds.add(entry.book.id);
    }
  }

  const featured = selected[0] || null;
  const picks = selected.slice(1);

  return {
    date: safeDate,
    theme: themeEntry.theme,
    curatorNote: themeEntry.note,
    featured,
    picks,
  };
}

// WeakMap search index cache for sub-millisecond search on 1,000+ books
const SEARCH_INDEX_CACHE = new WeakMap();

function getSearchIndex(books) {
  const cached = SEARCH_INDEX_CACHE.get(books);
  const firstId = books[0]?.id || '';
  const lastId = books[books.length - 1]?.id || '';
  if (
    cached &&
    cached.length === books.length &&
    cached.firstId === firstId &&
    cached.lastId === lastId
  ) {
    return cached.entries;
  }

  const entries = books.map((book) => {
    const kwList = Array.isArray(book.keywordsList) ? book.keywordsList : parsePipeList(book.keywords);
    const normKeywords = kwList.map((k) => normalizeText(k));
    const normTitle = normalizeText(book.title);
    const normAuthor = normalizeText(book.author);
    const normCategory = normalizeText(book.category);
    const normSubCategory = normalizeText(book.sub_category);
    const normSummary = normalizeText(book.summary);
    const normShelf = normalizeText(book.shelf_code);
    const normId = normalizeText(book.id);
    const normKeywordsJoined = normKeywords.join(' ');
    const normAll = `${normTitle} ${normAuthor} ${normCategory} ${normSubCategory} ${normKeywordsJoined} ${normSummary} ${normShelf} ${normId}`;

    return {
      book,
      normId,
      normShelf,
      normTitle,
      normAuthor,
      normCategory,
      normSubCategory,
      normKeywords,
      normKeywordsJoined,
      normSummary,
      normAll,
    };
  });

  SEARCH_INDEX_CACHE.set(books, {
    length: books.length,
    firstId,
    lastId,
    entries,
  });

  return entries;
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Fast multi-field search with NFKC normalization, Hiragana/Katakana equivalence,
 * thesaurus synonym expansion, and multi-word AND scoring.
 */
export function searchBooks(
  books,
  query = '',
  options = { category: 'all', sort: 'relevance', limit: 1000 }
) {
  const t0 = nowMs();
  const safeBooks = Array.isArray(books) ? books : [];
  const opts = {
    category: 'all',
    sort: 'relevance',
    limit: 1000,
    ...(options || {}),
  };

  const rawQuery = String(query || '').trim();
  const rawTerms = rawQuery
    .split(/[\s\u3000]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const termSpecs = rawTerms.map((raw) => {
    const norm = normalizeText(raw);
    return {
      raw,
      norm,
      synonyms: getSynonyms(norm),
    };
  });

  const index = getSearchIndex(safeBooks);
  const categoryFilter = opts.category && opts.category !== 'all' ? String(opts.category) : null;
  const matched = [];

  for (let i = 0; i < index.length; i++) {
    const entry = index[i];
    const book = entry.book;

    if (categoryFilter && book.category !== categoryFilter) {
      continue;
    }

    if (termSpecs.length === 0) {
      matched.push({
        book,
        score: Number(book.rating) || 4.0,
        matchedFields: [],
      });
      continue;
    }

    let totalScore = 0;
    let allTermsMatched = true;
    let directTermHits = 0;
    const matchedFieldSet = new Set();

    for (let t = 0; t < termSpecs.length; t++) {
      const { norm, synonyms } = termSpecs[t];
      if (!norm) continue;

      let termScore = 0;

      // Fast direct check via pre-concatenated normAll before field-level scoring
      if (entry.normAll.includes(norm)) {
        if (entry.normId === norm) {
          termScore += 120;
          matchedFieldSet.add('id');
        } else if (entry.normId.includes(norm)) {
          termScore += 60;
          matchedFieldSet.add('id');
        }

        if (entry.normShelf === norm) {
          termScore += 95;
          matchedFieldSet.add('shelf_code');
        } else if (entry.normShelf.includes(norm)) {
          termScore += 45;
          matchedFieldSet.add('shelf_code');
        }

        if (entry.normTitle === norm) {
          termScore += 110;
          matchedFieldSet.add('title');
        } else if (entry.normTitle.includes(norm)) {
          termScore += 60;
          matchedFieldSet.add('title');
        }

        if (entry.normAuthor === norm) {
          termScore += 90;
          matchedFieldSet.add('author');
        } else if (entry.normAuthor.includes(norm)) {
          termScore += 52;
          matchedFieldSet.add('author');
        }

        if (entry.normKeywordsJoined.includes(norm)) {
          const exactKw = entry.normKeywords.includes(norm);
          termScore += exactKw ? 72 : 42;
          matchedFieldSet.add('keywords');
        }

        if (entry.normCategory.includes(norm)) {
          termScore += 44;
          matchedFieldSet.add('category');
        }

        if (entry.normSubCategory.includes(norm)) {
          termScore += 36;
          matchedFieldSet.add('sub_category');
        }

        if (entry.normSummary.includes(norm)) {
          termScore += 26;
          matchedFieldSet.add('summary');
        }

        directTermHits++;
      } else if (synonyms.length > 0) {
        // Thesaurus expansion fallback
        let synScore = 0;
        for (let s = 0; s < synonyms.length; s++) {
          const syn = synonyms[s];
          if (!entry.normAll.includes(syn)) continue;
          if (entry.normTitle.includes(syn) || entry.normKeywordsJoined.includes(syn)) {
            synScore = Math.max(synScore, 18);
          } else {
            synScore = Math.max(synScore, 11);
          }
          if (synScore >= 18) break;
        }
        if (synScore > 0) {
          termScore += synScore;
          matchedFieldSet.add('thesaurus');
        }
      }

      if (termScore === 0) {
        allTermsMatched = false;
        break;
      }
      totalScore += termScore;
    }

    if (!allTermsMatched) continue;

    // Bonus for multi-word full direct matches + subtle rating tie-breaker
    if (directTermHits === termSpecs.length) {
      totalScore += 20 * termSpecs.length;
    }
    totalScore += (Number(book.rating) || 4.0) * 1.5;

    matched.push({
      book,
      score: Math.round(totalScore * 100) / 100,
      matchedFields: Array.from(matchedFieldSet),
    });
  }

  // Sort results
  const sortMode = opts.sort || 'relevance';
  if (sortMode === 'rating') {
    matched.sort((a, b) => (b.book.rating - a.book.rating) || (b.score - a.score) || a.book.id.localeCompare(b.book.id));
  } else if (sortMode === 'year' || sortMode === 'year_desc') {
    matched.sort((a, b) => (b.book.published_year - a.book.published_year) || (b.book.rating - a.book.rating) || a.book.id.localeCompare(b.book.id));
  } else if (sortMode === 'year_asc') {
    matched.sort((a, b) => (a.book.published_year - b.book.published_year) || (b.book.rating - a.book.rating) || a.book.id.localeCompare(b.book.id));
  } else if (sortMode === 'title') {
    matched.sort((a, b) => a.book.title.localeCompare(b.book.title, 'ja'));
  } else if (sortMode === 'id') {
    matched.sort((a, b) => a.book.id.localeCompare(b.book.id));
  } else {
    matched.sort((a, b) => (b.score - a.score) || (b.book.rating - a.book.rating) || a.book.id.localeCompare(b.book.id));
  }

  const total = matched.length;
  const limit = Number.isFinite(Number(opts.limit)) && Number(opts.limit) > 0
    ? Number(opts.limit)
    : total;
  const results = matched.slice(0, limit);
  const elapsedMs = Math.round((nowMs() - t0) * 100) / 100;

  return {
    total,
    query: rawQuery,
    terms: rawTerms,
    elapsedMs,
    results,
  };
}

function getKeywordsSet(book) {
  const list = Array.isArray(book.keywordsList) ? book.keywordsList : parsePipeList(book.keywords);
  return new Set(list.filter(Boolean));
}

function computeRealtimeRelation(center, candidate) {
  const cKw = getKeywordsSet(center);
  const oKw = getKeywordsSet(candidate);
  const shared = [];
  for (const kw of cKw) {
    if (oKw.has(kw)) shared.push(kw);
  }

  let score = 0.70;
  let reason = `関連領域・${candidate.category}`;

  if (candidate.author && candidate.author === center.author) {
    score = 0.91;
    reason = '同著者・文体継承';
  } else if (shared.length > 0 && candidate.category === center.category) {
    score = Math.min(0.95, 0.84 + shared.length * 0.03);
    reason = `同一テーマ・${shared[0]}`;
  } else if (shared.length > 0) {
    score = Math.min(0.89, 0.77 + shared.length * 0.03);
    reason = `異分野架橋・${shared[0]}`;
  } else if (candidate.sub_category && candidate.sub_category === center.sub_category) {
    score = 0.83;
    reason = `同領域深化・${candidate.sub_category}`;
  } else if (candidate.category === center.category) {
    score = 0.78;
    reason = `同分野推薦・${candidate.sub_category || candidate.category}`;
  } else {
    score = 0.73;
    reason = `対比視点・${candidate.category}`;
  }

  return {
    score: Math.round(score * 100) / 100,
    reason,
    sharedCount: shared.length,
    sameCategory: candidate.category === center.category,
  };
}

/**
 * Build correlation graph centered on `bookId`:
 *  - Always 1 center node + exactly 3 distinct valid related book nodes
 *  - 3 primary edges (with label & score) + optional secondary edges between related books
 *  - Automatic real-time similarity fallback if CSV related_ids are missing/incomplete
 */
export function getRelatedBooksGraph(books, bookId) {
  const safeBooks = Array.isArray(books) ? books : [];
  if (safeBooks.length === 0) {
    return { center: null, nodes: [], edges: [] };
  }

  const byId = new Map();
  for (const b of safeBooks) {
    byId.set(b.id, b);
  }

  const center = byId.get(bookId) || safeBooks[0];
  const chosen = [];
  const usedIds = new Set([center.id]);

  // 1. Try explicit relatedDetails / relatedIds / related_ids
  const explicitIds = Array.isArray(center.relatedIds) && center.relatedIds.length > 0
    ? center.relatedIds
    : parsePipeList(center.related_ids);
  const explicitDetails = Array.isArray(center.relatedDetails) && center.relatedDetails.length > 0
    ? center.relatedDetails
    : parseRelatedDetails(explicitIds, center.related_reasons);

  for (const detail of explicitDetails) {
    if (chosen.length >= 3) break;
    if (!detail || !detail.id || usedIds.has(detail.id)) continue;
    const targetBook = byId.get(detail.id);
    if (!targetBook) continue;
    usedIds.add(targetBook.id);
    chosen.push({
      book: targetBook,
      relation: detail.reason || '関連テーマ',
      score: Number.isFinite(Number(detail.score))
        ? Math.min(0.99, Math.max(0.5, Math.round(Number(detail.score) * 100) / 100))
        : 0.82,
    });
  }

  // 2. Real-time similarity fallback if fewer than 3 valid links exist
  if (chosen.length < 3) {
    const scoredCandidates = [];
    for (const cand of safeBooks) {
      if (usedIds.has(cand.id)) continue;
      const rel = computeRealtimeRelation(center, cand);
      const rank =
        rel.score * 100 +
        rel.sharedCount * 8 +
        (rel.sameCategory ? 5 : 0) +
        (Number(cand.rating) || 4.0);
      scoredCandidates.push({ book: cand, relation: rel.reason, score: rel.score, rank });
    }
    scoredCandidates.sort((a, b) => b.rank - a.rank || a.book.id.localeCompare(b.book.id));

    for (const cand of scoredCandidates) {
      if (chosen.length >= 3) break;
      usedIds.add(cand.book.id);
      chosen.push({
        book: cand.book,
        relation: cand.relation,
        score: cand.score,
      });
    }
  }

  const nodes = [
    {
      id: center.id,
      book: center,
      isCenter: true,
      relation: '選択中の図書',
      score: 1.0,
    },
    ...chosen.map((item) => ({
      id: item.book.id,
      book: item.book,
      isCenter: false,
      relation: item.relation,
      score: item.score,
    })),
  ];

  const edges = chosen.map((item) => ({
    source: center.id,
    target: item.book.id,
    label: item.relation,
    score: item.score,
    isPrimary: true,
  }));

  // 3. Secondary edges between related books if they share keywords, author, or sub_category
  for (let i = 0; i < chosen.length; i++) {
    for (let j = i + 1; j < chosen.length; j++) {
      const a = chosen[i].book;
      const b = chosen[j].book;
      const aKw = getKeywordsSet(a);
      const bKw = getKeywordsSet(b);
      const shared = [];
      for (const kw of aKw) {
        if (bKw.has(kw)) shared.push(kw);
      }

      if (shared.length > 0) {
        edges.push({
          source: a.id,
          target: b.id,
          label: `共通キーワード・${shared[0]}`,
          score: Math.min(0.88, Math.round((0.68 + shared.length * 0.05) * 100) / 100),
          isPrimary: false,
        });
      } else if (a.author && a.author === b.author) {
        edges.push({
          source: a.id,
          target: b.id,
          label: '同著者リンク',
          score: 0.78,
          isPrimary: false,
        });
      } else if (a.sub_category && a.sub_category === b.sub_category) {
        edges.push({
          source: a.id,
          target: b.id,
          label: `共通領域・${a.sub_category}`,
          score: 0.72,
          isPrimary: false,
        });
      }
    }
  }

  return { center, nodes, edges };
}
