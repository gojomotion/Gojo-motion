// The public home of Gojo Motion (GitHub Pages): share links, the update popup and the "what's new" popup.
import { h } from './inspector.js';

/** The version name people see. package.json keeps a numeric version for update checks. */
export const RELEASE = 'Gojo Motion B2.10 (public beta)';
export const RELEASES = 'https://github.com/gojomotion/Gojo-motion/releases/latest/download/';
export const SITE = 'https://gojomotion.github.io/Gojo-motion/';

/** A share code as a link that opens the web app with the code ready to apply. */
export const shareLink = code => `${SITE}app/#c=${code}`;
export const linkedCode = () => /^#c=(GOJO1:.+)$/.exec(decodeURIComponent(location.hash))?.[1] ?? '';

/** Shown once after updating to this build. Rewrite for every release. */
const WHATS_NEW = [
  'True blue look with square corners and a blue glow',
  'Light mode under Settings on the home screen',
  'The app tells you when a new version is out',
  'Shapes can fit, fill or stretch to the composition',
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

/** Windows may not run the update link, and the page cannot tell, so the plain download is always one tap away. */
function updating() {
  popup('Updating', h('p', { class: 'hint' }, 'If Windows asks, choose Open. Nothing happening? Download the installer and open it. Your projects stay.'), [
    ['Download installer', () => { const a = h('a', { href: download() }); document.body.append(a); a.click(); a.remove(); }, true],
    ['Close', null],
  ]);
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
  // every build asks on every launch, the apps that update their own screens too: nobody stays behind without being told
  try { // offline or unpublished just means no notice
    const { version } = await (await fetch(`${SITE}version.json`, { cache: 'no-store' })).json();
    if (typeof version !== 'string' || !/^[\d.]+$/.test(version) || !newer(version, __VERSION__)) return;
    latest = version;
    updateNotice();
    if (Date.now() - Number(get(SNOOZE) ?? 0) < DAY) return; // the line on the home screen stays
    const later = () => set(SNOOZE, String(Date.now()));
    popup('New version available', h('div', {}, h('p', { translate: 'no' }, label(version)),
      h('p', { class: 'hint' }, window.GOJO_HOT || window.GojoHot ? 'Close the app and open it again to get it, or download the installer. Your projects stay.' : 'Your projects stay.')), [
      [online() ? 'Reload' : 'Download', update, true],
      ['Download later', later],
    ], later);
  } catch { /* no notice */ }
}

let latest = '';
const label = v => `Gojo Motion B${v.replace(/\.0$/, '')}`;
/** The hosted web app gets a new version by reloading; everything installed downloads a file. */
const online = () => location.href.startsWith(SITE);
function update() {
  if (online()) location.reload();
  // the installed Windows app registered a link that downloads the installer and runs it
  else if (location.protocol === 'file:' && /Windows/.test(navigator.userAgent)) { location.href = 'gojomotion-update:'; setTimeout(updating); }
  else window.open(download(), '_blank', 'noopener');
}

/** A line on the home screen for as long as this build is old. */
export function updateNotice() {
  const at = document.querySelector('#home .release');
  if (!latest || !at || document.querySelector('#home .outdated')) return;
  at.after(h('p', { class: 'outdated', role: 'status' }, h('span', {}, 'New version available'), h('b', { translate: 'no' }, label(latest)),
    h('button', { class: 'primary', onclick: update }, online() ? 'Reload' : 'Download'),
    online() ? '' : h('a', { href: download(), target: '_blank', rel: 'noopener', translate: 'no' }, download())));
}
