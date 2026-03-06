#!/bin/bash
# Register a deep-link shim for dev mode.
# macOS routes cadence:// URLs to the .app bundle, not the raw dev binary.
# This script replaces the .app binary with a Swift shim that receives
# the Apple Event URL and forwards it to localhost:8429.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DEV_APP="$SCRIPT_DIR/../src-tauri/target/debug/bundle/macos/Cadence.app"
BINARY="$DEV_APP/Contents/MacOS/cadence"
BACKUP="$DEV_APP/Contents/MacOS/cadence.real"
SHIM="$SCRIPT_DIR/deeplink-shim"
LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Versions/A/Frameworks/LaunchServices.framework/Versions/A/Support/lsregister"

if [ ! -d "$DEV_APP" ]; then
  echo "[deeplink] No debug .app bundle yet — skipping shim install"
  exit 0
fi

# Compile shim if needed
if [ ! -f "$SHIM" ] || [ "$SCRIPT_DIR/deeplink-shim.swift" -nt "$SHIM" ]; then
  echo "[deeplink] Compiling deep link shim..."
  swiftc -o "$SHIM" "$SCRIPT_DIR/deeplink-shim.swift" -framework Cocoa 2>&1
fi

# Back up real binary if not already done
if [ -f "$BINARY" ] && [ ! -f "$BACKUP" ]; then
  cp "$BINARY" "$BACKUP"
elif [ -f "$BACKUP" ]; then
  # Build may have refreshed the binary — re-backup if it's not the shim
  if ! cmp -s "$BINARY" "$SHIM" 2>/dev/null; then
    cp "$BINARY" "$BACKUP"
  fi
fi

# Replace binary with shim
cp "$SHIM" "$BINARY"
chmod +x "$BINARY"

# Unregister stale DMG copies
$LSREGISTER -dump 2>/dev/null | grep "path.*[Cc]adence.*app" | grep "/Volumes/dmg" | \
  sed 's/.*path: *//' | sed 's/ (0x.*//' | sed 's/[[:space:]]*$//' | while read -r p; do
    $LSREGISTER -u "$p" 2>/dev/null
  done

# Register the debug .app bundle
$LSREGISTER -R "$DEV_APP" 2>/dev/null

echo "[deeplink] Shim installed — cadence:// URLs will forward to localhost:8429"
