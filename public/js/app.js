/**
 * AURELIA VIRTUAL LIBRARY — Main Frontend Application Controller
 * Integrates library_engine.js, scene_controller.js, graph.js, and server APIs
 * with static /data/books.json fallback.
 */

import {
  CATEGORIES,
  getDailyRecommendations,
  getRelatedBooksGraph,
  parseBooksCSV,
  searchBooks,
  serializeBooksCSV,
} from './library_engine.js';
import { SceneController } from './scene_controller.js';
import { renderRelationshipGraph } from './graph.js';

const PAGE_SIZE = 24;
const STATIC_CACHE_KEY = 'aurelia_static_catalog_v1';

const CATEGORY_PALETTES = {
  '文学・小説': ['#4d2c28', '#251412'],
  '歴史・地理': ['#4e3820', '#24190d'],
  '哲学・思想': ['#2c334a', '#141826'],
  '科学・テクノロジー': ['#1f3c47', '#0e1e24'],
  '芸術・建築': ['#4c353d', '#24171c'],
  '社会・経済': ['#273e34', '#121f19'],
  '心理学・教育': ['#3f304c', '#1e1626'],
  '自然科学・宇宙': ['#1c2d4a', '#0c1424'],
  'ミステリー・SF': ['#3a243b', '#1a0f1c'],
  'エッセイ・紀行': ['#3e3c26', '#1c1b10'],
};

const state = {
  books: [],
  booksById: new Map(),
  apiAvailable: false,
  dataSource: '読み込み中…',
  updatedAt: null,

  dailyDate: formatLocalDate(new Date()),
  dailyData: null,

  query: '',
  category: 'all',
  sort: 'relevance',
  availability: 'all',
  page: 1,
  lastSearchResult: { total: 0, terms: [], elapsedMs: 0, results: [] },

  selectedBookId: null,
  readingTrail: [],
  constellationExpanded: false,
};

const sceneController = new SceneController();

/* ==========================================================================
   Utility Helpers
   ========================================================================== */

function formatLocalDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDateString(dateStr, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const base = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date();
  base.setDate(base.getDate() + deltaDays);
  return formatLocalDate(base);
}

function formatJapaneseDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return dateStr;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const weekdays = ['日', '月', '火', '水', '木', '金', '土'];
  return `${m[1]}年${Number(m[2])}月${Number(m[3])}日（${weekdays[d.getDay()]}）`;
}

function formatUpdatedAt(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getBookKeywords(book) {
  if (Array.isArray(book.keywordsList) && book.keywordsList.length > 0) {
    return book.keywordsList;
  }
  return String(book.keywords || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

function getCoverStyle(book) {
  const [c1, c2] = CATEGORY_PALETTES[book.category] || ['#3d2c20', '#1a120c'];
  return `background: linear-gradient(155deg, ${c1} 0%, ${c2} 100%);`;
}

function getStatusClass(availability) {
  if (availability === '特別書庫') return 'status-pill status-pill--archive';
  if (availability === '貸出中') return 'status-pill status-pill--loan';
  return 'status-pill status-pill--open';
}

function createHighlightedFragment(text, terms) {
  const frag = document.createDocumentFragment();
  const str = String(text || '');
  const cleanTerms = (terms || [])
    .map((t) => String(t).trim())
    .filter((t) => t.length >= 1)
    .sort((a, b) => b.length - a.length);

  if (cleanTerms.length === 0) {
    frag.appendChild(document.createTextNode(str));
    return frag;
  }

  const escaped = cleanTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = str.split(regex);

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    if (i % 2 === 1) {
      const mark = document.createElement('mark');
      mark.className = 'hl';
      mark.textContent = part;
      frag.appendChild(mark);
    } else {
      frag.appendChild(document.createTextNode(part));
    }
  }
  return frag;
}

function showToast(message) {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  region.appendChild(toast);
  window.setTimeout(() => {
    toast.remove();
  }, 3600);
}

/* ==========================================================================
   Modern Web Guidance: Top-Layer <dialog> Exit & Light-Dismiss Fallbacks
   ========================================================================== */

let cachedSupportsDisplayTransition;
function canTransitionDisplay() {
  if (cachedSupportsDisplayTransition !== undefined) return cachedSupportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  window.getComputedStyle(probe).display;
  probe.style.display = 'none';
  cachedSupportsDisplayTransition = window.getComputedStyle(probe).display === 'block';
  probe.remove();
  return cachedSupportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

async function closeTopLayerDialog(dialog) {
  if (!dialog || !dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => window.setTimeout(r, 450)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
  dialog.returnValue = '';
}

function setupDialogFallbacks(dialog) {
  if (!dialog) return;

  // Route native cancel (Esc / light-dismiss) through exit helper when needed
  dialog.addEventListener('cancel', (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      closeTopLayerDialog(dialog);
    }
  });

  dialog.addEventListener('close', () => {
    dialog.removeAttribute('data-closing');
    dialog.returnValue = '';
  });

  // Fallback for browsers without <dialog closedby="any"> support
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e)) {
        closeTopLayerDialog(dialog);
      }
      pressedOutside = false;
    });
  }
}

/* ==========================================================================
   Data Loading (Server API with automatic /data/books.json fallback)
   ========================================================================== */

function indexCatalog(books, { source, updatedAt, apiAvailable }) {
  state.books = Array.isArray(books) ? books : [];
  state.booksById = new Map(state.books.map((b) => [b.id, b]));
  state.dataSource = source || state.dataSource;
  state.updatedAt = updatedAt || new Date().toISOString();
  state.apiAvailable = apiAvailable;

  updateCollectionMetaUI();
  renderCategoryFilterBar();
}

function isLikelyStaticHost() {
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  return host.endsWith('.github.io') || window.location.protocol === 'file:';
}

function normalizeSheetCsvUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('有効なURLを入力してください（https://...）');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('http または https のURLを指定してください。');
  }

  // Already a Google Sheets CSV export, published CSV, or Apps Script Web App URL
  if (
    parsed.hostname === 'script.google.com' ||
    parsed.searchParams.get('output') === 'csv' ||
    parsed.searchParams.get('format') === 'csv'
  ) {
    return parsed.toString();
  }

  // Convert standard Google Sheets URL /spreadsheets/d/{ID}/edit...#gid={GID} -> /export?format=csv
  const match = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (parsed.hostname.includes('docs.google.com') && match) {
    const sheetId = match[1];
    let gid = parsed.searchParams.get('gid');
    if (!gid && parsed.hash) {
      const hashMatch = parsed.hash.match(/gid=(\d+)/);
      if (hashMatch) gid = hashMatch[1];
    }
    const exportUrl = new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/export`);
    exportUrl.searchParams.set('format', 'csv');
    if (gid) exportUrl.searchParams.set('gid', gid);
    return exportUrl.toString();
  }

  return parsed.toString();
}

function saveStaticCatalogCache(books, source) {
  try {
    const payload = {
      source,
      updatedAt: new Date().toISOString(),
      books,
    };
    window.localStorage.setItem(STATIC_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function loadStaticCatalogCache() {
  try {
    const raw = window.localStorage.getItem(STATIC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.books) && parsed.books.length > 0) {
      return parsed;
    }
  } catch {
    // Ignore corrupt cache
  }
  return null;
}

async function loadBooksData() {
  if (!isLikelyStaticHost()) {
    try {
      const res = await fetch('./api/books', { cache: 'no-cache' });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        throw new Error(`HTTP ${res.status}`);
      }
      const payload = await res.json();
      const books = Array.isArray(payload) ? payload : payload.books || [];
      if (books.length === 0) throw new Error('Empty API book list');
      indexCatalog(books, {
        source: payload.source || 'server/data/books.csv',
        updatedAt: payload.updatedAt,
        apiAvailable: true,
      });
      return;
    } catch {
      // Fall through to static mode cleanly
    }
  }

  // Static mode (GitHub Pages / static hosting): check browser localStorage cache first, then ./data/books.json
  const cached = loadStaticCatalogCache();
  if (cached) {
    indexCatalog(cached.books, {
      source: cached.source || 'ブラウザ保存データ',
      updatedAt: cached.updatedAt,
      apiAvailable: false,
    });
    return;
  }

  const fallbackRes = await fetch('./data/books.json', { cache: 'no-cache' });
  if (!fallbackRes.ok) {
    throw new Error('蔵書データの読み込みに失敗しました（./data/books.json）');
  }
  const json = await fallbackRes.json();
  const books = Array.isArray(json) ? json : json.books || [];
  indexCatalog(books, {
    source: '静的カタログ (./data/books.json)',
    updatedAt: new Date().toISOString(),
    apiAvailable: false,
  });
}

function updateCollectionMetaUI() {
  const countFormatted = state.books.length.toLocaleString('ja-JP');
  const headerCount = document.getElementById('book-count-label');
  if (headerCount) headerCount.textContent = `${countFormatted}冊所蔵`;

  const footerSource = document.getElementById('footer-data-source');
  if (footerSource) {
    footerSource.textContent = state.apiAvailable
      ? `API同期済 · ${countFormatted}冊`
      : `静的JSONモード · ${countFormatted}冊`;
  }

  const dialogTotal = document.getElementById('dialog-total-books');
  const dialogSource = document.getElementById('dialog-data-source');
  const dialogUpdated = document.getElementById('dialog-last-updated');
  if (dialogTotal) dialogTotal.textContent = `${countFormatted} 冊`;
  if (dialogSource) dialogSource.textContent = state.dataSource;
  if (dialogUpdated) dialogUpdated.textContent = formatUpdatedAt(state.updatedAt);
}

/* ==========================================================================
   Daily Recommendations Section
   ========================================================================== */

async function loadDailyRecommendations(dateStr) {
  state.dailyDate = dateStr;
  const dateInput = document.getElementById('daily-date-input');
  if (dateInput && dateInput.value !== dateStr) {
    dateInput.value = dateStr;
  }

  let rec = null;
  if (state.apiAvailable) {
    try {
      const res = await fetch(`./api/recommendations?date=${encodeURIComponent(dateStr)}&count=4`, {
        cache: 'no-cache',
      });
      if (res.ok) {
        rec = await res.json();
      }
    } catch {
      // Fallback to local engine
    }
  }
  if (!rec || !rec.featured) {
    rec = getDailyRecommendations(state.books, dateStr, 4);
  }
  state.dailyData = rec;
  renderDailyRecommendations(rec);
}

function renderDailyRecommendations(rec) {
  const themeEl = document.getElementById('daily-theme');
  const noteEl = document.getElementById('daily-curator-note');
  const badgeEl = document.getElementById('daily-date-badge');
  const featuredSlot = document.getElementById('daily-featured-slot');
  const picksGrid = document.getElementById('daily-picks-grid');

  if (!rec || !rec.featured) return;

  if (themeEl) themeEl.textContent = `本日のテーマ：「${rec.theme}」`;
  if (noteEl) noteEl.textContent = `司書より — ${rec.curatorNote}`;
  if (badgeEl) badgeEl.textContent = formatJapaneseDate(rec.date);

  const featured = rec.featured;
  const picks = (rec.picks || []).filter((p) => p && p.id !== featured.id).slice(0, 3);

  // Featured Book Showcase
  if (featuredSlot) {
    featuredSlot.replaceChildren();
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'featured-card';
    card.dataset.bookId = featured.id;

    const cover = document.createElement('div');
    cover.className = 'book-cover-art';
    cover.setAttribute('style', getCoverStyle(featured));
    cover.innerHTML = '';

    const coverCode = document.createElement('span');
    coverCode.className = 'book-cover-art__code';
    coverCode.textContent = featured.shelf_code || featured.id;

    const coverTitle = document.createElement('span');
    coverTitle.className = 'book-cover-art__title';
    coverTitle.textContent = featured.title;

    const coverAuthor = document.createElement('span');
    coverAuthor.className = 'book-cover-art__author';
    coverAuthor.textContent = featured.author;

    cover.append(coverCode, coverTitle, coverAuthor);

    const body = document.createElement('div');
    body.className = 'featured-card__body';

    const badges = document.createElement('div');
    badges.className = 'featured-card__badges';

    const featureBadge = document.createElement('span');
    featureBadge.className = 'mono-badge';
    featureBadge.textContent = '★ 本日のメイン選書';

    const catTag = document.createElement('span');
    catTag.className = 'category-tag';
    catTag.textContent = featured.category;

    const statusPill = document.createElement('span');
    statusPill.className = getStatusClass(featured.availability);
    statusPill.textContent = featured.availability;

    badges.append(featureBadge, catTag, statusPill);

    const title = document.createElement('h3');
    title.className = 'featured-card__title';
    title.textContent = featured.title;

    const meta = document.createElement('div');
    meta.className = 'featured-card__meta';
    meta.textContent = `${featured.author} · ${featured.published_year}年 · ★ ${Number(featured.rating).toFixed(1)} · ${featured.pages}頁`;

    const summary = document.createElement('p');
    summary.className = 'featured-card__summary';
    summary.textContent = featured.summary;

    const cta = document.createElement('span');
    cta.className = 'featured-card__cta';
    cta.textContent = '閲覧デスクと関連3冊の相関図を開く →';

    body.append(badges, title, meta, summary, cta);
    card.append(cover, body);
    card.addEventListener('click', () => {
      selectBook(featured.id, { scrollToReading: true, switchScene: 'reading' });
    });
    featuredSlot.appendChild(card);
  }

  // 3 Daily Picks
  if (picksGrid) {
    picksGrid.replaceChildren();
    picks.forEach((book, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pick-card';
      btn.dataset.bookId = book.id;

      const spine = document.createElement('div');
      spine.className = 'pick-card__spine';
      spine.setAttribute('style', getCoverStyle(book));
      spine.textContent = `0${idx + 1}`;

      const info = document.createElement('div');
      info.className = 'pick-card__info';

      const title = document.createElement('h3');
      title.className = 'pick-card__title';
      title.textContent = book.title;

      const meta = document.createElement('p');
      meta.className = 'pick-card__meta';
      meta.textContent = `${book.author} · ${book.category} · ★ ${Number(book.rating).toFixed(1)}`;

      info.append(title, meta);

      const arrow = document.createElement('span');
      arrow.className = 'pick-card__arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '→';

      btn.append(spine, info, arrow);
      btn.addEventListener('click', () => {
        selectBook(book.id, { scrollToReading: true, switchScene: 'reading' });
      });

      picksGrid.appendChild(btn);
    });
  }
}

/* ==========================================================================
   Reading Desk & 3-Book Interactive Correlation Graph
   ========================================================================== */

async function selectBook(bookId, { scrollToReading = false, switchScene = null, fromGraph = false } = {}) {
  const book = state.booksById.get(bookId) || state.books[0];
  if (!book) return;

  state.selectedBookId = book.id;

  // Update exploration trail (keep last 8 entries, avoid duplicate consecutive)
  const existingIdx = state.readingTrail.findIndex((b) => b.id === book.id);
  if (existingIdx !== -1) {
    state.readingTrail = state.readingTrail.slice(0, existingIdx + 1);
  } else {
    state.readingTrail.push({ id: book.id, title: book.title });
    if (state.readingTrail.length > 8) {
      state.readingTrail.shift();
    }
  }

  renderReadingTrail();
  renderBookDetail(book);

  // Highlight selected card in catalog grid if visible
  document.querySelectorAll('.book-card.is-selected').forEach((el) => el.classList.remove('is-selected'));
  const matchingCard = document.querySelector(`.book-card[data-book-id="${CSS.escape(book.id)}"]`);
  if (matchingCard) matchingCard.classList.add('is-selected');

  // Resolve 3-book relationship graph (try API first, fallback seamlessly to engine)
  let graph = null;
  if (state.apiAvailable) {
    try {
      const res = await fetch(`./api/books/${encodeURIComponent(book.id)}/graph`, { cache: 'no-cache' });
      if (res.ok) {
        graph = await res.json();
      }
    } catch {
      // Fallback to local engine
    }
  }
  if (!graph || !graph.center) {
    graph = getRelatedBooksGraph(state.books, book.id);
  }

  renderRelationshipGraph({
    svgEl: document.getElementById('relation-graph-svg'),
    previewEl: document.getElementById('graph-preview-card'),
    relatedButtonsEl: document.getElementById('graph-related-buttons'),
    summaryEl: document.getElementById('graph-node-summary'),
    graph,
    onSelectBook: (nextId) => {
      selectBook(nextId, {
        scrollToReading: false,
        switchScene: state.constellationExpanded ? 'constellation' : 'reading',
        fromGraph: true,
      });
    },
    onHoverState: (hovering) => {
      if (hovering && state.constellationExpanded) {
        sceneController.setAutoScene('constellation');
      }
    },
  });

  if (switchScene) {
    sceneController.setAutoScene(switchScene);
  } else if (fromGraph) {
    sceneController.setAutoScene(state.constellationExpanded ? 'constellation' : 'reading');
  }

  if (scrollToReading) {
    document.getElementById('section-reading')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    updateActiveNav('reading');
  }
}

function renderReadingTrail() {
  const list = document.getElementById('reading-trail');
  if (!list) return;
  list.replaceChildren();

  state.readingTrail.forEach((item, idx) => {
    const li = document.createElement('li');
    li.className = 'trail-item';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'trail-btn';
    btn.textContent = item.title;
    btn.title = item.title;
    if (idx === state.readingTrail.length - 1) {
      btn.setAttribute('aria-current', 'page');
    }
    btn.addEventListener('click', () => {
      selectBook(item.id, { scrollToReading: false, switchScene: 'reading' });
    });

    li.appendChild(btn);
    list.appendChild(li);
  });
}

function renderBookDetail(book) {
  const panel = document.getElementById('book-detail-panel');
  if (!panel) return;
  panel.replaceChildren();

  const top = document.createElement('div');
  top.className = 'book-detail__top';

  const cover = document.createElement('div');
  cover.className = 'book-cover-art';
  cover.setAttribute('style', getCoverStyle(book));

  const code = document.createElement('span');
  code.className = 'book-cover-art__code';
  code.textContent = book.shelf_code || book.id;

  const cTitle = document.createElement('span');
  cTitle.className = 'book-cover-art__title';
  cTitle.textContent = book.title;

  const cAuthor = document.createElement('span');
  cAuthor.className = 'book-cover-art__author';
  cAuthor.textContent = book.author;

  cover.append(code, cTitle, cAuthor);

  const head = document.createElement('div');
  const badges = document.createElement('div');
  badges.className = 'featured-card__badges';

  const idBadge = document.createElement('span');
  idBadge.className = 'mono-badge';
  idBadge.textContent = book.id;

  const catTag = document.createElement('span');
  catTag.className = 'category-tag';
  catTag.textContent = book.category;

  const status = document.createElement('span');
  status.className = getStatusClass(book.availability);
  status.textContent = book.availability;

  badges.append(idBadge, catTag, status);

  const titleEl = document.createElement('h3');
  titleEl.className = 'book-detail__title';
  titleEl.textContent = book.title;

  const authorEl = document.createElement('p');
  authorEl.className = 'book-detail__author';
  authorEl.textContent = `著: ${book.author}`;

  head.append(badges, titleEl, authorEl);
  top.append(cover, head);

  // Bibliographic metadata grid
  const metaGrid = document.createElement('div');
  metaGrid.className = 'book-detail__meta-grid';
  const metaRows = [
    ['請求記号（書架位置）', book.shelf_code || '—'],
    ['サブカテゴリ', book.sub_category || '—'],
    ['刊行年 / 頁数', `${book.published_year}年 · ${book.pages}頁`],
    ['評価スコア', `★ ${Number(book.rating).toFixed(1)} / 5.0`],
  ];
  for (const [label, value] of metaRows) {
    const cell = document.createElement('div');
    cell.className = 'meta-cell';
    const l = document.createElement('span');
    l.className = 'meta-cell__label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'meta-cell__value';
    v.textContent = value;
    cell.append(l, v);
    metaGrid.appendChild(cell);
  }

  // Summary
  const summary = document.createElement('p');
  summary.className = 'book-detail__summary';
  summary.textContent = book.summary;

  // Clickable keyword tags -> trigger instant search
  const kwWrap = document.createElement('div');
  kwWrap.className = 'book-detail__keywords';
  for (const kw of getBookKeywords(book)) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = `# ${kw}`;
    chip.title = `「${kw}」で書架を検索`;
    chip.addEventListener('click', () => {
      applySearchQuery(kw, { scrollToCatalog: true });
    });
    kwWrap.appendChild(chip);
  }

  panel.append(top, metaGrid, summary, kwWrap);
}

