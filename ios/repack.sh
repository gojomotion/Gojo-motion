#!/bin/sh
# Puts a freshly built web app into an existing IPA, for when no Mac is available. Only valid while ios/App.swift is
# unchanged since that IPA was built. Usage: sh ios/repack.sh old.ipa   (after `node build.mjs`)
set -eu
work=$(mktemp -d)
unzip -q "$1" -d "$work"
app="$work/Payload/GojoMotion.app"
test -x "$app/GojoMotion" || test -s "$app/GojoMotion"
chmod +x "$app/GojoMotion"
rm -rf "$app/ai" "$app/GojoMotion.html"
cp dist/GojoMotion.html dist/version.txt "$app/"
cp -R dist/ai "$app/"
sed -e "/CFBundleShortVersionString/s/VERSION/B1.2/" -e "s/VERSION/$(node -p 'require("./package.json").version')/" ios/Info.plist > "$app/Info.plist"
rm -f dist/GojoMotion.ipa
out="$PWD/dist/GojoMotion.ipa"
(cd "$work" && zip -qr "$out" Payload)
