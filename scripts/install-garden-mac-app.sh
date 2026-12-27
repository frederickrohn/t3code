#!/usr/bin/env bash
# Local workaround for pinning Garden to the macOS Dock without packaging/deploying a standalone .dmg.
# For a self-contained packaged release app, use `pnpm dist:desktop:dmg:arm64` (requires Rust/Cargo).
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="/Applications/Garden.app"
ICON_PNG="$REPO_DIR/assets/prod/garden-tomato-icon-1024.png"
NODE_BIN_DIR="$(dirname "$(command -v node)")"
PNPM_BIN_DIR="$(dirname "$(command -v pnpm)")"
LAUNCH_PATH="${PNPM_BIN_DIR}:${NODE_BIN_DIR}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

if [[ ! -f "$ICON_PNG" ]]; then
  echo "Missing icon at $ICON_PNG" >&2
  exit 1
fi

ICONSET_DIR="$(mktemp -d /tmp/Garden.iconset.XXXXXX)"
TMP_C="$(mktemp /tmp/garden_launcher.XXXXXX.c)"
TMP_ENT="$(mktemp /tmp/garden_entitlements.XXXXXX.plist)"
trap 'rm -rf "$ICONSET_DIR" "$TMP_C" "$TMP_ENT"' EXIT

rm -rf "$APP_DIR"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources"

for s in 16 32 128 256 512; do
  sips -z "$s" "$s" "$ICON_PNG" --out "$ICONSET_DIR/icon_${s}x${s}.png" >/dev/null
  s2=$((s * 2))
  sips -z "$s2" "$s2" "$ICON_PNG" --out "$ICONSET_DIR/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET_DIR" -o "$APP_DIR/Contents/Resources/AppIcon.icns"

cat > "$APP_DIR/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>Garden</string>
  <key>CFBundleDisplayName</key>
  <string>Garden</string>
  <key>CFBundleIdentifier</key>
  <string>com.frederickrohn.garden</string>
  <key>CFBundleVersion</key>
  <string>1.0.0</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleExecutable</key>
  <string>Garden</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>LSUIElement</key>
  <false/>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSMicrophoneUsageDescription</key>
  <string>Garden needs access to the microphone for voice input.</string>
  <key>NSAudioCaptureUsageDescription</key>
  <string>Garden needs access to audio capture for voice input.</string>
</dict>
</plist>
PLIST

cat > "$TMP_C" <<C
#include <fcntl.h>
#include <stdlib.h>
#include <unistd.h>

int main(void) {
  setenv("PATH", "${LAUNCH_PATH}", 1);
  if (chdir("${REPO_DIR}") != 0) {
    return 1;
  }
  int logfd = open("/tmp/garden.log", O_WRONLY | O_CREAT | O_TRUNC, 0644);
  if (logfd >= 0) {
    dup2(logfd, STDOUT_FILENO);
    dup2(logfd, STDERR_FILENO);
    close(logfd);
  }
  char *argv[] = {"pnpm", "start:desktop", NULL};
  execvp("pnpm", argv);
  return 127;
}
C

cat > "$TMP_ENT" <<'ENT'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.device.audio-input</key>
  <true/>
  <key>com.apple.security.device.microphone</key>
  <true/>
</dict>
</plist>
ENT

clang -O2 -o "$APP_DIR/Contents/MacOS/Garden" "$TMP_C"
codesign --force --deep --entitlements "$TMP_ENT" --sign - "$APP_DIR"

if ! defaults read com.apple.dock persistent-apps | grep -q "Garden.app"; then
  defaults write com.apple.dock persistent-apps -array-add \
    "<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>file:///Applications/Garden.app/</string><key>_CFURLStringType</key><integer>15</integer></dict></dict></dict>"
fi
killall Dock

echo "Installed $APP_DIR and pinned it to the Dock. Run 'pnpm build:desktop' before launching."
