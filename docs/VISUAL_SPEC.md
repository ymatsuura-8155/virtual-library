# Visual & Spatial Choreography Specification — AURELIA VIRTUAL LIBRARY

本書は、バーチャル図書館「AURELIA VIRTUAL LIBRARY」におけるリアルな図書館空間映像アセットの構成、画面状態に応じたシーン切替ルール、Ken Burns モーション設計、および Imagen / Nano Banana 自動フォールバック再生成パイプラインの仕様を定義する。

---

## 1. ビジュアルディレクション

- **コンセプト**: 「静寂と知の建築空間（Quiet Grandeur）」
- **質感と色彩**: 深いウォールナット木材、真鍮ゴールド（`#d8a85c` / `#c9954c`）、大理石の温もり、閲覧室のエメラルドグリーン（`#4da67b`）、夕暮れロタンダのトワイライトブルー（`#7da4d9`）を基調とする。
- **撮影・生成品質基準**:
  - アスペクト比 `16:9`（横長建築写真構図）
  - 出力解像度 `1920 × 1080`（横幅 1920px 基準リサンプル）
  - フォーマット: JPEG（Quality 85、`sips` 最適化、軽量かつ高精細）
  - **文字・透かし・人物の完全排除**: UIテキストと干渉しないよう、看板・書名テキスト・ロゴ・人物を一切含めない。

---

## 2. 空間アセット一覧（`public/assets/`）

すべてのシーン定義は `public/assets/manifest.json` に集約され、フロントエンド（`public/js/scene_controller.js`）から動的に読み込まれる。

| Scene ID | ファイルパス | 日本語空間名 | 対応画面状態 (`recommendedState`) | アクセント色 (`ambientColor`) | 空間の役割・演出意図 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `entrance` | `/assets/scene_entrance.jpg` | エントランスホール | `entry` | `#d8a85c` | 初回入館・毎日のおすすめ図書表示。朝の光条が差し込む開館の高揚感。 |
| `stacks` | `/assets/scene_stacks.jpg` | 大書架回廊 | `search` | `#c9954c` | キーフレーズ検索・1,000冊蔵書探索。奥行きのある一点透視で書架を歩く没入感。 |
| `reading` | `/assets/scene_reading_room.jpg` | 静謐な閲覧室 | `detail` | `#4da67b` | 図書詳細・あらすじ閲覧。バンカーズランプの落ち着いた光で読書に集中。 |
| `constellation` | `/assets/scene_archive_constellation.jpg` | 円形ドーム特別書庫 | `graph` | `#e0b36a` | 関連図書3冊の相関図フォーカス。暗めの藍色ロタンダ上でSVGノードと光線を高コントラストに表示。 |
| `evening` | `/assets/scene_evening_atrium.jpg` | 夜間アトリウム | `ambient` | `#7da4d9` | 夜間モード・UI非表示の「空間ビュー」。トワイライトブルーと暖色書架灯の鑑賞体験。 |

---

## 3. 画面状態連動クロスフェード仕様

フロントエンドの背景ステージは **固定フルスクリーン二重レイヤー（Layer A / Layer B）** で構成する。

1. **状態遷移トリガー**:
   - アプリ初期化・エントランス表示 → `entrance`
   - 検索バー入力・カテゴリ絞り込み・検索結果閲覧 → `stacks`
   - 蔵書詳細パネル（閲覧デスク）展開 → `reading`
   - 相関図拡大ボタン／相関図フォーカス時 → `constellation`
   - ヘッダーの夜間切替または「空間ビュー（UI非表示）」時 → `evening`（またはユーザーが手動選択した任意シーン）
2. **クロスフェードトランジション**:
   - 非表示レイヤーに次シーン画像をプリロード（`Image.decode()` 完了待機）してから `opacity: 0 -> 1` を `1.2s cubic-bezier(0.22, 1, 0.36, 1)` で遷移させる。
   - 同時にオーバーレイグラデーション（`overlayGradient`）と `--ambient-accent` CSS変数を `0.9s ease` で補間し、空間ごとの照明色温度をUI全体に調和させる。
3. **手動切替・空間ビューモード**:
   - ユーザーが手動でシーンを選択した場合は自動切替を一時ロックし、再度の状態操作または「自動連動」トグルで復帰可能にする。
   - 空間ビューモードではオーバーレイ濃度を下げ、建築映像そのものをフルスクリーン鑑賞できるようにする。

