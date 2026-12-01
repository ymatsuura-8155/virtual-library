/**
 * AURELIA VIRTUAL LIBRARY - Google Apps Script (GAS) Connector
 *
 * Googleスプレッドシートを「AURELIA バーチャル図書館」の蔵書データベースとして
 * 運用するためのスクリプトです。
 *
 * 【導入手順】
 * 1. Googleスプレッドシートを新規作成し、`data/books.csv` を
 *    「ファイル > インポート > アップロード」で取り込みます。
 * 2. 「拡張機能 > Apps Script」を開き、このファイルの内容を貼り付けて保存します。
 * 3. スプレッドシートを再読み込みすると「AURELIA 図書館」メニューが追加されます。
 * 4. 任意で「デプロイ > 新しいデプロイ > ウェブアプリ」（アクセス: 全員）を行うと、
 *    JSON / CSV のAPIエンドポイントおよび新規蔵書追記Webhookとして利用できます。
 */

const SHEET_NAME = 'books';

const REQUIRED_HEADERS = [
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

const CATEGORIES = [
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

const AVAILABILITIES = ['開架', '特別書庫', '貸出中'];

/**
 * スプレッドシート起動時にカスタムメニューを追加
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('AURELIA 図書館')
    .addItem('蔵書シートの初期化・書式設定', 'initializeCatalogSheet')
    .addItem('データ整合性チェック（重複・関連3冊検証）', 'validateCatalogSheet')
    .addSeparator()
    .addItem('公開CSV同期URLを表示', 'showSyncUrlDialog')
    .addItem('バーチャル図書館サーバーへ即時同期', 'pushToLibraryServer')
    .addToUi();
}

/**
 * 蔵書シートを取得（存在しない場合はアクティブシートを使用）
 */
function getCatalogSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SHEET_NAME) || ss.getActiveSheet();
}

/**
 * ヘッダー行・入力規則・見やすい書式を初期化
 */
function initializeCatalogSheet() {
  const sheet = getCatalogSheet_();
  const lastRow = sheet.getLastRow();

  if (lastRow === 0) {
    sheet.getRange(1, 1, 1, REQUIRED_HEADERS.length).setValues([REQUIRED_HEADERS]);
  }

  // ヘッダースタイル
  const headerRange = sheet.getRange(1, 1, 1, REQUIRED_HEADERS.length);
  headerRange
    .setBackground('#231B15')
    .setFontColor('#F4EBD9')
    .setFontWeight('bold');
  sheet.setFrozenRows(1);

  // カテゴリと貸出区分のプルダウン入力規則を設定
  const maxRows = Math.max(sheet.getMaxRows(), 1050);
  const catCol = REQUIRED_HEADERS.indexOf('category') + 1;
  const availCol = REQUIRED_HEADERS.indexOf('availability') + 1;

  const catRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(CATEGORIES, true)
    .setAllowInvalid(true)
    .build();
  const availRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(AVAILABILITIES, true)
    .setAllowInvalid(false)
    .build();

  sheet.getRange(2, catCol, maxRows - 1, 1).setDataValidation(catRule);
  sheet.getRange(2, availCol, maxRows - 1, 1).setDataValidation(availRule);

  SpreadsheetApp.getUi().alert(
    'AURELIA 図書館シートの書式・入力規則を設定しました。\n' +
      'data/books.csv をインポートしてご利用ください。'
  );
}

/**
 * 蔵書データの整合性を検証（必須項目・重複ID・関連図書3冊リンク）
 */
function validateCatalogSheet() {
  const sheet = getCatalogSheet_();
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    SpreadsheetApp.getUi().alert('データ行が存在しません。');
    return;
  }

  const headers = values[0].map((h) => String(h).trim());
  const missingCols = REQUIRED_HEADERS.filter((col) => headers.indexOf(col) === -1);
  if (missingCols.length > 0) {
    SpreadsheetApp.getUi().alert('必須カラムが不足しています: ' + missingCols.join(', '));
    return;
  }

  const idx = {};
  headers.forEach((h, i) => (idx[h] = i));

  const idSet = new Set();
  const errors = [];

  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const id = String(row[idx.id] || '').trim();
    const title = String(row[idx.title] || '').trim();
    const author = String(row[idx.author] || '').trim();
    if (!id || !title || !author) {
      errors.push(`行 ${r + 1}: id / title / author のいずれかが空です`);
      continue;
    }
    if (idSet.has(id)) {
      errors.push(`行 ${r + 1}: ID "${id}" が重複しています`);
    }
    idSet.add(id);
  }

  // related_ids の存在・3件チェック
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const id = String(row[idx.id] || '').trim();
    const rels = String(row[idx.related_ids] || '')
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    const uniqueRels = Array.from(new Set(rels));
    if (uniqueRels.length !== 3) {
      errors.push(`行 ${r + 1} (${id}): related_ids が3件ではありません (${uniqueRels.length}件)`);
    } else if (uniqueRels.indexOf(id) !== -1) {
      errors.push(`行 ${r + 1} (${id}): 自分自身を related_ids に含めています`);
    } else {
      uniqueRels.forEach((rid) => {
        if (!idSet.has(rid)) {
          errors.push(`行 ${r + 1} (${id}): 存在しない関連ID "${rid}" を参照しています`);
        }
      });
    }
    if (errors.length >= 20) break;
  }

  if (errors.length === 0) {
    SpreadsheetApp.getUi().alert(
      `検証成功！ 全 ${values.length - 1} 件の蔵書データと関連図書3冊リンクに異常はありません。`
    );
  } else {
    SpreadsheetApp.getUi().alert(
      `検証エラー（先頭${errors.length}件を表示）:\n\n` + errors.join('\n')
    );
  }
}

