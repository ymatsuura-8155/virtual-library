# AURELIA Virtual Library — データスキーマ & API 仕様書

本書は **AURELIA VIRTUAL LIBRARY（バーチャル図書館）** における蔵書データベース（CSV / JSON / Googleスプレッドシート）、共通エンジン（`public/js/library_engine.js`）、およびサーバーAPI（`server/server.mjs`）の公式仕様です。

---

## 1. 蔵書データファイル構成

| ファイル | 形式 | 件数 | 用途 |
| :--- | :--- | :---: | :--- |
| `data/books.csv` | UTF-8 with BOM / RFC-4180 CSV | 1,000件 | 正本（Googleスプレッドシート・Excel直接互換） |
| `data/books.json` | UTF-8 JSON配列 | 1,000件 | 静的フォールバック・フロントエンド高速読込用 |
| `data/books_schema.json` | JSON Schema (Draft 2020-12) | — | カラム・制約定義 |
| `scripts/generate_books.py` | Python 3 スクリプト | — | 決定論的シード (`SEED=20261201`) による再生成スクリプト |
| `scripts/google_apps_script.gs` | Google Apps Script | — | Googleスプレッドシート管理メニュー・Web API連携 |

---

## 2. 必須カラム仕様（全16列）

| # | カラム名 | 型 | 制約 / 形式 | 例 |
| :-: | :--- | :--- | :--- | :--- |
| 1 | `id` | string | 一意（`BK-0001` 〜 `BK-1000`） | `BK-0001` |
| 2 | `title` | string | 全1,000件でユニーク | `静寂の図書館と記憶の回廊` |
| 3 | `author` | string | 著者名（日本人・海外翻訳著者） | `水瀬 栞` |
| 4 | `category` | enum | 下記10カテゴリのいずれか（各100件均等配分） | `文学・小説` |
| 5 | `sub_category` | string | 各カテゴリ内の細分類（各5種） | `現代長編小説` |
| 6 | `published_year` | integer | 西暦刊行年 | `2022` |
| 7 | `shelf_code` | string | 書架・NDC風請求記号 | `A1-913-01` |
| 8 | `keywords` | string | `\|` 区切りの4〜6語 | `記憶\|時間\|図書館\|静寂\|都市` |
| 9 | `summary` | string | 検索にヒットしやすい2〜3文の日本語あらすじ | `海辺の丘に建つ古い図書館で…` |
| 10 | `related_ids` | string | 自身以外の実在する異なる3冊のIDを `\|` 区切り | `BK-0018\|BK-0055\|BK-0401` |
| 11 | `related_reasons` | string | `理由ラベル:類似度(0.70〜0.98)` を `\|` 区切り3件 | `同一テーマ・記憶:0.93\|視点拡張・時間:0.86\|異分野架橋・都市:0.79` |
| 12 | `recommended_seed` | integer | 日替わりおすすめ決定用の決定論的シード値 | `7919` |
| 13 | `cover_prompt` | string | 表紙ビジュアル生成用英語プロンプト（文字なし） | `poetic literary book cover...` |
| 14 | `pages` | integer | ページ数（168〜656） | `320` |
| 15 | `rating` | number | 評価スコア（`3.8` 〜 `4.9`、小数点1桁） | `4.8` |
| 16 | `availability` | enum | `開架` \| `特別書庫` \| `貸出中` | `開架` |

### 10カテゴリ一覧（各100冊）
1. `文学・小説`（書架コード `A` / NDC `913`）
2. `歴史・地理`（書架コード `B` / NDC `210`）
3. `哲学・思想`（書架コード `C` / NDC `104`）
4. `科学・テクノロジー`（書架コード `D` / NDC `007`）
5. `芸術・建築`（書架コード `E` / NDC `520`）
6. `社会・経済`（書架コード `F` / NDC `331`）
7. `心理学・教育`（書架コード `G` / NDC `140`）
8. `自然科学・宇宙`（書架コード `H` / NDC `440`）
9. `ミステリー・SF`（書架コード `I` / NDC `933`）
10. `エッセイ・紀行`（書架コード `J` / NDC `914`）

### パース時の展開フィールド（`parseBooksCSV` / `books.json`）
CSV読み込み後、各 `Book` オブジェクトには上記16列に加えて以下の配列フィールドが付与されます。

- `keywordsList: string[]` — `keywords` を `|` で分割した配列
- `relatedIds: string[]` — `related_ids` を `|` で分割した配列（長さ3）
- `relatedDetails: Array<{ id: string, reason: string, score: number }>` — `related_ids` と `related_reasons` を結合・数値化した配列

---

## 3. 共通エンジン API (`public/js/library_engine.js`)

ブラウザ・Node.js 両対応のゼロ依存 ES Module です。

### `parseBooksCSV(csvText) -> Book[]`
- UTF-8 BOM (`\uFEFF`) を自動除去し、RFC-4180 準拠（ダブルクォートエスケープ・セル内改行・カンマ対応）でパースします。
- 数値型変換および `keywordsList`, `relatedIds`, `relatedDetails` への展開を行います。

