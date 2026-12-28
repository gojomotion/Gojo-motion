// The Connect page: what to do, the QR code that pairs devices once, and where to get the app.
import { h } from './inspector.js';
import { qrFor, readQr } from './qr.js';
import { SITE, RELEASES } from './site.js';
import { server, syncKey, newKey, cleanKey, pair, unpair } from './sync.js';

/** The camera app opens this in the web app; Gojo Motion's own scanner just reads the key out of it. */
const pairLink = key => `${SITE}app/#sync=${key}`;
export const linkedSync = () => cleanKey(/^#sync=([A-Z0-9]{26})$/.exec(location.hash)?.[1] ?? '');
export const canSync = () => !!server();

export function connectDialog(redraw, incoming = '') {
  const body = h('div', {});
  const link = (text, href) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  const box = h('dialog', { class: 'toolbox connect' },
    h('header', {}, h('h2', {}, 'Connect your devices'), h('button', { 'data-close': '', onclick: () => box.close() }, 'Close')),
    h('ol', {}, h('li', {}, 'Get Gojo Motion on your other device with a link below.'),
      h('li', {}, 'Here, tap Show QR code.'),
      h('li', {}, 'On the other device, open Gojo Motion, tap Connect, then Scan.'),
      h('li', {}, 'Done. Projects stay the same on both, even if one is off.')),
    body,
    h('h3', {}, 'Links'),
    h('ul', {}, h('li', {}, link('iPhone app (needs sideloading)', `${RELEASES}GojoMotion.ipa`)),
      h('li', {}, link('Android app', `${RELEASES}GojoMotion.apk`)),
      h('li', {}, link('Windows app', `${RELEASES}GojoMotion-Setup.exe`)),
      h('li', {}, link('Mac app', `${RELEASES}GojoMotion-Mac.zip`)),
      h('li', {}, link('Use it in the browser, nothing to install', `${SITE}app/`)),
      h('li', {}, link('Gojo Motion website', SITE))),
    h('p', { class: 'hint' }, 'The free cloud holds about 1 GB of projects. Deleting a synced project removes it from every paired device.'));
  box.onclose = () => { box.remove(); redraw(); };
  box.onkeydown = e => e.stopPropagation();
  const note = h('p', { class: 'hint', role: 'status' });

  const showCode = () => {
    const key = syncKey();
    body.replaceChildren(h('p', {}, 'Scan this with your other device:'), qrFor(pairLink(key), 'QR code to pair devices'),
      h('p', { class: 'synckey', translate: 'no' }, key.match(/.{1,5}/g).join('-')),
      h('p', { class: 'hint' }, 'Anyone with this code can see and change your synced projects. Only show it to your own devices.'));
  };
  const join = key => {
    if (syncKey() && syncKey() !== key && !confirm('This device is already paired. Switch to the new pairing?')) return;
    pair(key);
    body.replaceChildren(h('p', {}, 'Paired. Your projects now stay in sync.'));
  };
  const input = h('input', { type: 'text', maxlength: 120, autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Pairing code', placeholder: 'Pairing code' });
  const photo = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: '', 'data-scan': '', onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    note.textContent = 'Reading the QR code…';
    const key = cleanKey(await readQr(f).catch(() => ''));
    if (!key) return (note.textContent = 'No pairing QR code in that picture. Try again, closer and straight on.');
    note.textContent = ''; join(key);
  } });
  const type = e => { e.preventDefault(); const key = cleanKey(input.value); if (key) { note.textContent = ''; join(key); } else note.textContent = 'That code is not complete.'; };

  const start = () => body.replaceChildren(
    h('p', { class: 'hint' }, syncKey() ? 'This device is syncing.' : 'Pair once. Your projects then stay the same on every paired device, even if the other one is off. It catches up when you open it.'),
    h('div', { class: 'stack' },
      h('button', { class: 'primary', 'data-show': '', onclick: () => { if (!syncKey()) pair(newKey()); showCode(); } }, 'Show QR code'),
      h('button', { onclick: () => photo.click() }, 'Scan'), photo),
    h('form', { class: 'chips', onsubmit: type }, input, h('button', { type: 'submit', 'data-join': '' }, 'Pair')),
    note,
    syncKey() ? h('button', { 'data-unpair': '', onclick: () => { unpair(); start(); } }, 'Stop syncing on this device') : '',
  );
  document.body.append(box); box.showModal();
  if (incoming && confirm('Pair this device and sync projects with the one that showed the code?')) { start(); join(incoming); } else start();
}
