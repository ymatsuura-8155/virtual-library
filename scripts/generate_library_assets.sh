#!/usr/bin/env bash
# ==============================================================================
# AURELIA VIRTUAL LIBRARY — Realistic Architectural Scene Generator
# ==============================================================================
# Generates 5 photorealistic 16:9 library spatial scenes into public/assets/.
#
# Model Priority & Automatic Fallback Policy:
#   1. Imagen 4 (`imagen-4.0-generate-001`) via Gemini API `:predict`
#   2. Imagen 3 (`imagen-3.0-generate-002`) via Gemini API `:predict`
#   3. Nano Banana (`gemini-nano-banana-2.1`) via `gemini-api` CLI or REST API
#      (automatically triggered on quota/token-limit/429/403/404/unavailable)
#   4. Secondary Gemini image model (`gemini-3.1-flash-lite-image`) if needed
#
# Usage:
#   export GEMINI_API_KEY="your-api-key"
#   bash scripts/generate_library_assets.sh
#
# Options:
#   --scene <id>          Regenerate only one scene (entrance|stacks|reading|constellation|evening)
#   --prefer-nanobanana   Skip Imagen and use Nano Banana directly
#   --dry-run             Validate configuration and print planned actions without calling APIs
#   --help                Show usage information
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$PROJECT_ROOT/public/assets"
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/virtual-library-assets.XXXXXX")"
trap 'rm -rf "$TMP_DIR"' EXIT

API_BASE="${GEMINI_API_BASE:-https://generativelanguage.googleapis.com/v1beta}"
IMAGEN_MODELS=("imagen-4.0-generate-001" "imagen-3.0-generate-002")
NANOBANANA_MODEL="${NANOBANANA_MODEL:-gemini-nano-banana-2.1}"
NANOBANANA_REST_FALLBACK="gemini-3.1-flash-lite-image"

TARGET_WIDTH=1920
JPEG_QUALITY=85

ONLY_SCENE=""
PREFER_NANOBANANA=false
DRY_RUN=false

usage() {
  sed -n '2,25p' "$0"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --scene)
      ONLY_SCENE="${2:-}"
      shift 2
      ;;
    --prefer-nanobanana)
      PREFER_NANOBANANA=true
      shift
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "[ERROR] Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

mkdir -p "$OUT_DIR"

if [[ "$DRY_RUN" == false ]] && [[ -z "${GEMINI_API_KEY:-}" ]] && ! command -v gemini-api >/dev/null 2>&1; then
  echo "[ERROR] Neither GEMINI_API_KEY nor 'gemini-api' CLI is configured." >&2
  echo "        Set GEMINI_API_KEY=\"...\" or install gemini-api CLI and re-run." >&2
  exit 1
fi

log() {
  printf '[%s] %s\n' "$(date '+%H:%M:%S')" "$*"
}

is_quota_or_unavailable_error() {
  local err_text="$1"
  echo "$err_text" | grep -qiE \
    '429|RESOURCE_EXHAUSTED|quota|token|rate.?limit|exceeded|billing|permission|403|404|NOT_FOUND|not supported|unavailable|overloaded|503'
}

optimize_to_jpeg() {
  local src_file="$1"
  local dst_file="$2"

  if command -v sips >/dev/null 2>&1; then
    sips -s format jpeg -s formatOptions "$JPEG_QUALITY" \
      --resampleWidth "$TARGET_WIDTH" "$src_file" --out "$dst_file" >/dev/null
  else
    cp "$src_file" "$dst_file"
  fi

  # Verify valid JPEG header (FF D8 FF) and size > 10KB
  python3 - "$dst_file" <<'PY'
import os, sys
path = sys.argv[1]
if not os.path.exists(path):
    sys.exit("Output file missing")
size = os.path.getsize(path)
with open(path, "rb") as f:
    header = f.read(3)
if header != b"\xff\xd8\xff":
    sys.exit(f"Invalid JPEG header for {path}: {header!r}")
if size < 10240:
    sys.exit(f"Generated JPEG too small ({size} bytes): {path}")
PY
}

