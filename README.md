# Gojo Motion

A small video editor for shake edits that runs in the browser: timeline, layers, keyframes, shake and look effects,
MP4 export up to 240 fps and optional HDR (HLG). Everything runs on your device; nothing is uploaded.

## Commands
    npm install
    npm run build     # dist/GojoMotion.html (single file) and dist/site/ (installable web app)
    npm run desktop   # dist/GojoMotion-Setup.exe (Windows installer)
    npm test          # end-to-end test in Chrome

Mac, Android and iPhone builds are made by the workflows in `.github/workflows/` (scripts in `mac/`, `android/`, `ios/`).
Website: https://gojomotion.github.io/Gojo-motion/ is served from the `gh-pages` branch (the contents of `dist/pages/` after `npm run build`).

## Layout
    src/model.js      project data, keyframes, easing
    src/effects.js    effect registry and presets (add new effects here)
    src/renderer.js   WebGL2 compositor, shared by preview and export
    src/export.js     frame-by-frame MP4 export and audio mix
    src/hlg.js        HDR export conversion (HLG)
    src/pq.js         HDR method conversion (HDR10 PQ)
    src/media.js      importing files
    src/shapes.js     shape layers
    src/markers.js    markers and beat detection
    src/store.js      project library (autosave) and .gojo project files
    src/home.js       projects screen
    src/freeze.js     freeze frames
    src/timeline.js   timeline UI
    src/inspector.js  layer panel
    src/graph.js      bezier easing graph
    src/library.js    effect browser with live demos
    src/pwa/          web app manifest and service worker
    desktop/          Windows installer

## Updates
The service worker is network first, so a hosted copy always runs the latest published build.
`sh desktop/build.sh -DAPP_URL=https://...` makes an installer that opens the hosted copy.

## Before sharing publicly
The artwork (Gojo Satoru, Jujutsu Kaisen) belongs to its rights holders. Swap the demo picture and icons for
original art before distributing this to other people.

## iPhone build and hosting
- `.github/workflows/ipa.yml` builds an unsigned IPA on a Mac runner (manual run, a `v*` tag, or a change under `ios/`).
  The result is attached to the run and pushed to the `builds` branch. Sideload it with AltStore or Sideloadly.
- `.github/workflows/pages.yml` publishes the web app to GitHub Pages. Manual only: a private repo needs a paid plan for Pages.
