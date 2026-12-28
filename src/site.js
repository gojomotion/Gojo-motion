// The public home of Gojo Motion (GitHub Pages): share links, the update popup and the "what's new" popup.
import { h } from './inspector.js';

/** The version name people see. package.json keeps a numeric version for update checks. */
export const RELEASE = 'Gojo Motion B2 (public beta)';
export const RELEASES = 'https://github.com/gojomotion/Gojo-motion/releases/latest/download/';
export const SITE = 'https://gojomotion.github.io/Gojo-motion/';

/** A share code as a link that opens the web app with the code ready to apply. */
export const shareLink = code => `${SITE}app/#c=${code}`;
export const linkedCode = () => /^#c=(GOJO1:.+)$/.exec(decodeURIComponent(location.hash))?.[1] ?? '';

/** Shown once after updating to this build. Rewrite for every release. */
const WHATS_NEW = [
  'Speed up or slow down video and audio: 0.25x to 4x',
  'Smoother audio while playing in the app',
  'Eye button on every layer in the timeline: hide it without deleting it, tap again to bring it back',
  'Press a clip or audio and drag it anywhere; it snaps to the red playhead line',
  'Cubic in curve, and a bounce curve you shape by dragging',
  'Real 3D cube: rebuilt 3D Cube Flip and a new Cube effect',
  'Shake category in the Alight Motion effects, and keyframes swell under the red line',
];

const LAST = 'gojo-motion-version', SNOOZE = 'gojo-motion-update-later', DAY = 24 * 3600e3;
const get = key => { try { return localStorage.getItem(key); } catch { return null; } };
const set = (key, v) => { try { localStorage.setItem(key, v); } catch { /* private window */ } };
const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;

function popup(title, body, buttons, dismiss) {
  const box = h('dialog', { class: 'popup' }, h('button', { class: 'x', 'aria-label': 'Close', onclick: () => { dismiss?.(); box.close(); } }, '✕'),
    h('h3', {}, title), body, h('div', { class: 'chips' }, buttons.map(([label, run, main]) =>
      h('button', { class: main ? 'primary' : '', onclick: () => { run?.(); box.close(); } }, label))));
  box.oncancel = () => dismiss?.(); // Escape is the same as the X
  box.onclose = () => box.remove();
  box.onkeydown = e => e.stopPropagation();
  document.body.append(box); box.showModal();
  return box;
}

/** The installer for the device this is running on. */
function download() {
  const ua = navigator.userAgent, base = RELEASES;
  const file = /Android/.test(ua) ? 'GojoMotion.apk' : /iPhone|iPad|iPod/.test(ua) ? 'GojoMotion.ipa' : /Windows/.test(ua) ? 'GojoMotion-Setup.exe' : /Mac/.test(ua) ? 'GojoMotion-Mac.zip' : '';
  return file ? base + file : SITE;
}

// read before the first-launch guide marks itself as seen
const hadApp = !!get('gojo-motion-seen-controls');
let started = false;
/** Runs once per app open. */
export async function onOpen() {
  if (started) return;
  started = true;
  // the controls guide has been seen, so this is someone who already had Gojo Motion
  const last = get(LAST), returning = last ? newer(__VERSION__, last) : hadApp;
  set(LAST, __VERSION__);
  if (returning) popup('What\'s new', h('ul', {}, WHATS_NEW.map(line => h('li', {}, line))), [['Got it', null, true]]);
  if (window.GOJO_HOT || window.GojoHot) return; // the app fetches new versions itself
  if (Date.now() - Number(get(SNOOZE) ?? 0) < DAY) return;
  try { // offline or unpublished just means no popup
    const { version } = await (await fetch(`${SITE}version.json`, { cache: 'no-store' })).json();
    if (typeof version !== 'string' || !/^[\d.]+$/.test(version) || !newer(version, __VERSION__)) return;
    const later = () => set(SNOOZE, String(Date.now()));
    popup('New update available', h('p', { class: 'hint' }, 'Your projects stay.'), [
      ['Download', () => window.open(download(), '_blank', 'noopener'), true],
      ['Download later', later],
    ], later);
  } catch { /* no popup */ }
}
