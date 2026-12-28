#!/bin/sh
# Builds dist/GojoMotion.ipa (unsigned) on macOS with Xcode's tools. Run after `node build.mjs`.
set -eu
app=dist/ipa/Payload/GojoMotion.app
rm -rf dist/ipa dist/GojoMotion.ipa
mkdir -p "$app"
xcrun -sdk iphoneos swiftc -parse-as-library -O -target arm64-apple-ios16.4 ios/App.swift ios/Updater.swift -o "$app/GojoMotion"
# people see B1; the build number stays numeric
sed -e "/CFBundleShortVersionString/s/VERSION/B2.10/" -e "s/VERSION/$(node -p 'require("./package.json").version')/" ios/Info.plist > "$app/Info.plist"
cp dist/GojoMotion.html dist/version.txt "$app/"
cp -R dist/ai "$app/"
sips -z 180 180 src/assets/icon-512.png --out "$app/AppIcon@3x.png"
sips -z 120 120 src/assets/icon-512.png --out "$app/AppIcon@2x.png"
(cd dist/ipa && zip -qr ../GojoMotion.ipa Payload)
