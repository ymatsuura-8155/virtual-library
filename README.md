# AURELIA VIRTUAL LIBRARY — 静寂と知のバーチャル図書館

1,000冊の蔵書データ、リアルな図書館建築空間の没入映像、毎日入れ替わる司書おすすめ選書、高速キーフレーズ検索、そして選択した1冊から広がる**関連図書3冊のインタラクティブ相関図**を備えたバーチャル図書館アプリケーションです。  
外部 npm パッケージに依存せず、Node.js 標準モジュールのみで即座に起動・運用でき、蔵書マスターは **Googleスプレッドシート / UTF-8 BOM CSV** と双方向に連携します。

---

## 主な機能

1. **リアルな図書館空間の映像体験（5シーン自動・手動切替）**
   - `public/assets/scene_*.jpg`（1920px 高画質建築ビジュアル5種）を二重レイヤーで滑らかにクロスフェード。
   - 画面状態（入館→エントランス、検索→大書架回廊、図書閲覧→静謐な閲覧室、相関図拡大→円形ドーム特別書庫、夜間モード→夜間アトリウム）に連動し、穏やかな Ken Burns モーション・微細なマウスパララックス・光の塵演出を行います。
   - 「空間ビュー」ボタンでUIを一時非表示にして館内空間のみを鑑賞でき、`prefers-reduced-motion` およびフッターの「背景モーション停止」ボタンにも対応しています。
2. **入館演出 & 毎日のおすすめ図書**
   - 日付ハッシュ（決定論的アルゴリズム）により、メイン選書1冊＋おすすめ3冊、本日のテーマ、司書コメントが毎日変化します。
   - ヘッダーの「← 昨日」「今日」「明日 →」および日付ピッカーで、任意の日付の選書を即座に確認できます。
3. **キーフレーズ高速横断検索（1,000冊を平均 ~1ms で検索）**
   - 書名・著者・カテゴリ・サブカテゴリ・キーワード・あらすじ・請求記号・IDを横断検索。
   - NFKC正規化、ひらがな／カタカナ同一視、複数語AND検索、関連語シソーラス展開（例: `AI ↔ 人工知能`, `宇宙 ↔ 天文/星/量子`, `建築 ↔ 空間/都市`, `ミステリー ↔ 推理/探偵`）、10カテゴリ絞り込み、所蔵状態フィルタ、ハイライト表示、24件ページネーションに対応。
4. **図書詳細 & 関連図書3冊のインタラクティブ相関図（SVG）**
   - 任意の蔵書を選ぶと閲覧デスクが開き、中央に選択中の図書・周囲に**ちょうど3冊の関連図書**を曲線エッジ（関係理由・類似度％ラベル付き）および共通テーマの補助破線で描画します。
   - 関連ノードにホバーで詳細プレビュー、**クリックするとその図書へ遷移して相関図を再構築**でき、上部の「知の連鎖履歴」パンくずから辿った本へ戻れます。
5. **Googleスプレッドシート互換 蔵書管理**
   - ヘッダーの「スプレッドシート管理」ダイアログから、公開GoogleスプレッドシートURLの即時同期、ローカルCSVのドラッグ＆ドロップ取込、UTF-8 BOM付きCSVエクスポート、新規蔵書1件追加が可能です。

---

## クイックスタート（起動手順）

### 動作要件
- **Node.js** v18 以上（v26 で検証済み・外部 npm パッケージ不要）
- **Python 3**（蔵書ダミーデータ1,000件を再生成する場合のみ）
- **macOS `sips` / `curl`**（Imagen / Nano Banana 画像アセットを再生成する場合のみ）

### 起動コマンド
```bash
cd virtual-library
node server/server.mjs
```

起動後、ブラウザで以下にアクセスしてください:
- **URL**: `http://localhost:4173`
- **ポート変更**: `PORT=8080 node server/server.mjs`

### 自動統合検証の実行
蔵書1,000件の整合性、全1,000冊の相関図生成、検索速度（平均50ms未満）、10日間の日替わりおすすめ、5枚の空間JPEG、HTTPサーバー全エンドポイントを一括検証できます。

```bash
node tests/verify_library.mjs
```

---

## GitHub Pages で公開する手順

本アプリは相対パス構成および静的フォールバック対応済みで、GitHub Actions ワークフロー（`.github/workflows/pages.yml`）を同梱しています。`main` ブランチへ push するだけで、`public/` と `data/books.json`・`data/books.csv` が自動的に GitHub Pages へデプロイされます。

