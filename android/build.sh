#!/bin/sh
# Builds dist/GojoMotion-unsigned.apk with the Android SDK's own tools (no Gradle). Run after `node build.mjs`.
# Signing happens outside this repo, with a key that is never committed. (Release: B1, popups, languages, no FPS method, upscale sharpen.)
set -eu
tools="$ANDROID_HOME/build-tools/$(ls "$ANDROID_HOME/build-tools" | sort -V | tail -1)"
jar="$ANDROID_HOME/platforms/$(ls "$ANDROID_HOME/platforms" | grep -E '^android-[0-9]+$' | sort -V | tail -1)/android.jar"
out=dist/android
rm -rf $out dist/GojoMotion-unsigned.apk
mkdir -p $out/classes $out/assets $out/dex
cp dist/GojoMotion.html dist/version.txt $out/assets/
cp -R dist/ai $out/assets/
"$tools/aapt2" compile --dir android/res -o $out/res.zip
"$tools/aapt2" link -o $out/base.apk -I "$jar" --manifest android/AndroidManifest.xml -A $out/assets $out/res.zip
javac -nowarn -source 8 -target 8 -classpath "$jar" -d $out/classes android/java/com/gojomotion/app/*.java
"$tools/d8" --min-api 29 --lib "$jar" --output $out/dex $(find $out/classes -name '*.class')
(cd $out/dex && zip -q ../base.apk classes.dex)
"$tools/zipalign" -f -p 4 $out/base.apk dist/GojoMotion-unsigned.apk
# B1.1 Mac
# B2 (with speed) Mac
