#!/bin/sh
# Builds dist/GojoMotion-Mac.zip (universal, signed ad hoc) on macOS. Run after `node build.mjs`.
set -eu
app="dist/mac/Gojo Motion.app"
rm -rf dist/mac dist/GojoMotion-Mac.zip
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
for arch in arm64 x86_64; do xcrun -sdk macosx swiftc -O -target "$arch-apple-macos13.3" mac/App.swift -o "dist/mac/$arch"; done
lipo -create dist/mac/arm64 dist/mac/x86_64 -output "$app/Contents/MacOS/GojoMotion"
cp dist/GojoMotion.html "$app/Contents/Resources/"
cp -R dist/ai "$app/Contents/Resources/"
mkdir dist/mac/icon.iconset
for s in 16 32 128 256 512; do
  sips -z $s $s mac/icon-1024.png --out "dist/mac/icon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) mac/icon-1024.png --out "dist/mac/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns dist/mac/icon.iconset -o "$app/Contents/Resources/icon.icns"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Gojo Motion</string>
  <key>CFBundleIdentifier</key><string>com.void482.gojomotion</string>
  <key>CFBundleExecutable</key><string>GojoMotion</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>B2.11</string>
  <key>CFBundleVersion</key><string>$(node -p 'require("./package.json").version')</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>LSMinimumSystemVersion</key><string>13.3</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
codesign --force --deep -s - "$app"
ditto -c -k --keepParent "$app" dist/GojoMotion-Mac.zip