/* ==========================================================================
   Keyphrase Search & 1,000-Book Catalog Grid
   ========================================================================== */

function renderCategoryFilterBar() {
  const bar = document.getElementById('category-filter-bar');
  if (!bar) return;
  bar.replaceChildren();

  const counts = new Map();
  for (const b of state.books) {
    counts.set(b.category, (counts.get(b.category) || 0) + 1);
  }

  const allCats = ['all', ...CATEGORIES];
  for (const cat of allCats) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `category-btn${state.category === cat ? ' is-active' : ''}`;
    btn.dataset.category = cat;
    btn.setAttribute('aria-pressed', String(state.category === cat));

    const label = document.createElement('span');
    label.textContent = cat === 'all' ? 'すべて' : cat;

    const count = document.createElement('span');
    count.className = 'category-btn__count';
    count.textContent = String(cat === 'all' ? state.books.length : counts.get(cat) || 0);

    btn.append(label, count);
    btn.addEventListener('click', () => {
      state.category = cat;
      state.page = 1;
      syncCategoryButtons();
      runCatalogSearch({ switchToStacks: true });
    });
    bar.appendChild(btn);
  }
}

function syncCategoryButtons() {
  document.querySelectorAll('.category-btn[data-category]').forEach((btn) => {
    const active = btn.dataset.category === state.category;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function applySearchQuery(query, { scrollToCatalog = false } = {}) {
  state.query = String(query || '').trim();
  state.page = 1;

  const catalogInput = document.getElementById('catalog-search-input');
  const heroInput = document.getElementById('hero-search-input');
  if (catalogInput) catalogInput.value = state.query;
  if (heroInput) heroInput.value = state.query;

  runCatalogSearch({ switchToStacks: true });

  if (scrollToCatalog) {
    document.getElementById('section-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    updateActiveNav('catalog');
  }
}

function runCatalogSearch({ switchToStacks = false } = {}) {
  const searchRes = searchBooks(state.books, state.query, {
    category: state.category,
    sort: state.sort,
    limit: state.books.length || 1000,
  });

  // Apply availability filter on top of engine results
  const filteredResults =
    state.availability === 'all'
      ? searchRes.results
      : searchRes.results.filter((r) => r.book.availability === state.availability);

  state.lastSearchResult = {
    ...searchRes,
    total: filteredResults.length,
    results: filteredResults,
  };

  const totalPages = Math.max(1, Math.ceil(filteredResults.length / PAGE_SIZE));
  if (state.page > totalPages) state.page = 1;

  // Update live search metrics
  const hitEl = document.getElementById('search-hit-count');
  const msEl = document.getElementById('search-elapsed-ms');
  const clearBtn = document.getElementById('btn-clear-search');
  const banner = document.getElementById('active-query-banner');

  if (hitEl) hitEl.textContent = filteredResults.length.toLocaleString('ja-JP');
  if (msEl) msEl.textContent = Number(searchRes.elapsedMs).toFixed(1);
  if (clearBtn) clearBtn.hidden = !state.query;

  if (banner) {
    const hasFilter = Boolean(state.query || state.category !== 'all' || state.availability !== 'all');
    if (hasFilter) {
      banner.hidden = false;
      banner.replaceChildren();

      const info = document.createElement('span');
      const parts = [];
      if (state.query) parts.push(`検索語: 「${state.query}」`);
      if (state.category !== 'all') parts.push(`カテゴリ: ${state.category}`);
      if (state.availability !== 'all') parts.push(`状態: ${state.availability}`);
      info.textContent = `${parts.join(' / ')} — 全${state.books.length.toLocaleString('ja-JP')}冊中 ${filteredResults.length.toLocaleString('ja-JP')}冊が一致（${Number(searchRes.elapsedMs).toFixed(1)} ms）`;

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'chip';
      resetBtn.textContent = '条件をリセット';
      resetBtn.addEventListener('click', resetAllFilters);

      banner.append(info, resetBtn);
    } else {
      banner.hidden = true;
    }
  }

  // Highlight active quick chips
  document.querySelectorAll('.chip[data-quick-query]').forEach((chip) => {
    chip.classList.toggle('is-active', chip.dataset.quickQuery === state.query);
  });

  renderCatalogPage();

  if (switchToStacks && (state.query || state.category !== 'all')) {
    sceneController.setAutoScene('stacks');
  }
}

function resetAllFilters() {
  state.query = '';
  state.category = 'all';
  state.availability = 'all';
  state.sort = 'relevance';
  state.page = 1;

  const catalogInput = document.getElementById('catalog-search-input');
  const heroInput = document.getElementById('hero-search-input');
  const sortSel = document.getElementById('catalog-sort');
  const availSel = document.getElementById('catalog-availability');
  if (catalogInput) catalogInput.value = '';
  if (heroInput) heroInput.value = '';
  if (sortSel) sortSel.value = 'relevance';
  if (availSel) availSel.value = 'all';

  syncCategoryButtons();
  runCatalogSearch();
}

function renderCatalogPage() {
  const grid = document.getElementById('catalog-grid');
  const pagination = document.getElementById('catalog-pagination');
  if (!grid || !pagination) return;

  const { results, terms, total } = state.lastSearchResult;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startIdx = (state.page - 1) * PAGE_SIZE;
  const pageItems = results.slice(startIdx, startIdx + PAGE_SIZE);

  grid.replaceChildren();

  if (pageItems.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'catalog-empty';
    empty.innerHTML =
      '<h3>条件に一致する蔵書が見つかりませんでした</h3><p>キーワードを変えるか、カテゴリ絞り込みを解除して再度お試しください。</p>';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn--brass';
    btn.textContent = 'すべての蔵書を表示';
    btn.addEventListener('click', resetAllFilters);
    empty.appendChild(btn);
    grid.appendChild(empty);
  } else {
    const frag = document.createDocumentFragment();
    for (const entry of pageItems) {
      const book = entry.book;
      const card = document.createElement('article');
      card.className = `book-card${book.id === state.selectedBookId ? ' is-selected' : ''}`;
      card.dataset.bookId = book.id;

      const header = document.createElement('div');
      header.className = 'book-card__header';

      const catTag = document.createElement('span');
      catTag.className = 'category-tag';
      catTag.textContent = book.category;

      const status = document.createElement('span');
      status.className = getStatusClass(book.availability);
      status.textContent = book.availability;

      header.append(catTag, status);

      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'book-card__title-btn';
      titleBtn.appendChild(createHighlightedFragment(book.title, terms));
      titleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectBook(book.id, { scrollToReading: true, switchScene: 'reading' });
      });

      const meta = document.createElement('div');
      meta.className = 'book-card__meta';
      const authorSpan = document.createElement('span');
      authorSpan.appendChild(createHighlightedFragment(book.author, terms));
      const ratingSpan = document.createElement('span');
      ratingSpan.className = 'mono-value';
      ratingSpan.textContent = `★ ${Number(book.rating).toFixed(1)} · ${book.published_year}`;
      meta.append(authorSpan, ratingSpan);

      const summary = document.createElement('p');
      summary.className = 'book-card__summary';
      summary.appendChild(createHighlightedFragment(book.summary, terms));

      const tagsWrap = document.createElement('div');
      tagsWrap.className = 'book-card__tags';
      for (const kw of getBookKeywords(book).slice(0, 4)) {
        const tagBtn = document.createElement('button');
        tagBtn.type = 'button';
        tagBtn.className = 'book-card__tag';
        tagBtn.appendChild(createHighlightedFragment(kw, terms));
        tagBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          applySearchQuery(kw);
        });
        tagsWrap.appendChild(tagBtn);
      }

      const footer = document.createElement('div');
      footer.className = 'book-card__footer';
      const shelf = document.createElement('span');
      shelf.className = 'mono-value';
      shelf.textContent = `${book.id} · ${book.shelf_code}`;
      const actionHint = document.createElement('span');
      actionHint.textContent = '詳細・相関図 →';
      footer.append(shelf, actionHint);

      card.append(header, titleBtn, meta, summary, tagsWrap, footer);
      card.addEventListener('click', () => {
        selectBook(book.id, { scrollToReading: true, switchScene: 'reading' });
      });

      frag.appendChild(card);
    }
    grid.appendChild(frag);
  }

  // Render Pagination Controls
  pagination.replaceChildren();
  const info = document.createElement('span');
  info.className = 'pagination-info';
  if (total === 0) {
    info.textContent = '0件を表示';
  } else {
    const endIdx = Math.min(startIdx + PAGE_SIZE, total);
    info.textContent = `${(startIdx + 1).toLocaleString('ja-JP')}〜${endIdx.toLocaleString('ja-JP')}冊目を表示（全${total.toLocaleString('ja-JP')}冊 / ${state.page} / ${totalPages}ページ）`;
  }

  const controls = document.createElement('div');
  controls.className = 'pagination-controls';

  const makePageBtn = (label, targetPage, { disabled = false, active = false } = {}) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `page-btn${active ? ' is-active' : ''}`;
    btn.textContent = label;
    btn.disabled = disabled;
    if (active) btn.setAttribute('aria-current', 'page');
    btn.addEventListener('click', () => {
      state.page = targetPage;
      renderCatalogPage();
      document.getElementById('section-catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return btn;
  };

  controls.appendChild(makePageBtn('← 前へ', state.page - 1, { disabled: state.page <= 1 }));

  const pageNumbers = buildPageWindow(state.page, totalPages);
  for (const item of pageNumbers) {
    if (item === '...') {
      const dots = document.createElement('span');
      dots.textContent = '…';
      dots.style.padding = '0 6px';
      dots.style.color = 'var(--text-muted)';
      controls.appendChild(dots);
    } else {
      controls.appendChild(makePageBtn(String(item), item, { active: item === state.page }));
    }
  }

  controls.appendChild(makePageBtn('次へ →', state.page + 1, { disabled: state.page >= totalPages }));

  pagination.append(info, controls);
}

function buildPageWindow(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = [1];
  if (current > 3) pages.push('...');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p++) pages.push(p);
  if (current < total - 2) pages.push('...');
  pages.push(total);
  return pages;
}

/* ==========================================================================
   Google Sheets & CSV Management Modal (<dialog>)
   ========================================================================== */

function showSheetsFeedback(message, type = 'success') {
  const el = document.getElementById('sheets-feedback');
  if (!el) return;
  el.textContent = message;
  el.className = `sheets-feedback ${type === 'error' ? 'is-error' : 'is-success'}`;
  el.hidden = false;
}

function clearSheetsFeedback() {
  const el = document.getElementById('sheets-feedback');
  if (el) el.hidden = true;
}

function setupSheetsDialog() {
  const dialog = document.getElementById('sheets-dialog');
  const openBtn = document.getElementById('btn-open-sheets');
  const closeBtn = document.getElementById('btn-close-sheets');

  if (!dialog) return;
  setupDialogFallbacks(dialog);

  openBtn?.addEventListener('click', () => {
    clearSheetsFeedback();
    updateCollectionMetaUI();
    dialog.showModal();
  });

  closeBtn?.addEventListener('click', () => {
    closeTopLayerDialog(dialog);
  });

  // Tab switching inside dialog
  const tabs = dialog.querySelectorAll('.sheets-tab');
  const panels = {
    sync: document.getElementById('tab-panel-sync'),
    csv: document.getElementById('tab-panel-csv'),
    add: document.getElementById('tab-panel-add'),
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetKey = tab.dataset.tab;
      tabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', String(active));
      });
      for (const [key, panel] of Object.entries(panels)) {
        if (panel) panel.hidden = key !== targetKey;
      }
      clearSheetsFeedback();
    });
  });

  // 1. Google Sheets URL Sync
  const syncForm = document.getElementById('sheets-sync-form');
  syncForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const urlInput = document.getElementById('sheet-url-input');
    const submitBtn = document.getElementById('btn-sync-sheet');
    const sheetUrl = urlInput?.value.trim();
    if (!sheetUrl) return;

    submitBtn.disabled = true;
    submitBtn.textContent = '同期中…';
    clearSheetsFeedback();

    try {
      if (state.apiAvailable) {
        const res = await fetch('./api/sheets/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sheetUrl }),
        });
        const data = await res.json();
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `同期エラー (HTTP ${res.status})`);
        }

        await loadBooksData();
        const warnSuffix =
          Array.isArray(data.warnings) && data.warnings.length > 0
            ? `（${data.warnings.join(' / ')}）`
            : '';
        showSheetsFeedback(
          `Googleスプレッドシートから ${Number(data.total).toLocaleString('ja-JP')} 冊を同期しました${warnSuffix}`,
          'success'
        );
        showToast(`スプレッドシート同期完了（${data.total}冊）`);
      } else {
        // Static / GitHub Pages mode: fetch public CSV or GAS Web App JSON directly from browser
        const resolvedUrl = normalizeSheetCsvUrl(sheetUrl);
        let res;
        try {
          res = await fetch(resolvedUrl, { cache: 'no-cache' });
        } catch {
          throw new Error(
            'ブラウザからの直接取得がCORS制限でブロックされました。Googleスプレッドシートの「ファイル > 共有 > ウェブに公開（CSV形式）」のURLを使用するか、「CSV取込・出力」タブからCSVファイルを読み込んでください。'
          );
        }
        if (!res.ok) {
          throw new Error(`公開スプレッドシートの取得に失敗しました (HTTP ${res.status})`);
        }
        const contentType = res.headers.get('content-type') || '';
        const text = await res.text();
        let parsed = [];
        if (contentType.includes('application/json') || text.trim().startsWith('[') || text.trim().startsWith('{')) {
          const json = JSON.parse(text);
          parsed = Array.isArray(json) ? json : json.books || [];
        } else {
          parsed = parseBooksCSV(text);
        }
        if (parsed.length === 0) {
          throw new Error('有効な蔵書データが見つかりませんでした（CSVヘッダーと公開設定をご確認ください）。');
        }
        const sourceLabel = 'Googleスプレッドシート (ブラウザ直接同期)';
        indexCatalog(parsed, {
          source: sourceLabel,
          updatedAt: new Date().toISOString(),
          apiAvailable: false,
        });
        saveStaticCatalogCache(parsed, sourceLabel);
        showSheetsFeedback(
          `Googleスプレッドシートから ${parsed.length.toLocaleString('ja-JP')} 冊をブラウザへ同期・保存しました。`,
          'success'
        );
        showToast(`スプレッドシート直接同期完了（${parsed.length}冊）`);
      }

      await loadDailyRecommendations(state.dailyDate);
      runCatalogSearch();
      if (state.selectedBookId && state.booksById.has(state.selectedBookId)) {
        selectBook(state.selectedBookId);
      } else if (state.books[0]) {
        selectBook(state.books[0].id);
      }
    } catch (err) {
      showSheetsFeedback(err.message || 'スプレッドシートの同期に失敗しました。', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '今すぐ同期';
    }
  });

  // 2. UTF-8 BOM CSV Download
  const exportBtn = document.getElementById('btn-export-csv');
  exportBtn?.addEventListener('click', () => {
    if (state.apiAvailable) {
      window.location.href = './api/books/export.csv';
      showToast('UTF-8 BOM CSVのダウンロードを開始しました');
      return;
    }
    const csv = serializeBooksCSV(state.books);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aurelia_books.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('UTF-8 BOM CSVをローカル生成してダウンロードしました');
  });

  // 3. Local CSV Drag & Drop Import
  const dropzone = document.getElementById('csv-dropzone');
  const fileInput = document.getElementById('csv-file-input');

  const handleCSVFile = async (file) => {
    if (!file) return;
    clearSheetsFeedback();
    try {
      const csvText = await file.text();
      if (state.apiAvailable) {
        const res = await fetch('./api/sheets/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ csvText }),
        });
        const data = await res.json();
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || 'CSVの取り込みに失敗しました');
        }
        await loadBooksData();
        showSheetsFeedback(
          `${file.name} から ${Number(data.total).toLocaleString('ja-JP')} 冊をサーバーへ同期しました。`,
          'success'
        );
      } else {
        const parsed = parseBooksCSV(csvText);
        if (parsed.length === 0) throw new Error('有効な蔵書レコードが見つかりませんでした');
        const sourceLabel = `ローカルCSV (${file.name})`;
        indexCatalog(parsed, {
          source: sourceLabel,
          updatedAt: new Date().toISOString(),
          apiAvailable: false,
        });
        saveStaticCatalogCache(parsed, sourceLabel);
        showSheetsFeedback(
          `${file.name} から ${parsed.length.toLocaleString('ja-JP')} 冊をブラウザへ読み込み・保存しました。`,
          'success'
        );
      }

      await loadDailyRecommendations(state.dailyDate);
      runCatalogSearch();
      if (state.books[0]) {
        selectBook(state.books[0].id);
      }
      showToast(`CSVインポート完了（${state.books.length}冊）`);
    } catch (err) {
      showSheetsFeedback(err.message || 'CSVの解析に失敗しました。', 'error');
    }
  };

  dropzone?.addEventListener('click', () => fileInput?.click());
  dropzone?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput?.click();
    }
  });
  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone?.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-dragover');
  });
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleCSVFile(file);
  });
  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) handleCSVFile(file);
    fileInput.value = '';
  });

  // 4. Add Single Book Form
  const addForm = document.getElementById('add-book-form');
  addForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('btn-submit-book');
    const formData = new FormData(addForm);
    const payload = {
      title: String(formData.get('title') || '').trim(),
      author: String(formData.get('author') || '').trim(),
      category: String(formData.get('category') || CATEGORIES[0]),
      sub_category: String(formData.get('sub_category') || '').trim(),
      published_year: Number(formData.get('published_year')) || new Date().getFullYear(),
      shelf_code: String(formData.get('shelf_code') || '').trim(),
      availability: String(formData.get('availability') || '開架'),
      pages: Number(formData.get('pages')) || 280,
      rating: Number(formData.get('rating')) || 4.4,
      keywords: String(formData.get('keywords') || '').trim(),
      summary: String(formData.get('summary') || '').trim(),
    };

    if (!payload.title || !payload.author) {
      showSheetsFeedback('書名と著者は必須です。', 'error');
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = '登録中…';
    clearSheetsFeedback();

    try {
      let createdBook = null;
      if (state.apiAvailable) {
        const res = await fetch('./api/books', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || '蔵書の登録に失敗しました');
        }
        createdBook = data.book;
        await loadBooksData();
      } else {
        const newId = `BK-${String(state.books.length + 1).padStart(4, '0')}`;
        const keywordsList = payload.keywords
          .split(/[|,、\s]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        createdBook = {
          ...payload,
          id: newId,
          keywordsList: keywordsList.length > 0 ? keywordsList : [payload.category],
          keywords: (keywordsList.length > 0 ? keywordsList : [payload.category]).join('|'),
          relatedIds: [],
          related_ids: '',
          relatedDetails: [],
          related_reasons: '',
          recommended_seed: state.books.length + 1,
        };
        const updatedBooks = [...state.books, createdBook];
        indexCatalog(updatedBooks, {
          source: state.dataSource,
          updatedAt: new Date().toISOString(),
          apiAvailable: false,
        });
        saveStaticCatalogCache(updatedBooks, state.dataSource);
      }

      addForm.reset();
      runCatalogSearch();
      if (createdBook?.id) {
        selectBook(createdBook.id, { scrollToReading: false, switchScene: 'reading' });
      }
      showSheetsFeedback(`新規蔵書『${payload.title}』(${createdBook?.id || '登録済'}) を追加しました。`, 'success');
      showToast(`新規蔵書『${payload.title}』を追加しました`);
    } catch (err) {
      showSheetsFeedback(err.message || '登録中にエラーが発生しました。', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = '蔵書を登録する';
    }
  });
}