---

## 4. Ken Burns 空間モーション＆パララックス設計

静止画でありながら「リアルな図書館空間に佇む映像体験」を生むため、緩やかなカメラワーク（Ken Burns）と微細なパララックスを組み合わせる。

### 4.1 セーフブリード計算（端欠け防止）
- 全シーンで `fromScale >= 1.06`（片側 3% 以上の余白）を確保。
- Ken Burns のパン移動量は `|X| <= 1.2%`, `|Y| <= 0.9%` に制限。
- マウス追従パララックスの最大変位を `±0.8%` 以内に抑えることで、合計変位が最大でも `2.0% < 3.0%` となり、どの画面比率でも背景の端（黒帯）が露出しない。

### 4.2 各シーンのモーションパラメータ（`manifest.json` 準拠）
- `entrance`: `1.06 -> 1.13`, `X: -1.2% -> +1.2%`, `Y: +0.6% -> -0.8%`, `32s`（緩やかな前進＋上向きパン）
- `stacks`: `1.07 -> 1.14`, `X: +0.8% -> -1.0%`, `Y: +0.4% -> -0.6%`, `30s`（回廊奥へ吸い込まれるドリーイン）
- `reading`: `1.06 -> 1.12`, `X: -1.0% -> +0.9%`, `Y: -0.5% -> +0.7%`, `34s`（読書席を見渡す穏やかなパン）
- `constellation`: `1.07 -> 1.13`, `X: 0.0% -> 0.0%`, `Y: +0.9% -> -0.9%`, `36s`（円形ドーム天井へ視線を上げる垂直チルト）
- `evening`: `1.06 -> 1.12`, `X: +1.1% -> -1.1%`, `Y: -0.6% -> +0.6%`, `38s`（アトリウム全体を眺める極低速パン）

### 4.3 アクセシビリティ（`prefers-reduced-motion`）
- `@media (prefers-reduced-motion: reduce)` が有効な環境では、Ken Burns アニメーション・マウスパララックス・光の塵パーティクルを自動停止し、`transform: scale(1.02)` の静止表示へフォールバックする。

---

## 5. 可読性保護オーバーレイ＆アンビエント演出

- **すりガラス（Glassmorphism）× 暗幕グラデーション**:
  - 各シーン固有の `overlayGradient` を背景画像とUIレイヤーの間に配置し、明部の窓光やランプ光の上でも WCAG AA（コントラスト比 4.5:1 以上）の本文可読性を維持する。
- **光の塵（Dust Motes）**:
  - 控えめな `opacity: 0.18〜0.35` の微粒子を `canvas` または軽量CSSレイヤーで低速浮遊させ、`entrance` や `reading` の光条に立体感を与える。相関図表示時（`constellation`）はノードの視認性を優先し粒子密度を半減させる。

---

## 6. Imagen / Nano Banana 自動フォールバック再生成パイプライン

`scripts/generate_library_assets.sh` により、全5枚または特定シーンをコマンド一つで再生成できる。

### フォールバック優先順
1. **Primary**: `imagen-4.0-generate-001`（Gemini API `:predict`）
2. **Secondary**: `imagen-3.0-generate-002`（Gemini API `:predict`）
3. **Fallback**: **Nano Banana (`gemini-nano-banana-2.1`)**
   - Imagen 呼び出し時にトークン上限・クォータ超過（HTTP 429 / `RESOURCE_EXHAUSTED`）・権限/利用不可エラー（HTTP 403/404/503）を検知した場合、自動的に `gemini-api` CLI または Gemini REST API 経由の Nano Banana へフォールバックする。
4. **後処理**: macOS `sips` により横幅 1920px・品質 85 の JPEG へ変換し、JPEGマジックバイトおよび最小ファイルサイズ（> 10KB）を自動検証する。

### 実行例
```bash
export GEMINI_API_KEY="your-api-key"

# 全5シーンを Imagen 優先（上限時は Nano Banana 自動フォールバック）で生成
bash scripts/generate_library_assets.sh

# 特定シーンのみ再生成
bash scripts/generate_library_assets.sh --scene constellation

# Nano Banana を直接指定して生成
bash scripts/generate_library_assets.sh --prefer-nanobanana

# API呼び出しを行わず設定のみ検証
bash scripts/generate_library_assets.sh --dry-run
```
