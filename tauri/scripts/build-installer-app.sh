#!/usr/bin/env bash
# Build "Install Oxidesync.app" — double-click copies Oxidesync into /Applications.
set -euo pipefail

if [[ $# -lt 3 ]]; then
  echo "Usage: build-installer-app.sh <Oxidesync.app> <icon.icns> <out/Install Oxidesync.app>"
  exit 1
fi

SRC_APP="$1"
ICON_ICNS="$2"
OUT_APP="$3"
APP_NAME="Oxidesync"
INSTALLER_NAME="Install Oxidesync"

if [[ ! -d "$SRC_APP" ]]; then
  echo "Source app missing: $SRC_APP"
  exit 1
fi

rm -rf "$OUT_APP"
mkdir -p "$OUT_APP/Contents/MacOS"
mkdir -p "$OUT_APP/Contents/Resources"

# Payload: the real app lives inside the installer.
ditto "$SRC_APP" "$OUT_APP/Contents/Resources/${APP_NAME}.app"

if [[ -f "$ICON_ICNS" ]]; then
  cp "$ICON_ICNS" "$OUT_APP/Contents/Resources/AppIcon.icns"
fi

cat > "$OUT_APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>install</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>app.oxidesync.installer</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>${INSTALLER_NAME}</string>
  <key>CFBundleDisplayName</key>
  <string>${INSTALLER_NAME}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>LSUIElement</key>
  <false/>
</dict>
</plist>
PLIST

cat > "$OUT_APP/Contents/MacOS/install" <<'SCRIPT'
#!/bin/bash
set -euo pipefail

SELF_DIR="$(cd "$(dirname "$0")" && pwd)"
RESOURCES="$SELF_DIR/../Resources"
APP_NAME="Oxidesync"
SRC="$RESOURCES/${APP_NAME}.app"
DEST="/Applications/${APP_NAME}.app"

osascript <<'OSA' >/dev/null 2>&1 &
display notification "Installing Oxidesync into Applications…" with title "Oxidesync"
OSA

if [[ ! -d "$SRC" ]]; then
  osascript -e 'display alert "Oxidesync Installer" message "Could not find Oxidesync.app inside the installer." as critical'
  exit 1
fi

# Quit running instance so we can replace it.
osascript -e 'tell application "System Events" to if exists process "Oxidesync" then tell application "Oxidesync" to quit' >/dev/null 2>&1 || true
sleep 0.4

rm -rf "$DEST"
ditto "$SRC" "$DEST"
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true
chmod -R u+w "$DEST" 2>/dev/null || true

open "$DEST"

# Eject the DMG volume this installer lives on (best-effort).
VOL="$(df "$SELF_DIR" 2>/dev/null | tail -1 | awk '{print $NF}')"
if [[ "$VOL" == /Volumes/* ]]; then
  sleep 0.8
  hdiutil detach "$VOL" -quiet 2>/dev/null || true
fi

osascript <<'OSA' >/dev/null 2>&1 &
display notification "Oxidesync is ready in Applications." with title "Oxidesync"
OSA

exit 0
SCRIPT

chmod +x "$OUT_APP/Contents/MacOS/install"

# Clear quarantine on the installer itself so double-click works more reliably.
xattr -dr com.apple.quarantine "$OUT_APP" 2>/dev/null || true

echo "✓ Installer app → $OUT_APP"
