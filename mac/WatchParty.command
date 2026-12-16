#!/bin/bash
# Dobbeltklik for at starte Watch Party lokalt.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# GUI-apps arver ofte ikke Homebrew PATH — sørg for at bin-mappen er med.
export PATH="/opt/homebrew/bin:/usr/local/bin:${PATH:-}"

ensure_cmd() {
  local cmd=$1
  local formula=${2:-$cmd}
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "  Installerer $formula..."
    if command -v brew >/dev/null 2>&1; then
      brew install "$formula"
    else
      echo "Fejl: $cmd mangler — installer med: brew install $formula"
      read -r -p "Tryk Enter..." _
      exit 1
    fi
  fi
}

ensure_ytdlp() {
  local bin="$ROOT/bin/yt-dlp"
  if [ ! -x "$bin" ]; then
    echo "  Henter yt-dlp med Cloudflare-support..."
    mkdir -p "$ROOT/bin"
    curl -fsSL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos" -o "$bin"
    chmod +x "$bin"
  fi
  export YT_DLP_PATH="$bin"
}

echo "▶ Starter Watch Party..."
ensure_cmd ngrok
ensure_ytdlp

# Backend
if ! lsof -i :8080 >/dev/null 2>&1; then
  (cd backend && YT_DLP_PATH="$ROOT/bin/yt-dlp" cargo run -q) &
  BACKEND_PID=$!
  echo "  Backend startet (PID $BACKEND_PID)"
else
  echo "  Backend kører allerede på :8080"
  echo "  Tip: genstart backend med YT_DLP_PATH=$ROOT/bin/yt-dlp"
fi

# Frontend
if ! lsof -i :3000 >/dev/null 2>&1; then
  (cd frontend && npm run dev --silent) &
  FRONTEND_PID=$!
  echo "  Frontend startet (PID $FRONTEND_PID)"
else
  echo "  Frontend kører allerede på :3000"
fi

# Vent på at servere er klar
for i in {1..30}; do
  curl -sf http://localhost:8080/health >/dev/null 2>&1 && \
  curl -sf http://localhost:3000 >/dev/null 2>&1 && break
  sleep 1
done

echo ""
echo "✓ Watch Party kører på http://localhost:3000"
echo "  Opret et rum — ngrok-tunnel og delingslink oprettes automatisk"
echo "  Indsæt ngrok-nøgle i appen"
echo ""

open "http://localhost:3000"

read -r -p "Tryk Enter for at stoppe servere..." _
kill ${BACKEND_PID:-} ${FRONTEND_PID:-} 2>/dev/null || true
