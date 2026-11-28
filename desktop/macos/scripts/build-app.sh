#!/usr/bin/env bash
# Compila la app de barra de menú como .app universal (Apple Silicon + Intel) y la empaqueta.
#   ./scripts/build-app.sh            -> dist/BienAbasto.app, dist/BienAbasto-macOS.zip, dist/BienAbasto-macOS.dmg
# Variables opcionales:
#   VERSION=1.2.3                     versión que muestra la app
#   CODESIGN_IDENTITY="Developer ID Application: …"   firma real (por defecto: firma ad-hoc)
set -euo pipefail

cd "$(dirname "$0")/.."
VERSION="${VERSION:-0.0.0-dev}"
APP_NAME="BienAbasto"
BUNDLE_ID="${BUNDLE_ID:-io.github.bienabasto.menubar}"
DIST="dist"
APP="$DIST/$APP_NAME.app"

echo "→ Compilando (universal, release)…"
swift build -c release --arch arm64 --arch x86_64
BIN="$(swift build -c release --arch arm64 --arch x86_64 --show-bin-path)/BienAbastoBar"

echo "→ Armando $APP"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/BienAbastoBar"

cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleExecutable</key><string>BienAbastoBar</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleDevelopmentRegion</key><string>es</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <!-- Sólo vive en la barra de menú: sin ícono en el Dock -->
  <key>LSUIElement</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
  <key>NSHumanReadableCopyright</key><string>MIT License</string>
  <!-- Permite servidores http en la red local (192.168.x.x, *.local); internet debe ser https -->
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST

echo "→ Ícono"
TMP="$(mktemp -d)"
swift scripts/make-icon.swift "$TMP/icon.png" >/dev/null
ICONSET="$TMP/AppIcon.iconset"
mkdir -p "$ICONSET"
for sz in 16 32 128 256 512; do
  sips -z $sz $sz "$TMP/icon.png" --out "$ICONSET/icon_${sz}x${sz}.png" >/dev/null
  sips -z $((sz * 2)) $((sz * 2)) "$TMP/icon.png" --out "$ICONSET/icon_${sz}x${sz}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"
rm -rf "$TMP"

echo "→ Firmando"
if [[ -n "${CODESIGN_IDENTITY:-}" ]]; then
  codesign --force --options runtime --timestamp --sign "$CODESIGN_IDENTITY" "$APP"
else
  codesign --force --sign - "$APP"   # ad-hoc: funciona localmente; Gatekeeper pedirá confirmación
fi
codesign --verify --verbose "$APP"

echo "→ Empaquetando"
rm -f "$DIST/$APP_NAME-macOS.zip" "$DIST/$APP_NAME-macOS.dmg"
ditto -c -k --keepParent "$APP" "$DIST/$APP_NAME-macOS.zip"
STAGE="$(mktemp -d)"
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
hdiutil create -quiet -volname "$APP_NAME" -srcfolder "$STAGE" -ov -format UDZO "$DIST/$APP_NAME-macOS.dmg"
rm -rf "$STAGE"

lipo -info "$APP/Contents/MacOS/BienAbastoBar"
echo "✓ Listo: $DIST/"
ls -lh "$DIST"