/* ==========================================================================
   Navigation, Controls & Scroll-Driven Scene Harmony
   ========================================================================== */

function updateActiveNav(key) {
  document.querySelectorAll('.nav-link[data-nav]').forEach((link) => {
    link.classList.toggle('is-active', link.dataset.nav === key);
  });
}

function setupEventBindings() {
  // Hero search form
  const heroForm = document.getElementById('hero-search-form');
  const heroInput = document.getElementById('hero-search-input');
  heroForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    applySearchQuery(heroInput?.value || '', { scrollToCatalog: true });
  });

  // Catalog search input with lightweight debounce
  const catalogInput = document.getElementById('catalog-search-input');
  let searchTimer = null;
  catalogInput?.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.query = catalogInput.value.trim();
      if (heroInput && heroInput.value !== state.query) {
        heroInput.value = state.query;
      }
      state.page = 1;
      runCatalogSearch({ switchToStacks: Boolean(state.query) });
    }, 90);
  });

  catalogInput?.addEventListener('focus', () => {
    sceneController.setAutoScene('stacks');
  });

  document.getElementById('btn-clear-search')?.addEventListener('click', () => {
    applySearchQuery('');
    catalogInput?.focus();
  });

  // Sort & availability dropdowns
  document.getElementById('catalog-sort')?.addEventListener('change', (e) => {
    state.sort = e.target.value;
    state.page = 1;
    runCatalogSearch();
  });

  document.getElementById('catalog-availability')?.addEventListener('change', (e) => {
    state.availability = e.target.value;
    state.page = 1;
    runCatalogSearch();
  });

  // Quick search chips (hero + catalog)
  document.querySelectorAll('.chip[data-quick-query]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const q = chip.dataset.quickQuery || '';
      const isFromHero = Boolean(chip.closest('#hero-quick-chips'));
      applySearchQuery(q, { scrollToCatalog: isFromHero });
    });
  });

  // Daily date controls (昨日 / 今日 / 明日 / date picker)
  document.getElementById('btn-date-prev')?.addEventListener('click', () => {
    loadDailyRecommendations(shiftDateString(state.dailyDate, -1));
  });
  document.getElementById('btn-date-today')?.addEventListener('click', () => {
    loadDailyRecommendations(formatLocalDate(new Date()));
  });
  document.getElementById('btn-date-next')?.addEventListener('click', () => {
    loadDailyRecommendations(shiftDateString(state.dailyDate, 1));
  });
  document.getElementById('daily-date-input')?.addEventListener('change', (e) => {
    if (e.target.value) {
      loadDailyRecommendations(e.target.value);
    }
  });

  // Constellation expanded focus toggle -> switches background to constellation scene
  const constellationBtn = document.getElementById('btn-toggle-constellation');
  const readingLayout = document.getElementById('reading-layout');
  constellationBtn?.addEventListener('click', () => {
    state.constellationExpanded = !state.constellationExpanded;
    readingLayout?.classList.toggle('is-constellation-expanded', state.constellationExpanded);
    constellationBtn.setAttribute('aria-pressed', String(state.constellationExpanded));
    if (state.constellationExpanded) {
      sceneController.setAutoScene('constellation');
    } else {
      sceneController.setAutoScene('reading');
    }
  });

  // Header scene & immersion controls
  document.getElementById('btn-night-mode')?.addEventListener('click', () => {
    const isNight = sceneController.toggleNightMode();
    showToast(isNight ? '夜間アトリウム空間へ切り替えました' : '自動空間モードに戻しました');
  });

  document.getElementById('btn-spatial-view')?.addEventListener('click', () => {
    sceneController.setSpatialView(true);
  });

  document.getElementById('btn-exit-spatial')?.addEventListener('click', () => {
    sceneController.setSpatialView(false);
  });

  document.getElementById('btn-toggle-motion')?.addEventListener('click', () => {
    const paused = sceneController.toggleMotion();
    showToast(paused ? '背景モーションを一時停止しました' : '背景モーションを再開しました');
  });

  // Primary nav clicks -> sync auto scene immediately
  document.querySelectorAll('.nav-link[data-nav]').forEach((link) => {
    link.addEventListener('click', () => {
      const target = link.dataset.nav;
      updateActiveNav(target);
      if (target === 'entrance') sceneController.setAutoScene('entrance');
      if (target === 'catalog') sceneController.setAutoScene('stacks');
      if (target === 'reading') {
        sceneController.setAutoScene(state.constellationExpanded ? 'constellation' : 'reading');
      }
    });
  });

  // Scroll-aware subtle scene harmony using IntersectionObserver
  const sections = [
    { el: document.getElementById('section-entrance'), nav: 'entrance', scene: 'entrance' },
    { el: document.getElementById('section-reading'), nav: 'reading', scene: 'reading' },
    { el: document.getElementById('section-catalog'), nav: 'catalog', scene: 'stacks' },
  ].filter((s) => s.el);

  if ('IntersectionObserver' in window && sections.length > 0) {
    const observer = new IntersectionObserver(
      (entries) => {
        let best = null;
        for (const entry of entries) {
          if (entry.isIntersecting && (!best || entry.intersectionRatio > best.intersectionRatio)) {
            best = entry;
          }
        }
        if (!best) return;
        const match = sections.find((s) => s.el === best.target);
        if (!match) return;
        updateActiveNav(match.nav);
        const desiredScene =
          match.scene === 'reading' && state.constellationExpanded ? 'constellation' : match.scene;
        sceneController.setAutoScene(desiredScene);
      },
      { threshold: [0.35, 0.6] }
    );
    sections.forEach((s) => observer.observe(s.el));
  }

  // Keyboard shortcut '/' focuses catalog search
  document.addEventListener('keydown', (e) => {
    if (
      e.key === '/' &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      document.activeElement?.tagName !== 'INPUT' &&
      document.activeElement?.tagName !== 'TEXTAREA' &&
      !document.getElementById('sheets-dialog')?.open
    ) {
      e.preventDefault();
      catalogInput?.focus();
    }
  });
}

/* ==========================================================================
   Bootstrap
   ========================================================================== */

async function bootstrap() {
  setupEventBindings();
  setupSheetsDialog();

  await Promise.all([sceneController.init(), loadBooksData()]);

  await loadDailyRecommendations(state.dailyDate);
  runCatalogSearch();

  // Pre-load today's featured book on the Reading Desk + 3-Book Correlation Graph
  const initialBookId = state.dailyData?.featured?.id || state.books[0]?.id;
  if (initialBookId) {
    await selectBook(initialBookId, { scrollToReading: false, switchScene: null });
  }
}

bootstrap().catch((err) => {
  console.error('[Aurelia Virtual Library] Initialization error:', err);
  showToast(err.message || '図書館の初期化中にエラーが発生しました');
});