1. GitHub 上で新規リポジトリ（例: `virtual-library`）を作成します。
2. ターミナルで `virtual-library` フォルダを Git 初期化して push します:
   ```bash
   cd virtual-library
   git init
   git add .
   git commit -m "Initial commit: Aurelia Virtual Library"
   git branch -M main
   git remote add origin https://github.com/<あなたのユーザー名>/virtual-library.git
   git push -u origin main
   ```
3. GitHub リポジトリ画面の **Settings → Pages** を開き、**Build and deployment > Source** を **「GitHub Actions」** に設定します。
4. Actions の完了後、`https://<あなたのユーザー名>.github.io/virtual-library/` で公開されます。

> **GitHub Pages（静的モード）での動作仕様**
> - 1,000冊カタログ読込（`./data/books.json`）、日替わりおすすめ＆日付切替、高速キーフレーズ検索、3冊相関図、5種の館内空間映像がすべてブラウザ内で動作します。
> - 「スプレッドシート管理」からの**公開スプレッドシートURL同期（CSV / GAS Webアプリ）**、**ローカルCSV取込・出力**、**新規蔵書追加**もブラウザ内で動作し、変更内容は `localStorage` に自動保存されます。

---

## ディレクトリ構成

```text
virtual-library/
├── README.md                              # 本ドキュメント（起動・運用・連携・再生成手順）
├── data/
│   ├── books.csv                          # 蔵書正本（UTF-8 with BOM / RFC-4180、1,000件）
│   ├── books.json                         # 静的フォールバック用JSON（1,000件）
│   └── books_schema.json                  # 16カラム JSON Schema 定義
├── docs/
│   ├── DATA_SCHEMA.md                     # データスキーマ・エンジン・サーバーAPI詳細仕様
│   └── VISUAL_SPEC.md                     # 5シーン空間演出・Ken Burns・アセット仕様
├── public/
│   ├── index.html                         # メインHTML（エントランス・閲覧デスク・検索・管理ダイアログ）
│   ├── css/styles.css                     # 書斎ガラスモーフィズムUI・アニメーション・レスポンシブ設計
│   ├── js/
│   │   ├── library_engine.js              # ブラウザ＆Node.js両対応 共通エンジン（CSV/検索/推薦/相関図）
│   │   ├── scene_controller.js            # 5シーン背景クロスフェード・Ken Burns・空間ビュー制御
│   │   ├── graph.js                       # 中心1冊＋関連3冊 SVGインタラクティブ相関図コンポーネント
│   │   └── app.js                         # UI状態管理・API/JSONフォールバック・スプレッドシート同期
│   └── assets/
│       ├── manifest.json                  # 5シーンのパス・グラデーション・Ken Burns定義
│       ├── scene_entrance.jpg             # 入館・エントランスホール
│       ├── scene_stacks.jpg               # 検索・大書架回廊
│       ├── scene_reading_room.jpg         # 図書詳細・静謐な閲覧室
│       ├── scene_archive_constellation.jpg # 相関図フォーカス・円形ドーム特別書庫
│       └── scene_evening_atrium.jpg       # 夜間モード・夜間アトリウム
├── scripts/
│   ├── generate_books.py                  # 決定論的シード(20261201)による1,000件データ再生成スクリプト
│   ├── generate_library_assets.sh         # Imagen優先→Nano Banana自動フォールバック画像再生成スクリプト
│   └── google_apps_script.gs              # Googleスプレッドシート拡張メニュー＆Web API連携GAS
├── server/
│   └── server.mjs                         # ゼロ依存 Node.js HTTPサーバー（API + 静的配信）
└── tests/
    └── verify_library.mjs                 # 自動統合検証スクリプト（6カテゴリ a〜f）
```

---

## Googleスプレッドシート連携・蔵書管理手順

蔵書データの正本は `data/books.csv`（UTF-8 with BOM、16カラム）です。Googleスプレッドシートで編集・管理したデータをワンクリックで図書館へ反映できます。

### 1. スプレッドシートへの初回インポート
1. アプリ右上の **「スプレッドシート管理」** → **「CSV取込・出力」** タブから **「UTF-8 BOM CSVをダウンロード」** をクリック（または `data/books.csv` を直接使用）。
2. 新規 Googleスプレッドシートを開き、`ファイル > インポート > アップロード` から `books.csv` を読み込みます。

