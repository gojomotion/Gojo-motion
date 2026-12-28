#!/bin/sh
# Builds dist/GojoMotion-Setup.exe. Needs makensis (NSIS 3) on PATH or unpacked in desktop/nsis.
cd "$(dirname "$0")"
if command -v makensis >/dev/null; then makensis -V2 "$@" installer.nsi
else NSISDIR="$PWD/nsis" ./nsis/linux/makensis -V2 "$@" installer.nsi; fi
