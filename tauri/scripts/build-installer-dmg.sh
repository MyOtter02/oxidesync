#!/usr/bin/env bash
# Create a themed Oxidesync DMG with a single double-click installer app.
set -euo pipefail

if [[ $# -lt 4 ]]; then
  echo "Usage: build-installer-dmg.sh <Install Oxidesync.app> <background.png> <output.dmg> <volumeName>"
  exit 1
fi

INSTALLER_APP="$1"
BACKGROUND_PNG="$2"
OUTPUT_DMG="$3"
VOL_NAME="$4"

WIN_W="${WIN_W:-720}"
WIN_H="${WIN_H:-460}"
WIN_X="${WIN_X:-120}"
WIN_Y="${WIN_Y:-120}"
ICON_X="${ICON_X:-360}"
ICON_Y="${ICON_Y:-248}"
ICON_SIZE="${ICON_SIZE:-128}"

if [[ "$(uname)" != "Darwin" ]]; then
  echo "build-installer-dmg.sh requires macOS"
  exit 1
fi

if [[ ! -d "$INSTALLER_APP" ]]; then
  echo "Installer app missing: $INSTALLER_APP"
  exit 1
fi

if [[ ! -f "$BACKGROUND_PNG" ]]; then
  echo "Background missing: $BACKGROUND_PNG"
  exit 1
fi

WORKDIR="$(mktemp -d)"
STAGE="$WORKDIR/stage"
RW_DMG="$WORKDIR/rw.dmg"
MOUNT=""

cleanup() {
  if [[ -n "$MOUNT" ]]; then
    hdiutil detach "$MOUNT" -force 2>/dev/null || true
  fi
  rm -rf "$WORKDIR"
}
trap cleanup EXIT

# Detach stale volumes with same name.
for m in /Volumes/*; do
  [[ -d "$m" ]] || continue
  if [[ "$(basename "$m")" == "$VOL_NAME" ]] || [[ "$(basename "$m")" == "Oxidesync" ]]; then
    hdiutil detach "$m" -force 2>/dev/null || true
  fi
done

mkdir -p "$STAGE/.background"
ditto "$INSTALLER_APP" "$STAGE/$(basename "$INSTALLER_APP")"
cp "$BACKGROUND_PNG" "$STAGE/.background/background.png"

if command -v SetFile >/dev/null 2>&1; then
  SetFile -a V "$STAGE/.background" 2>/dev/null || true
fi

# Size estimate with headroom.
SIZE_MB="$(du -sm "$STAGE" | awk '{print int($1) + 40}')"
hdiutil create -quiet \
  -srcfolder "$STAGE" \
  -volname "$VOL_NAME" \
  -fs HFS+ \
  -fsargs "-c c=64,a=16,e=16" \
  -format UDRW \
  -size "${SIZE_MB}m" \
  "$RW_DMG"

ATTACH_OUT="$(hdiutil attach -readwrite -noverify -noautoopen -nobrowse "$RW_DMG")"
MOUNT="$(echo "$ATTACH_OUT" | grep -E '/Volumes/' | head -1 | awk '{print $3}')"
if [[ -z "$MOUNT" || ! -d "$MOUNT" ]]; then
  # Sometimes volume name has spaces — take last field from the line.
  MOUNT="$(echo "$ATTACH_OUT" | grep '/Volumes/' | head -1 | sed -E 's/.*(\/Volumes\/.*)$/\1/')"
fi
if [[ -z "$MOUNT" || ! -d "$MOUNT" ]]; then
  echo "Failed to mount RW DMG"
  echo "$ATTACH_OUT"
  exit 1
fi

INSTALLER_BASENAME="$(basename "$INSTALLER_APP")"
WIN_X2=$((WIN_X + WIN_W))
WIN_Y2=$((WIN_Y + WIN_H))

/usr/bin/osascript - \
  "$VOL_NAME" \
  "$MOUNT" \
  "$INSTALLER_BASENAME" \
  "$WIN_X" \
  "$WIN_Y" \
  "$WIN_X2" \
  "$WIN_Y2" \
  "$ICON_SIZE" \
  "$ICON_X" \
  "$ICON_Y" <<'APPLESCRIPT'
on run argv
  set volName to item 1 of argv
  set mountPath to item 2 of argv
  set installerName to item 3 of argv
  set winX to item 4 of argv as integer
  set winY to item 5 of argv as integer
  set winX2 to item 6 of argv as integer
  set winY2 to item 7 of argv as integer
  set iconSize to item 8 of argv as integer
  set iconX to item 9 of argv as integer
  set iconY to item 10 of argv as integer

  set bgAlias to POSIX file (mountPath & "/.background/background.png")

  tell application "Finder"
    activate
    delay 1.5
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

      set position of item installerName of container window to {iconX, iconY}
      try
        set extension hidden of item installerName of container window to true
      end try

      close
      open
      update without registering applications
      delay 2
      close
    end tell
  end tell
  delay 2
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

echo "✓ Installer DMG → $OUTPUT_DMG"
