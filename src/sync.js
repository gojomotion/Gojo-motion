// Cloud sync. Devices paired by QR share a secret key; every project (with its media) is kept the same on all of them.
// A device that was off catches up the next time the app is open. If two devices changed one project, both are kept.
import { uid } from './model.js';
import { allDocs, getMedia, putMedia, putDoc, deleteProject, currentId, pending, flushNow, reloadCurrent, detach } from './store.js';

/** The deployed Worker (server/). Empty until it exists, which hides sync. */
export const SERVER = '';
const CHUNK = 1024 * 1024, ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private window */ } };
export const server = () => get('gojo-sync-server') || SERVER;
export const syncKey = () => get('gojo-sync-key');
const seen = () => JSON.parse(get('gojo-sync-seen') || '{}'); // project id -> {rev, hash} at the last sync
const remember = map => set('gojo-sync-seen', JSON.stringify(map));

export const newKey = () => [...crypto.getRandomValues(new Uint8Array(26))].map(n => ALPHABET[n % ALPHABET.length]).join('');
export const cleanKey = text => /(?:#sync=)?([A-Z0-9]{26})$/.exec(text.toUpperCase().replace(/[\s-]/g, ''))?.[1] ?? '';

let status = '', listener = () => {}, changed = () => {}, running = null, again = false, socket = null, timer = 0;
const say = text => { status = text; listener(text); };
export const onStatus = fn => { listener = fn; fn(status); };
/** `fn({ current })` runs after another device's changes arrived; `current` when the open project was one of them. */
export const onRemoteChange = fn => (changed = fn);

export function pair(key) { if (syncKey() !== key) remember({}); set('gojo-sync-key', key); start(); }
export function unpair() { set('gojo-sync-key', null); remember({}); socket?.close(); socket = null; say(''); }

async function api(path, { method = 'GET', body, raw } = {}) {
  const res = await fetch(server() + path, { method, body: raw ?? (body && JSON.stringify(body)), headers: { authorization: `Bearer ${syncKey()}` } });
  if (res.ok) return res;
  const info = await res.json().catch(() => ({}));
  throw Object.assign(new Error(info.error || `Cloud error ${res.status}.`), { status: res.status });
}
const read = async (path, options) => (await api(path, options)).json();

const hashOf = async doc => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(JSON.stringify([doc.project, doc.assets]))))].map(b => b.toString(16).padStart(2, '0')).join('');

async function upload(d) {
  const meta = await read(`/media/${d.id}`);
  if (meta.done) return;
  const file = await getMedia(d.id);
  if (!file) throw new Error(`${d.name} is missing on this device.`);
  await read(`/media/${d.id}`, { method: 'PUT', body: { size: file.size } });
  for (let n = 0; n * CHUNK < file.size; n++) {
    say(`Uploading ${d.name} ${Math.floor((n * CHUNK * 100) / file.size)}%`);
    await read(`/media/${d.id}/${n}`, { method: 'PUT', raw: file.slice(n * CHUNK, (n + 1) * CHUNK) });
  }
  if (!(await read(`/media/${d.id}`, { method: 'PUT', body: { size: file.size } })).done) throw new Error(`${d.name} did not upload completely.`);
}
async function download(d) {
  if (await getMedia(d.id)) return;
  const parts = [];
  for (let n = 0; n * CHUNK < d.size; n++) {
    say(`Downloading ${d.name} ${Math.floor((n * CHUNK * 100) / d.size)}%`);
    parts.push(await (await api(`/media/${d.id}/${n}`)).blob());
  }
  await putMedia(d.id, new File(parts, d.name, { type: d.type }));
}
async function push(id, doc, base) {
  for (const d of doc.assets) await upload(d);
  const { updated, ...rest } = doc;
  return (await read(`/project/${id}`, { method: 'PUT', body: { base, doc: rest } })).rev;
}
async function pull(id) {
  const { rev, doc } = await read(`/project/${id}`);
  for (const d of doc.assets) await download(d);
  await putDoc(id, doc);
  return { rev, hash: await hashOf(doc) };
}