### `serializeBooksCSV(books) -> string`
- Googleスプレッドシート・Excelで文字化けしない UTF-8 with BOM (`\uFEFF`) 付き RFC-4180 CSV（CRLF改行）を生成します。

### `getDailyRecommendations(books, dateStr?, count = 4)`
- 返却型: `{ date, theme, curatorNote, featured: Book, picks: Book[] }`
- `dateStr` は `YYYY-MM-DD`（省略時はローカル当日）。
- 日付文字列と各蔵書の `recommended_seed` を FNV-1a ハッシュ＋Mulberry32 乱数で決定論的にスコアリングし、カテゴリが偏らないようメイン1冊 (`featured`) ＋おすすめ3冊 (`picks`) の計4冊を選出します。
- 同日であれば常に同一結果を返し、日付が変わるとテーマ・司書コメント・選書が毎日変化します。

### `searchBooks(books, query, options = { category: 'all', sort: 'relevance', limit: 1000 })`
- 返却型: `{ total, query, terms, elapsedMs, results: [{ book, score, matchedFields }] }`
- 対象フィールド: `id`, `shelf_code`, `title`, `author`, `keywords`, `category`, `sub_category`, `summary`
- 機能:
  - NFKC正規化（全角英数・半角カナ統一）、大文字小文字無視、ひらがな／カタカナ同一視
  - 複数語スペース区切り AND 検索＋全語直接一致ボーナス
  - 双方向シソーラス展開（例: `宇宙 ↔ 天文/星/量子`, `AI ↔ 人工知能/機械学習/知識グラフ`, `歴史 ↔ 戦国/古代/近代`, `ミステリー ↔ 推理/探偵/密室`, `建築 ↔ 空間/都市/デザイン` など12クラスタ）
  - `WeakMap` による正規化インデックスキャッシュにより、1,000件検索を **1〜3ms** で応答

### `getRelatedBooksGraph(books, bookId)`
- 返却型: `{ center: Book, nodes: [{ id, book, isCenter, relation, score }], edges: [{ source, target, label, score, isPrimary }] }`
- 中心1冊＋関連図書**ちょうど3冊**の計4ノード、および3本の主エッジ（`isPrimary: true`）＋関連図書間の共通キーワード・著者・サブカテゴリによる補助エッジ（`isPrimary: false`）を返します。
- CSV編集で `related_ids` が空・欠損・無効IDになった場合でも、リアルタイム類似度計算により自動で3冊を補完します。

---

## 4. HTTP サーバー API (`server/server.mjs`)

Node.js 標準モジュールのみ（外部パッケージ不要）で動作します。デフォルトポートは `4173`（環境変数 `PORT` で変更可能）。

| メソッド | パス | 説明 |
| :--- | :--- | :--- |
| `GET` | `/api/health` | ヘルスチェック（蔵書件数・最終更新日時） |
| `GET` | `/api/books` | CSVからロードした全蔵書JSON（`total`, `updatedAt`, `source`, `categories`, `books`）。`?q=&category=&sort=&limit=` も対応 |
| `POST` | `/api/books` | 新規蔵書1件を追加し、`data/books.csv` と `data/books.json` に永続化（関連3冊未指定時は自動算出） |
| `GET` | `/api/books/export.csv` | UTF-8 BOM付きスプレッドシート互換CSVのダウンロード |
| `POST` | `/api/sheets/sync` | `{ sheetUrl }`（Google Sheets通常URLは自動で `/export?format=csv` へ変換）または `{ csvText }` を受信し、スキーマ検証・リンク補完のうえ `data/books.csv` & `data/books.json` を更新 |
| `GET` | `/api/recommendations?date=YYYY-MM-DD&count=4` | 指定日の日替わりおすすめ取得 |
| `GET` | `/api/books/:id/graph` | 指定蔵書の中心1冊＋関連3冊相関図データ取得 |
| `GET` | `/api/search?q=...` | サーバー側全文検索API |
| `GET` | `/*` / `/data/*` | `public/` および `data/` の静的ファイル配信 |

---

## 5. Googleスプレッドシート連携手順

1. **初回テンプレート取得**: アプリ内の「スプレッドシート管理 > CSVダウンロード」または `data/books.csv` を取得。
2. **Googleスプレッドシートへ取込**: 新規スプレッドシートで `ファイル > インポート > アップロード` を選択。
3. **共有設定**: 右上「共有」から「リンクを知っている全員（閲覧者）」に設定（または `ファイル > 共有 > ウェブに公開` でCSV形式を選択）。
4. **アプリへ同期**: スプレッドシートのURL（`/spreadsheets/d/{ID}/edit...` のままでOK）を「スプレッドシート管理」画面に入力して同期を実行すると、自動的に `/export?format=csv` へ変換され、蔵書カタログ全体が即時更新されます。
5. **高度な運用（任意）**: `scripts/google_apps_script.gs` をスプレッドシートの Apps Script に登録すると、入力規則の自動設定・整合性チェック・Web API公開が可能になります。
