#!/bin/bash
# Starter Watch Party — ngrok-tunnel oprettes automatisk per rum ved oprettelse.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

for cmd in ngrok yt-dlp; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Installerer $cmd..."
    if command -v brew >/dev/null 2>&1; then
      brew install "$cmd"
    else
      echo "Fejl: Installer $cmd manuelt"
      read -r -p "Tryk Enter..." _
      exit 1
    fi
  fi
done

echo "▶ Starter Watch Party..."
echo "  Indsæt din ngrok-nøgle i appen når du opretter et rum"
echo ""

exec "$ROOT/mac/WatchParty.command"
