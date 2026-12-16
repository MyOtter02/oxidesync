#!/bin/bash
# Native macOS filvælger — sætter video direkte via lokal sti (ingen upload).
set -euo pipefail

ROOM_ID="${1:-}"
CODE="${2:-}"

if [ -z "$ROOM_ID" ] || [ -z "$CODE" ]; then
  echo "Brug: Vælg-video.command <room-id> <kode>"
  echo "Eller brug 'Lokal filsti' i browseren."
  read -r -p "Tryk Enter..." _
  exit 1
fi

FILE=$(osascript <<'APPLESCRIPT'
POSIX path of (choose file with prompt "Vælg video til watch party" of type {"public.movie", "public.video", "public.mpeg-4", "com.apple.quicktime-movie", "public.avi", "public.mpeg"})
APPLESCRIPT
)

FILE="${FILE//$'\r'/}"
FILE="${FILE//$'\n'/}"

echo "Valgt: $FILE"

RESPONSE=$(curl -sf -X PUT "http://localhost:8080/api/rooms/${ROOM_ID}/video/path" \
  -H "Content-Type: application/json" \
  -d "{\"code\":\"${CODE}\",\"path\":\"${FILE}\"}")

echo "✓ Video sat: $RESPONSE"
read -r -p "Tryk Enter..." _
