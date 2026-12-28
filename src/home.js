// Projects screen: cards with previews grouped by day, search, import, new project.
import { listProjects, loadProject, newProject, deleteProject, renameProject, openProject } from './store.js';
import { connectDialog, linkedSync, canSync } from './connect.js';
import { onStatus } from './sync.js';
import { h } from './inspector.js';
import { showControls } from './help.js';
import { chooseLanguage, storedLang, tr } from './i18n.js';
import { openTool } from './tools.js';
import { chooseTheme } from './theme.js';
import { onOpen as openPopups, updateNotice, linkedCode, RELEASE } from './site.js';

const root = () => document.getElementById('home');
export const homeOpen = () => !root().hidden;
let redrawHome = () => {};
const ON_PHONE = /iPhone|iPad|iPod|Android/.test(navigator.userAgent);
/** Shows projects that arrived from another device. */
export const refreshHome = () => { if (homeOpen()) redrawHome(); };
let query = '';

const day = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const clock = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export async function showHome({ onOpen, onError }) {
  const app = { onOpen, onError };
  const attempt = async fn => { try { await fn(); } catch (e) { onError(e.message); } };
  const enter = () => { root().hidden = true; onOpen(); };
  const list = h('div', {}), syncLine = h('p', { class: 'hint syncline', role: 'status' });
  async function draw() {
    const all = await listProjects(), shown = all.filter(p => p.name.toLowerCase().includes(query.toLowerCase()));
    const groups = Map.groupBy ? Map.groupBy(shown, p => day(p.updated)) : shown.reduce((m, p) => m.set(day(p.updated), [...(m.get(day(p.updated)) ?? []), p]), new Map());
    list.replaceChildren(h('h2', {}, 'Your projects ', h('small', {}, String(all.length))),
      ...[...groups].flatMap(([date, items]) => [h('h3', {}, date), h('div', { class: 'projects' }, items.map(card))]),
      ...(shown.length ? [] : all.length ? [h('p', { class: 'hint' }, 'No project matches that.')]
        : [h('div', { class: 'empty-home' }, h('p', {}, 'Nothing here yet. Start a project, then bring in a clip.'), h('button', { class: 'primary', onclick: () => create.click() }, 'Start your first project'))]));
  }
  function card(p) {
    const remove = h('button', { 'aria-label': `Delete ${p.name}`, onclick: () => {
      if (!remove.dataset.sure) { remove.dataset.sure = '1'; remove.textContent = 'Sure?'; return; }
      attempt(async () => { await deleteProject(p.id); await draw(); });
    } }, 'Delete');
    const name = h('input', { translate: 'no', type: 'text', value: p.name, 'aria-label': 'Project name', onchange: e => attempt(() => renameProject(p.id, e.target.value.trim() || 'New project')) });
    return h('div', { class: 'project' },
      h('button', { class: 'thumb', 'aria-label': `Open ${p.name}`, onclick: () => attempt(async () => { await loadProject(p.id); enter(); }) },
        p.thumb ? h('img', { src: p.thumb, alt: '' }) : null, h('span', {}, clock(p.duration))),
      name, h('div', { class: 'meta' }, h('small', {}, `${p.width}x${p.height}`), remove));
  }
  const file = h('input', { type: 'file', accept: '.gojo', hidden: '', onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) attempt(async () => { await openProject(f); enter(); }); } });
  const create = h('button', { class: 'primary newproject', onclick: () => attempt(async () => { await newProject(`New project ${(await listProjects()).length + 1}`); enter(); }) }, '+ New project');
  root().replaceChildren(
    h('header', {}, h('div', { class: 'brand' }, 'GOJO', h('b', {}, 'MOTION')),
      h('input', { type: 'search', placeholder: 'Search projects', 'aria-label': 'Search projects', value: query, oninput: e => { query = e.target.value; draw(); } }),
      h('button', { onclick: showControls }, 'Controls'),
      h('button', { 'data-lang-open': '', onclick: () => chooseLanguage() }, 'Language'),
      h('button', { 'data-settings': '', onclick: chooseTheme }, 'Settings'),
      h('button', { onclick: () => file.click() }, 'Import project'), file,
      canSync() ? h('button', { class: 'primary', 'data-connect': '', onclick: () => connectDialog(draw) }, ON_PHONE ? 'Connect to PC' : 'Connect to phone') : '',
            ),
    h('div', { class: 'hometools' },
      [['upscale', '⤢', 'Upscale quality'], ['interpolate', '≫', 'Interpolate frames'], ['hdr', '☀', 'HDR method']].map(([id, glyph, name]) =>
        h('button', { 'data-ai': id, onclick: () => openTool(id) }, h('b', {}, glyph), name))),
    h('div', { class: 'homemain' }, create), // FPS method is off: TikTok played its uploads slowed down
    h('p', { class: 'hint release' }, RELEASE),
    syncLine,
    list);
  root().hidden = false;
  if (linkedCode()) list.before(h('p', { class: 'update' }, 'You opened a share link. Open a project, long-press a clip, then Paste share code.'));
  updateNotice();
  if (storedLang()) openPopups();
  await draw().catch(e => app.onError(`Could not read your projects: ${e.message}`));
  onStatus(text => (syncLine.textContent = text));
  redrawHome = draw;
  // opened by the camera app from another device's QR code
  const incoming = linkedSync();
  if (incoming && canSync()) { history.replaceState(null, '', location.pathname + location.search); connectDialog(draw, incoming); }
}