generate_with_imagen_rest() {
  local model="$1"
  local prompt="$2"
  local raw_out="$3"
  local resp_file="$TMP_DIR/imagen_resp.json"
  local payload_file="$TMP_DIR/imagen_req.json"

  if [[ -z "${GEMINI_API_KEY:-}" ]]; then
    return 1
  fi

  python3 - "$prompt" "$payload_file" <<'PY'
import json, sys
prompt, out_path = sys.argv[1], sys.argv[2]
payload = {
    "instances": [{"prompt": prompt}],
    "parameters": {
        "sampleCount": 1,
        "aspectRatio": "16:9",
        "outputMimeType": "image/jpeg",
        "personGeneration": "dont_allow"
    }
}
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(payload, f)
PY

  local http_code
  http_code="$(curl -sS -w '%{http_code}' -o "$resp_file" \
    -X POST "${API_BASE}/models/${model}:predict?key=${GEMINI_API_KEY}" \
    -H "Content-Type: application/json" \
    --data-binary "@${payload_file}" 2>&1 || true)"

  if [[ "$http_code" != "200" ]]; then
    local err_body
    err_body="$(head -c 600 "$resp_file" 2>/dev/null || true)"
    if is_quota_or_unavailable_error "$http_code $err_body"; then
      log "  -> Imagen ($model) quota/token limit or unavailable (HTTP $http_code). Triggering fallback..."
    else
      log "  -> Imagen ($model) failed (HTTP $http_code): ${err_body:0:180}"
    fi
    return 1
  fi

  python3 - "$resp_file" "$raw_out" <<'PY'
import base64, json, sys
resp_path, out_path = sys.argv[1], sys.argv[2]
with open(resp_path, "r", encoding="utf-8") as f:
    data = json.load(f)
preds = data.get("predictions") or []
if not preds:
    sys.exit(1)
b64 = preds[0].get("bytesBase64Encoded") or preds[0].get("image", {}).get("bytesBase64Encoded")
if not b64:
    sys.exit(1)
with open(out_path, "wb") as f:
    f.write(base64.b64decode(b64))
PY
}

generate_with_nanobanana_cli() {
  local model="$1"
  local prompt="$2"
  local raw_out="$3"

  if ! command -v gemini-api >/dev/null 2>&1; then
    return 1
  fi

  local cli_err="$TMP_DIR/nanobanana_cli.err"
  if gemini-api image "$prompt" \
    -m "$model" \
    --aspect-ratio "16:9" \
    --image-size "2K" \
    --body '{"response_format": {"mime_type": "image/jpeg"}}' \
    --out "$raw_out" >/dev/null 2>"$cli_err"; then
    [[ -s "$raw_out" ]] && return 0
  fi

  log "  -> gemini-api CLI ($model) error: $(head -c 200 "$cli_err" 2>/dev/null || true)"
  return 1
}

generate_with_nanobanana_rest() {
  local model="$1"
  local prompt="$2"
  local raw_out="$3"
  local resp_file="$TMP_DIR/nb_resp.json"
  local payload_file="$TMP_DIR/nb_req.json"

  if [[ -z "${GEMINI_API_KEY:-}" ]]; then
    return 1
  fi

  python3 - "$prompt" "$payload_file" <<'PY'
import json, sys
prompt, out_path = sys.argv[1], sys.argv[2]
payload = {
    "contents": [{"parts": [{"text": prompt}]}],
    "generationConfig": {
        "responseModalities": ["IMAGE"],
        "imageConfig": {
            "aspectRatio": "16:9"
        }
    }
}
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(payload, f)
PY

  local http_code
  http_code="$(curl -sS -w '%{http_code}' -o "$resp_file" \
    -X POST "${API_BASE}/models/${model}:generateContent?key=${GEMINI_API_KEY}" \
    -H "Content-Type: application/json" \
    --data-binary "@${payload_file}" 2>&1 || true)"

  if [[ "$http_code" != "200" ]]; then
    log "  -> Nano Banana REST ($model) failed (HTTP $http_code)"
    return 1
  fi

  python3 - "$resp_file" "$raw_out" <<'PY'
import base64, json, sys
resp_path, out_path = sys.argv[1], sys.argv[2]
with open(resp_path, "r", encoding="utf-8") as f:
    data = json.load(f)
for cand in data.get("candidates", []):
    for part in cand.get("content", {}).get("parts", []):
        inline = part.get("inlineData") or part.get("inline_data")
        if inline and inline.get("data"):
            with open(out_path, "wb") as out:
                out.write(base64.b64decode(inline["data"]))
            sys.exit(0)
sys.exit(1)
PY
}