/**
 * アプリの「スプレッドシート管理」画面に貼り付けるCSVエクスポートURLを表示
 */
function showSyncUrlDialog() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getCatalogSheet_();
  const exportUrl =
    'https://docs.google.com/spreadsheets/d/' +
    ss.getId() +
    '/export?format=csv&gid=' +
    sheet.getSheetId();

  SpreadsheetApp.getUi().alert(
    '以下のURLをバーチャル図書館の「スプレッドシート管理 > Googleスプレッドシート同期」に貼り付けてください。\n' +
      '（※スプレッドシートの共有設定を「リンクを知っている全員（閲覧者）」にしておく必要があります）\n\n' +
      exportUrl
  );
}

/**
 * シート内容をRFC-4180準拠のCSV文字列へ変換
 */
function sheetToCsv_(sheet) {
  const values = sheet.getDataRange().getDisplayValues();
  return values
    .map((row) =>
      row
        .map((cell) => {
          const str = String(cell === null || cell === undefined ? '' : cell);
          if (/[",\r\n]/.test(str)) {
            return '"' + str.replace(/"/g, '""') + '"';
          }
          return str;
        })
        .join(',')
    )
    .join('\r\n');
}

/**
 * 外部公開サーバー（例: ngrok / Cloud Run 経由の server.mjs）へシートCSVを即時プッシュ
 */
function pushToLibraryServer() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getDocumentProperties();
  const savedEndpoint = props.getProperty('SYNC_ENDPOINT') || 'https://your-library-host/api/sheets/sync';

  const prompt = ui.prompt(
    'バーチャル図書館サーバー同期',
    '同期先エンドポイントURL (/api/sheets/sync) を入力してください:',
    ui.ButtonSet.OK_CANCEL
  );
  if (prompt.getSelectedButton() !== ui.Button.OK) return;

  const endpoint = (prompt.getResponseText() || savedEndpoint).trim();
  props.setProperty('SYNC_ENDPOINT', endpoint);

  const csvText = sheetToCsv_(getCatalogSheet_());
  const res = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ csvText: csvText }),
    muteHttpExceptions: true,
  });

  ui.alert(`同期結果 (HTTP ${res.getResponseCode()}):\n${res.getContentText()}`);
}

/**
 * Webアプリ GET エンドポイント
 *  - ?format=csv  (デフォルト): UTF-8 CSVを返却
 *  - ?format=json : 蔵書JSON配列を返却
 */
function doGet(e) {
  const format = (e && e.parameter && e.parameter.format) || 'csv';
  const sheet = getCatalogSheet_();

  if (format === 'json') {
    const values = sheet.getDataRange().getValues();
    if (values.length < 2) {
      return ContentService.createTextOutput('[]').setMimeType(ContentService.MimeType.JSON);
    }
    const headers = values[0].map((h) => String(h).trim());
    const books = values.slice(1).map((row) => {
      const obj = {};
      headers.forEach((h, i) => (obj[h] = row[i]));
      return obj;
    });
    return ContentService.createTextOutput(
      JSON.stringify({ total: books.length, updatedAt: new Date().toISOString(), books: books })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  const csv = '\uFEFF' + sheetToCsv_(sheet);
  return ContentService.createTextOutput(csv).setMimeType(ContentService.MimeType.CSV);
}

/**
 * Webアプリ POST エンドポイント（新規蔵書をスプレッドシート末尾へ1件追加）
 */
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const sheet = getCatalogSheet_();
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map((h) => String(h).trim());

    const row = headers.map((col) => (body[col] !== undefined ? body[col] : ''));
    sheet.appendRow(row);

    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, id: body.id || '', appendedAt: new Date().toISOString() })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
