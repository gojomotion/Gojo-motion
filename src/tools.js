// The one-shot tools on the home screen: tap, pick a video, it runs, Export or Cancel.
import { h } from './inspector.js';
import { hdrBoost } from './hdr.js';
import { fpsMethod } from './fps.js';

const PHONE = /iPhone|iPad|iPod/.test(navigator.userAgent);
let loading;
/** ai/engine.js ships beside the app (Setup installs it); it is only loaded when an AI tool runs. */
const engine = () => (loading ??= new Promise((res, rej) => document.head.append(Object.assign(document.createElement('script'), { src: 'ai/engine.js',
  onload: () => res(window.GojoAI), onerror: () => { loading = null; rej(new Error('The AI tools are not installed here. On the PC, run the newest Gojo Motion Setup file.')); } }))));

const time = s => (s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} hours`);
const remembered = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const remember = (key, v) => { try { localStorage.setItem(key, v); } catch { /* private window */ } };

const TOOLS = {
  fps: { title: 'FPS method', done: 'FPS method done',
    option: { key: 'gojo-crf', label: 'Quality (CRF)', initial: '15', values: [['15', '15, best'], ['18', '18'], ['23', '23'], ['28', '28, small file']] },
    run: (file, v, run) => fpsMethod(file, { ...run, crf: +v }),
    name: () => 'Quality_120fps',
    note: o => `Half speed, ${Math.round(o.fps)} fps, ${o.codecLabel}${o.constantQuality ? '' : ' (this device only offers bitrate control, not constant quality)'}.` },
  upscale: { title: 'Upscale quality', done: 'Upscale quality done',
    option: { key: 'gojo-scale', label: 'Upscale by', initial: '2', values: [['2', '2x'], ['3', '3x'], ['4', '4x']] },
    run: async (file, v, run) => { const ai = await engine(), gpu = await ai.hasGpu(); const card = await ai.gpuName(); run.where(card ? `Running on your GPU (${card}).` : 'No GPU access: light mode, a resize and sharpen, not AI.'); run.say('Loading the AI model…'); return { ...(await ai.upscale(file, { ...run, gpu, scale: +v, sharp: remembered('gojo-sharpen', '1') === '1', footage: remembered('gojo-footage', 'anime') })), light: !gpu }; },
    name: o => `${o.width}x${o.height}`, note: o => (o.light ? 'Light mode (resize and sharpen, not AI).' : 'Real-ESRGAN AI.') },
  interpolate: { title: 'Interpolate frames', done: 'Interpolation done', confirm: 'Interpolate',
    option: { key: 'gojo-fps', label: 'Output frame rate', initial: PHONE ? '60' : '120', values: [['60', '60 fps'], ['120', '120 fps'], ['240', '240 fps']] },
    run: async (file, v, run) => { const ai = await engine(), gpu = await ai.hasGpu(); const card = await ai.gpuName(); run.where(card ? `Running on your GPU (${card}).` : 'No GPU access: light mode, new frames are blends, not AI.'); run.say('Loading the AI model…'); return { ...(await ai.interpolate(file, { ...run, gpu, fps: +v, maxSide: PHONE ? 1280 : 1920 })), light: !gpu }; },
    name: o => `${o.fps}fps`, note: o => (o.light ? 'Light mode (blended frames, not AI).' : 'RIFE AI.') },
  hdr: { title: 'HDR method', done: 'HDR method done', confirm: 'Make HDR',
    run: (file, v, run) => hdrBoost(file, run),
    name: () => 'HDR', note: o => `HDR10, ${o.codecLabel}. Post this file itself, not a screen recording.` },
};

/** Opens the file picker straight away; the popup appears once a video is chosen. */
export function openTool(kind) {
  const picker = h('input', { type: 'file', accept: 'video/*', hidden: '', 'data-pick': kind, onchange: e => { const f = e.target.files[0]; picker.remove(); if (f) start(kind, f); } });
  picker.addEventListener('cancel', () => picker.remove());
  document.querySelectorAll('input[data-pick]').forEach(x => x.remove());
  document.body.append(picker); picker.click();
}

function start(kind, file) {
  const tool = TOOLS[kind];
  let abort = null, url = null;
  const title = h('h2', {}, tool.title), body = h('div', {});
  const box = h('dialog', { class: 'toolbox' }, title, h('p', { class: 'hint' }, file.name), body);
  const close = () => box.close();
  box.onclose = () => { abort?.abort(); if (url) URL.revokeObjectURL(url); box.remove(); };
  box.onkeydown = e => e.stopPropagation();
  box.oncancel = e => { if (abort) e.preventDefault(); }; // Escape must not throw away a long render
  document.body.append(box); box.showModal();

  let value = tool.option ? remembered(tool.option.key, tool.option.initial) : '';
  const chooser = () => {
    if (!tool.option) return null;
    const sharpen = kind === 'upscale' && h('label', { class: 'prop' }, h('span', {}, 'Sharpen'), h('input', { type: 'checkbox', 'aria-label': 'Sharpen', ...(remembered('gojo-sharpen', '1') === '1' && { checked: '' }), onchange: e => remember('gojo-sharpen', e.target.checked ? '1' : '0') }));
    const select = h('label', { class: 'prop' }, h('span', {}, tool.option.label), h('select', { 'aria-label': tool.option.label, onchange: e => { value = e.target.value; remember(tool.option.key, value); } },
      tool.option.values.map(([v, text]) => h('option', { value: v, selected: v === value && '' }, text))));
    const footage = kind === 'upscale' && h('label', { class: 'prop' }, h('span', {}, 'Footage'), h('select', { 'aria-label': 'Footage', onchange: e => remember('gojo-footage', e.target.value) },
      [['anime', 'Anime and drawings'], ['real', 'Real life (camera)']].map(([v, text]) => h('option', { value: v, selected: v === remembered('gojo-footage', 'anime') && '' }, text))));
    return sharpen ? h('div', {}, footage, select, sharpen) : select;
  };
  const ask = (message, go) => {
    title.textContent = tool.title;
    body.replaceChildren(...[message && h('p', { class: 'hint' }, message), chooser()].filter(Boolean),
      h('div', { class: 'chips' }, h('button', { class: 'primary', 'data-go': '', onclick: run }, go), h('button', { onclick: close }, 'Cancel')));
  };
  async function run() {
    abort = new AbortController();
    title.textContent = tool.title;
    const mine = abort, where = h('p', { class: 'hint where' }), status = h('p', { class: 'hint', role: 'status' }, 'Starting…'), bar = h('progress', { max: 1, value: 0 });
    body.replaceChildren(where, status, bar, h('div', { class: 'chips' }, h('button', { onclick: close }, 'Cancel')));
    let began = 0, from = 0;
    const onProgress = p => {
      if (!began) { began = performance.now(); from = p; }
      bar.value = p;
      const left = p > from ? ((performance.now() - began) / 1000 / (p - from)) * (1 - p) : 0;
      status.textContent = `${Math.floor(p * 100)}%${left ? `, about ${time(left)} left` : ''}. Keep this window open and in front.`;
    };
    try {
      const out = await tool.run(file, value, { signal: mine.signal, onProgress, say: text => (status.textContent = text), where: text => (where.textContent = text) });
      if (mine.signal.aborted) return;
      abort = null; done(out);
    } catch (e) {
      if (mine.signal.aborted) return;
      abort = null; ask(/memory|buffer|OrtRun/i.test(e.message) ? `The device ran out of room. Try a smaller setting. (${e.message.slice(0, 200)})` : e.message, 'Try again');
    }
  }
  function done(out) {
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(out.blob);
    const name = `${file.name.replace(/\.[^.]+$/, '')}_${tool.name(out)}.${out.ext ?? 'mp4'}`;
    title.textContent = tool.done;
    box.lastResult = out;
    // one tap to try the other footage model on the same clip
    const real = remembered('gojo-footage', 'anime') === 'real';
    const other = kind === 'upscale' && (!out.light || window.GOJO_FORCE_WASM) && h('button', { class: 'wide', 'data-footage': '', onclick: () => { remember('gojo-footage', real ? 'anime' : 'real'); run(); } }, real ? 'Redo for anime footage' : 'Redo for real-life footage');
    body.replaceChildren(h('video', { src: url, controls: '', loop: '', playsinline: '' }),
      h('p', { class: 'hint', role: 'status' }, `${out.width}x${out.height}, ${(out.blob.size / 1e6).toFixed(1)} MB. ${tool.note(out)}`),
      h('div', { class: 'chips' }, h('a', { class: 'btn primary', href: url, download: name, id: 'export-result' }, 'Export'), h('button', { onclick: close }, 'Cancel')),
      ...(other ? [other] : []),
      ...(tool.option ? [h('details', {}, h('summary', {}, 'Change setting and redo'), chooser(), h('button', { onclick: run }, 'Redo'))] : []));
  }
  if (tool.confirm) ask('', tool.confirm); else run();
}