generate_scene() {
  local id="$1"
  local filename="$2"
  local prompt="$3"

  if [[ -n "$ONLY_SCENE" ]] && [[ "$ONLY_SCENE" != "$id" ]]; then
    return 0
  fi

  local dst_path="$OUT_DIR/$filename"
  local raw_path="$TMP_DIR/${id}_raw.jpg"
  local used_model=""

  log "Scene [$id] -> $filename"
  if [[ "$DRY_RUN" == true ]]; then
    log "  [DRY-RUN] Priority: ${IMAGEN_MODELS[*]} -> fallback: $NANOBANANA_MODEL ($NANOBANANA_REST_FALLBACK)"
    log "  [DRY-RUN] Output: $dst_path (${TARGET_WIDTH}px JPEG Q${JPEG_QUALITY})"
    return 0
  fi

  # Step 1: Try Imagen models first unless --prefer-nanobanana was requested
  if [[ "$PREFER_NANOBANANA" == false ]]; then
    for imagen_model in "${IMAGEN_MODELS[@]}"; do
      log "  Trying Imagen ($imagen_model)..."
      if generate_with_imagen_rest "$imagen_model" "$prompt" "$raw_path"; then
        used_model="$imagen_model"
        break
      fi
    done
  fi

  # Step 2: Automatic fallback to Nano Banana (`gemini-nano-banana-2.1`)
  if [[ -z "$used_model" ]]; then
    log "  Falling back to Nano Banana ($NANOBANANA_MODEL)..."
    if generate_with_nanobanana_cli "$NANOBANANA_MODEL" "$prompt" "$raw_path"; then
      used_model="$NANOBANANA_MODEL (cli)"
    elif generate_with_nanobanana_rest "$NANOBANANA_MODEL" "$prompt" "$raw_path"; then
      used_model="$NANOBANANA_MODEL (rest)"
    elif generate_with_nanobanana_rest "$NANOBANANA_REST_FALLBACK" "$prompt" "$raw_path"; then
      used_model="$NANOBANANA_REST_FALLBACK (rest)"
    fi
  fi

  if [[ -z "$used_model" ]]; then
    echo "[ERROR] Failed to generate scene '$id' with both Imagen and Nano Banana." >&2
    return 1
  fi

  optimize_to_jpeg "$raw_path" "$dst_path"
  local size_kb
  size_kb=$(( $(wc -c < "$dst_path") / 1024 ))
  log "  [OK] Generated via $used_model -> $dst_path (${size_kb} KB)"
}

# ------------------------------------------------------------------------------
# 5 Virtual Library Photorealistic Architectural Scenes (16:9, strictly no text)
# ------------------------------------------------------------------------------
generate_scene \
  "entrance" \
  "scene_entrance.jpg" \
  "Ultra-photorealistic architectural interior photograph of a grand classical and modern library entrance hall bathed in golden morning sunlight streaming through towering arched windows, soaring sunlit atrium ceiling, warm walnut wood bookshelves, polished cream marble floor, sweeping arched grand staircase, subtle sunbeams and dust motes in the air, wide-angle 16:9 composition, serene inviting atmosphere, Architectural Digest photography, ultra-detailed, photorealistic, strictly no text, no letters, no signage, no logos, no watermarks, no people."

generate_scene \
  "stacks" \
  "scene_stacks.jpg" \
  "Ultra-photorealistic architectural interior photograph of an endless corridor of floor-to-ceiling rich dark walnut wooden bookshelves in a grand historic library, polished brass rolling ladders attached to rails, soft warm indirect alcove lighting illuminating rows of classic leather and linen-bound books, deep one-point architectural perspective with symmetrical wooden arches, quiet scholarly atmosphere, wide-angle 16:9 composition, high-end architectural photography, photorealistic, strictly no text, no readable book titles, no signage, no watermarks, no people."

generate_scene \
  "reading" \
  "scene_reading_room.jpg" \
  "Ultra-photorealistic architectural interior photograph of a tranquil classic library reading room study table, glowing emerald-green glass banker's lamp on a heavy polished mahogany desk, vintage dark brown leather reading armchairs, tall arched window overlooking lush green trees with dappled sunlight filtering inside, warm bookshelves softly out of focus in the background, serene scholarly study sanctuary, wide-angle 16:9 composition, natural lighting, photorealistic, strictly no text, no letters, no signage, no watermarks, no people."

generate_scene \
  "constellation" \
  "scene_archive_constellation.jpg" \
  "Ultra-photorealistic architectural interior photograph of a majestic circular domed special collections library rotunda at deep dusk, ornate iron and glass oculus dome revealing a deep indigo twilight night sky with faint stars above, concentric tiers of warm amber-lit wooden bookshelves encircling the quiet dark chamber, moody atmospheric low-key lighting ideal as a serene background, wide-angle 16:9 symmetrical composition, Architectural Digest night photography, photorealistic, strictly no text, no letters, no signage, no watermarks, no people."

generate_scene \
  "evening" \
  "scene_evening_atrium.jpg" \
  "Ultra-photorealistic architectural interior photograph of a contemporary-classical grand library atrium at twilight and night, expansive geometric glass skylight roof glowing deep twilight blue contrasting with warm golden amber bookshelf strip lighting across multi-level timber galleries, cozy reading lounges below, calm reflective atmosphere, wide-angle 16:9 composition, high-end architectural night photography, photorealistic, strictly no text, no letters, no signage, no watermarks, no people."

log "All requested library scenes processed successfully in $OUT_DIR."
