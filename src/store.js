import { EFFECTS, upgradeEffect } from './effects.js';
// Saving work: a library of projects in the browser's database (autosaved), and .gojo files that carry their media.
import { project, assets, state, uid, complete } from './model.js';
import { importFile } from './media.js';

const MAGIC = 'GOJOPRJ1';
export const blank = (name = 'New project') => ({ name, width: 1080, height: 1080, bpm: 120, beatOffset: 0, markers: [], fonts: {}, background: '#000000', backgroundImage: undefined, layers: [] });
const usedIds = () => [...new Set(project.layers.map(l => l.assetId).filter(Boolean))];
const describe = id => { const a = assets.get(id); return { id, name: a.name, type: a.file.type, size: a.file.size }; };
const snapshot = () => ({ version: 1, project: structuredClone(project), assets: usedIds().map(describe) });

async function load(doc, fileFor) {
  if (doc.version !== 1) throw new Error('This project was made by a newer Gojo Motion.');
  for (const d of doc.assets) if (!assets.has(d.id)) await importFile(await fileFor(d), d.id);
  // settings added to an effect since the project was saved start at their defaults
  for (const l of doc.project.layers) for (const fx of l.effects) { upgradeEffect(fx); for (const d of EFFECTS[fx.type]?.params ?? []) fx.params[d.key] ??= d.def; }
  Object.assign(project, blank(), complete(doc.project));
  state.selected = null; state.time = 0;
}

// ---- project files ----
/** Layout: magic, JSON length (4 bytes), JSON, then each media file back to back. */
export function packProject() {
  const doc = snapshot(), json = new TextEncoder().encode(JSON.stringify(doc)), length = new Uint32Array([json.length]);
  return new Blob([MAGIC, length, json, ...doc.assets.map(d => assets.get(d.id).file)], { type: 'application/octet-stream' });
}
/** Imports a .gojo file as a new project in the library. */
export async function openProject(blob) {
  if ((await blob.slice(0, 8).text()) !== MAGIC) throw new Error('That is not a Gojo Motion project file.');
  const length = new Uint32Array(await blob.slice(8, 12).arrayBuffer())[0];
  const doc = JSON.parse(await blob.slice(12, 12 + length).text());
  let at = 12 + length;
  const offsets = new Map(doc.assets.map(d => { const o = [d.id, at]; at += d.size; return o; }));
  if (blob.size < at) throw new Error('This project file is incomplete.');
  await flush();
  await load(doc, d => new File([blob.slice(offsets.get(d.id), offsets.get(d.id) + d.size)], d.name, { type: d.type }));
  current = uid(); saved = '';
}

// ---- library ----
let db, current = uid(), saved = '', chain = Promise.resolve();
const stored = new Set();
const request = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function open() {
  if (db) return db;
  const r = indexedDB.open('gojo-motion', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('media'); r.result.createObjectStore('doc'); };
  return (db = await request(r));
}
const store = async (name, mode = 'readonly') => (await open()).transaction(name, mode).objectStore(name);

export const isSaved = () => !project.layers.length || saved === JSON.stringify(project);
/** Saves the open project if it changed. An empty new project is not kept. */
export function autosave(thumbnail) {
  return (chain = chain.catch(() => {}).then(async () => {
    const now = JSON.stringify(project), id = current;
    if (now === saved || (!project.layers.length && !saved)) return;
    const doc = { ...snapshot(), updated: Date.now(), thumb: thumbnail?.() ?? '' };
    for (const d of doc.assets) if (!stored.has(d.id)) { const file = assets.get(d.id).file; await request((await store('media', 'readwrite')).put(file, d.id)); stored.add(d.id); }
    await request((await store('doc', 'readwrite')).put(doc, id));
    saved = now;
  }));
}
const flush = () => autosave(lastThumbnail);
let lastThumbnail;
export const useThumbnail = fn => (lastThumbnail = fn);

/** Newest first. */
export async function listProjects() {
  const docs = await store('doc'), [keys, values] = await Promise.all([request(docs.getAllKeys()), request(docs.getAll())]);
  return values.map((d, i) => ({ id: keys[i], name: d.project.name ?? 'My project', updated: d.updated ?? Date.now(), thumb: d.thumb, width: d.project.width, height: d.project.height,
    duration: Math.max(0, ...d.project.layers.map(l => l.start + l.dur)) })).sort((a, b) => b.updated - a.updated);
}
export async function loadProject(id) {
  await flush();
  const doc = await request((await store('doc')).get(id));
  if (!doc) throw new Error('That project is gone.');
  await load(doc, async d => {
    const file = await request((await store('media')).get(d.id));
    if (!file) throw new Error(`${d.name} is missing from this project.`);
    stored.add(d.id);
    return file instanceof File ? file : new File([file], d.name, { type: d.type });
  });
  current = id; saved = JSON.stringify(project);
}
export async function newProject(name) {
  await flush();
  Object.assign(project, blank(name)); state.selected = null; state.time = 0;
  current = uid(); saved = '';
}
export async function renameProject(id, name) {
  if (id === current && project.layers.length) { project.name = name; return flush(); }
  const doc = await request((await store('doc')).get(id));
  if (doc) { doc.project.name = name; await request((await store('doc', 'readwrite')).put(doc, id)); }
}
export async function deleteProject(id) {
  await chain.catch(() => {});
  await request((await store('doc', 'readwrite')).delete(id));
  if (id === current) { Object.assign(project, blank()); current = uid(); saved = ''; }
  // drop media no other project uses
  const used = new Set((await request((await store('doc')).getAll())).flatMap(d => d.assets.map(a => a.id)));
  for (const key of await request((await store('media')).getAllKeys())) if (!used.has(key)) { await request((await store('media', 'readwrite')).delete(key)); stored.delete(key); }
}

// ---- what cloud sync needs ----
export const currentId = () => current;
/** The open project has edits that are not in the library yet. */
export const pending = () => project.layers.length > 0 && saved !== JSON.stringify(project);
export const flushNow = () => flush();
export async function allDocs() {
  const docs = await store('doc'), [keys, values] = await Promise.all([request(docs.getAllKeys()), request(docs.getAll())]);
  return new Map(keys.map((k, i) => [k, values[i]]));
}
export const getMedia = async id => request((await store('media')).get(id));
export const putMedia = async (id, file) => { await request((await store('media', 'readwrite')).put(file, id)); stored.add(id); };
/** Writes a document that came from another device. Its media must already be stored. */
export async function putDoc(id, doc) {
  await chain.catch(() => {});
  const old = await request((await store('doc')).get(id));
  await request((await store('doc', 'readwrite')).put({ ...doc, updated: Date.now(), thumb: doc.thumb || old?.thumb || '' }, id));
}
/** Re-reads the open project after another device changed it, keeping the playhead. */
export async function reloadCurrent() {
  const time = state.time, selected = state.selected, id = current;
  saved = JSON.stringify(project); // nothing of ours to flush
  await loadProject(id);
  state.time = time; state.selected = project.layers.some(l => l.id === selected) ? selected : null;
}
/** The open project was deleted or moved aside; further edits start a new entry. */
export const detach = id => { if (id === current) { current = uid(); saved = ''; } };