### 2. 公開URLを使った即時同期（`POST /api/sheets/sync`）
1. Googleスプレッドシート右上の **「共有」** で「リンクを知っている全員（閲覧者）」に設定します（または `ファイル > 共有 > ウェブに公開` で CSV 形式を選択）。
2. スプレッドシートの URL をコピーします（通常の `/spreadsheets/d/{ID}/edit#gid=0` のままで構いません。サーバーが自動で `/export?format=csv` へ変換します）。
3. アプリの **「スプレッドシート管理」** → **「スプレッドシート同期」** タブに URL を貼り付けて **「今すぐ同期」** を押すと、スキーマ検証および欠損リンクの自動補完を行ったうえで `data/books.csv` と `data/books.json` が更新され、画面に即時反映されます。

### 3. ローカルCSVのドラッグ＆ドロップ取込・新規1件追加
- **CSV取込**: 「CSV取込・出力」タブのドロップゾーンに `.csv` ファイルをドロップすると即時同期されます。
- **新規蔵書追加**: 「新規蔵書を追加」タブから1冊ずつ登録できます（`POST /api/books`）。関連図書が未指定でも類似度計算により自動で3冊が関連付けられます。

### 4. Google Apps Script による高度な運用（任意）
1. 対象スプレッドシートで `拡張機能 > Apps Script` を開きます。
2. `scripts/google_apps_script.gs` の内容を貼り付けて保存し、スプレッドシートを再読み込みします。
3. 上部メニューに **「AURELIA 図書館」** が追加され、シート初期化・書式設定・入力規則付与・重複／関連3冊整合性チェック・WebアプリAPI公開がシート上から行えます。

### 5. ダミー蔵書1,000件の初期状態への再生成
```bash
python3 scripts/generate_books.py
```
決定論的シード（`SEED = 20261201`）により、10カテゴリ各100冊の計1,000件（`data/books.csv` および `data/books.json`）が再生成されます。

---

## Imagen / Nano Banana 空間アセット再生成手順

図書館の5つの空間背景画像（`public/assets/scene_*.jpg`）は、`scripts/generate_library_assets.sh` によってコマンド一つで再生成できます。

### フォールバック仕様
1. **第1優先**: `imagen-4.0-generate-001`（Gemini API `:predict`）
2. **第2優先**: `imagen-3.0-generate-002`（Gemini API `:predict`）
3. **自動フォールバック**: **Nano Banana (`gemini-nano-banana-2.1`)**
   - Imagen がトークン上限・クォータ超過（HTTP `429` / `RESOURCE_EXHAUSTED`）や利用不可エラー（HTTP `403` / `404` / `503`）を返した場合、自動的に Nano Banana へ切り替えて生成を継続します。
4. 生成後は macOS `sips` により横幅 `1920px`・品質 `85` の JPEG へ最適化し、JPEGマジックバイトおよび最小ファイルサイズ（`> 10KB`）を自動検証します。

### 実行コマンド例
```bash
export GEMINI_API_KEY="your-gemini-api-key"

# 全5シーンを Imagen 優先（トークン上限時は Nano Banana へ自動フォールバック）で再生成
bash scripts/generate_library_assets.sh

# 特定のシーンのみ再生成（entrance / stacks / reading / constellation / evening）
bash scripts/generate_library_assets.sh --scene constellation

# Nano Banana を最初から優先して生成
bash scripts/generate_library_assets.sh --prefer-nanobanana

# API呼び出しを行わずに設定とプロンプトを確認（ドライラン）
bash scripts/generate_library_assets.sh --dry-run
```

---

## HTTP API リファレンス（抜粋）

詳細は [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) および [docs/VISUAL_SPEC.md](docs/VISUAL_SPEC.md) を参照してください。

| メソッド | エンドポイント | 概要 |
| :--- | :--- | :--- |
| `GET` | `/api/health` | サーバー稼働状態・蔵書件数・最終更新日時 |
| `GET` | `/api/books` | 全蔵書JSON（`?q=&category=&sort=&limit=` 対応） |
| `POST` | `/api/books` | 新規蔵書1件追加（CSV・JSON双方へ永続化） |
| `GET` | `/api/books/export.csv` | UTF-8 BOM付きスプレッドシート互換CSVダウンロード |
| `POST` | `/api/sheets/sync` | `{ sheetUrl }` または `{ csvText }` による蔵書一括同期 |
| `GET` | `/api/recommendations?date=YYYY-MM-DD` | 指定日の日替わりおすすめ取得 |
| `GET` | `/api/books/:id/graph` | 指定蔵書の中心1冊＋関連図書3冊の相関図データ取得 |
| `GET` | `/api/search?q=...` | サーバー側キーフレーズ検索 |