async function pass() {
  await flushNow().catch(() => {});
  const remote = new Map((await read('/index')).projects.map(p => [p.id, p])), local = await allDocs(), was = seen();
  let arrived = false, touchedCurrent = false, failed = null;
  const open = currentId();
  for (const id of new Set([...local.keys(), ...remote.keys()])) try {
    const mine = local.get(id), theirs = remote.get(id), last = was[id];
    const hash = mine && (await hashOf(mine));
    const iChanged = mine && hash !== last?.hash, theyChanged = theirs && theirs.rev !== last?.rev;
    if (mine && theirs?.deleted && theyChanged && !iChanged) { await deleteProject(id); delete was[id]; arrived = true; if (id === open) touchedCurrent = true; }
    else if (!mine && theirs && !theirs.deleted && (theyChanged || !last)) { was[id] = await pull(id); arrived = true; }
    else if (!mine && last && theirs && !theirs.deleted) { was[id] = { rev: (await read(`/project/${id}`, { method: 'DELETE', body: { base: theirs.rev } })).rev }; delete was[id]; }
    else if (mine && iChanged && (!theyChanged || theirs.deleted)) was[id] = { rev: await push(id, mine, theirs?.rev ?? 0), hash };
    else if (mine && !iChanged && theyChanged) {
      if (id === open && pending()) { again = true; continue; } // newer edits here: decide on the next pass
      was[id] = await pull(id); arrived = true;
      if (id === open) { touchedCurrent = true; if (!pending()) await reloadCurrent(); }
    } else if (mine && iChanged && theyChanged) {
      // Both changed. Keep ours as a second project, then take theirs.
      const copy = uid(), doc = { ...mine, project: { ...mine.project, name: `${mine.project.name} (other edit)` } };
      await putDoc(copy, doc);
      was[copy] = { rev: await push(copy, doc, 0), hash: await hashOf(doc) };
      was[id] = await pull(id); arrived = true;
      if (id === open) { touchedCurrent = true; await reloadCurrent(); }
    }
    remember(was);
  } catch (e) {
    if (e instanceof TypeError) throw e;
    failed = e; // one project that cannot sync (cloud full) must not hold up the others
  }
  remember(was);
  if (arrived) {
    if (touchedCurrent && !(await allDocs()).has(open)) detach(open);
    changed({ current: touchedCurrent });
  }
  if (failed) throw failed;
}

/** Runs a sync now; calls made while one is running are folded into one more. */
export function sync() {
  if (!syncKey() || !server()) return Promise.resolve();
  if (running) { again = true; return running; }
  return (running = (async () => {
    try {
      do { again = false; say(status.startsWith('Synced') ? status : 'Syncing…'); await pass(); } while (again);
      say('Synced');
    } catch (e) {
      say(e instanceof TypeError ? 'Offline. Sync resumes when you are back online.' : e.status === 409 ? 'Syncing…' : e.message);
      if (e.status === 409) setTimeout(sync, 1000);
    } finally { running = null; }
  })());
}

function listen() {
  if (socket || !syncKey() || !server()) return;
  socket = new WebSocket(`${server().replace(/^http/, 'ws')}/live?key=${syncKey()}`);
  socket.onmessage = () => sync();
  socket.onopen = () => sync();
  socket.onclose = () => (socket = null);
}
/** Starts watching for changes on this device and on the others. Safe to call more than once. */
export function start() {
  if (!syncKey() || !server()) return;
  listen(); sync();
  if (timer) return;
  let ticks = 0;
  timer = setInterval(async () => {
    if (document.hidden || !syncKey()) return;
    listen();
    // local edits go up within a few seconds; the full check once a minute covers a missed message
    const local = await allDocs(), was = seen();
    let dirty = pending() || Object.keys(was).some(id => !local.has(id));
    for (const [id, doc] of local) if (!dirty && (await hashOf(doc)) !== was[id]?.hash) dirty = true;
    if (dirty || ++ticks % 15 === 0) sync();
  }, 4000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { listen(); sync(); } });
}
