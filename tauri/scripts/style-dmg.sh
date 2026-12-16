#!/usr/bin/env bash
# Styles a Tauri DMG with branded background + classic drag-to-Applications layout.
set -euo pipefail

if [[ $# -lt 4 ]]; then
  echo "Usage: style-dmg.sh <input.dmg> <output.dmg> <background.png> <AppName>"
  exit 1
fi

INPUT_DMG="$1"
OUTPUT_DMG="$2"
BACKGROUND_PNG="$3"
APP_NAME="$4"

WIN_X="${WIN_X:-100}"
WIN_Y="${WIN_Y:-80}"
WIN_W="${WIN_W:-1280}"
WIN_H="${WIN_H:-800}"
APP_X="${APP_X:-336}"
APP_Y="${APP_Y:-416}"
APPS_X="${APPS_X:-944}"
APPS_Y="${APPS_Y:-416}"
ICON_SIZE="${ICON_SIZE:-128}"

if [[ "$(uname)" != "Darwin" ]]; then
  echo "style-dmg.sh requires macOS"
  exit 1
fi

if [[ ! -f "$INPUT_DMG" ]]; then
  echo "Input DMG not found: $INPUT_DMG"
  exit 1
fi

if [[ ! -f "$BACKGROUND_PNG" ]]; then
  echo "Background PNG not found: $BACKGROUND_PNG"
  exit 1
fi

WORKDIR="$(mktemp -d)"
RW_DMG="$WORKDIR/rw.dmg"
MOUNT=""

cleanup() {
  if [[ -n "$MOUNT" ]]; then
    hdiutil detach "$MOUNT" -force 2>/dev/null || true
  fi
  rm -rf "$WORKDIR"
}
trap cleanup EXIT

echo "▶ Styling DMG (branded drag-to-Applications)..."

for m in /Volumes/*; do
  [[ -d "$m" ]] || continue
  if [[ "$(basename "$m")" == "Oxidesync" ]] || [[ "$(basename "$m")" == "$(basename "$INPUT_DMG" .dmg)" ]]; then
    hdiutil detach "$m" -force 2>/dev/null || true
  fi
done

hdiutil convert "$INPUT_DMG" -format UDRW -quiet -o "$RW_DMG"

ATTACH_OUT="$(hdiutil attach -readwrite -noverify -noautoopen -nobrowse "$RW_DMG")"
MOUNT="$(echo "$ATTACH_OUT" | grep '/Volumes/' | head -1 | sed -E 's/.*(\/Volumes\/.*)$/\1/')"

if [[ -z "$MOUNT" || ! -d "$MOUNT" ]]; then
  echo "Failed to mount DMG for styling"
  echo "$ATTACH_OUT"
  exit 1
fi

VOL_NAME="$(basename "$MOUNT")"

mkdir -p "$MOUNT/.background"
cp "$BACKGROUND_PNG" "$MOUNT/.background/background.png"

if [[ ! -e "$MOUNT/Applications" ]]; then
  ln -s /Applications "$MOUNT/Applications"
fi

# Remove any leftover double-click installer from previous packaging.
rm -rf "$MOUNT/Install Oxidesync.app" 2>/dev/null || true

if command -v SetFile >/dev/null 2>&1; then
  SetFile -a V "$MOUNT/.background" 2>/dev/null || true
fi

rm -f "$MOUNT/.DS_Store"

WIN_X2=$((WIN_X + WIN_W))
WIN_Y2=$((WIN_Y + WIN_H))

/usr/bin/osascript - \
  "$APP_NAME" \
  "$VOL_NAME" \
  "$MOUNT" \
  "$WIN_X" \
  "$WIN_Y" \
  "$WIN_X2" \
  "$WIN_Y2" \
  "$ICON_SIZE" \
  "$APP_X" \
  "$APP_Y" \
  "$APPS_X" \
  "$APPS_Y" <<'APPLESCRIPT'
on run argv
  set appName to item 1 of argv
  set volName to item 2 of argv
  set mountPath to item 3 of argv
  set winX to item 4 of argv as integer
  set winY to item 5 of argv as integer
  set winX2 to item 6 of argv as integer
  set winY2 to item 7 of argv as integer
  set iconSize to item 8 of argv as integer
  set appX to item 9 of argv as integer
  set appY to item 10 of argv as integer
  set appsX to item 11 of argv as integer
  set appsY to item 12 of argv as integer

  set bgAlias to POSIX file (mountPath & "/.background/background.png")

  tell application "Finder"
    activate
    delay 2
    tell disk volName
      open
      tell container window
        set current view to icon view
        set toolbar visible to false
        set statusbar visible to false
        set bounds to {winX, winY, winX2, winY2}
      end tell

      set viewOptions to icon view options of container window
      tell viewOptions
        set icon size to iconSize
        set text size to 13
        set arrangement to not arranged
        set background picture to bgAlias
      end tell

      set position of item (appName & ".app") of container window to {appX, appY}
      set position of item "Applications" of container window to {appsX, appsY}
      try
        set extension hidden of item (appName & ".app") of container window to true
      end try

      close
      open
      update without registering applications
      delay 2
      close
    end tell
  end tell

  delay 3
end run
APPLESCRIPT

chmod -Rf go-w "$MOUNT" 2>/dev/null || true
sync
sleep 1

hdiutil detach "$MOUNT" -quiet
MOUNT=""

mkdir -p "$(dirname "$OUTPUT_DMG")"
rm -f "$OUTPUT_DMG"
hdiutil convert "$RW_DMG" -format UDZO -imagekey zlib-level=9 -quiet -o "$OUTPUT_DMG"

echo "✓ Styled DMG → $OUTPUT_DMG"
