import { ROSTER, ARENA } from './roster.js';
import { PAINT, drawShot } from './art.js';

const SERVER = location.hostname.endsWith('.github.io') ? 'https://hex-clash.gojomotion.workers.dev' : location.origin;
const $ = id => document.getElementById(id);
const token = sessionStorage.token ||= Math.random().toString(36).slice(2) + Date.now().toString(36);
let ws, code = null, you = 0, info = null, state = null, view = null, retry, overAt = 0;

function show(id) { for (const s of ['home', 'lobby', 'game']) $(s).classList.toggle('on', s === id); if (id === 'game') layout(); }
const send = m => ws?.readyState === 1 && ws.send(JSON.stringify(m));

function connect() {
  clearTimeout(retry);
  if (!code) return;
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); }
  ws = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/ws?room=${code}&token=${token}`);
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'error') return leave(m.msg);
    if (m.t === 'hello') { you = m.you; move = 0; sendMove(); }
    if (m.t === 's') { state = m; }
    if (m.t === 'room') {
      if (m.phase === 'over' && info?.phase !== 'over') overAt = performance.now();
      info = m; render();
    }
  };
  ws.onclose = e => {
    if (e.code === 4001) return leave('This room was opened somewhere else.');
    if (e.code === 4002) return leave('Room closed after sitting idle.');
    $('status').textContent = 'Reconnecting…';
    retry = setTimeout(connect, 1000);
  };
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && code && ws?.readyState !== 1) connect(); });

function enter(c) {
  code = c; sessionStorage.room = c; info = state = view = null;
  $('code').textContent = c; $('status').textContent = 'Connecting…'; $('err').textContent = '';
  show('lobby'); connect();
}
function leave(msg = '') {
  code = null; delete sessionStorage.room; clearTimeout(retry);
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); }
  history.replaceState(null, '', location.pathname);
  $('err').textContent = msg; show('home');
}
$('create').onclick = async () => {
  $('err').textContent = 'Creating…';
  try { const r = await fetch(`${SERVER}/api/new`, { method: 'POST' }); if (!r.ok) throw 0; enter((await r.json()).code); }
  catch { $('err').textContent = 'Could not create a room. Try again.'; }
};
const join = () => { const c = $('codein').value.trim().toUpperCase(); if (/^[A-Z]{4}$/.test(c)) { $('codein').blur(); enter(c); } else $('err').textContent = 'Codes are 4 letters.'; };
$('join').onclick = join;
$('codein').onkeydown = e => { if (e.key === 'Enter') join(); };
$('leave').onclick = () => leave();
$('share').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Hex Clash', text: `Fight me. Room code ${code}`, url });
    else { await navigator.clipboard.writeText(url); $('share').textContent = 'Link copied'; }
  } catch {}
};

function portrait(cv, id) {
  const c = cv.getContext('2d');
  c.scale(2, 2); c.translate(60, 160); PAINT[id](c, { step: 0, swing: false });
}
for (const [id, f] of Object.entries(ROSTER)) {
  const b = document.createElement('button');
  b.className = 'card'; b.dataset.id = id;
  b.innerHTML = `<canvas width="240" height="330" style="position:static;width:90px;height:124px"></canvas><span>${f.name}</span><small>${f.title}</small><small><b>${f.special.name}</b>: ${f.special.blurb}</small>`;
  portrait(b.firstChild, id);
  b.onclick = () => send({ t: 'pick', char: id });
  $('cards').append(b);
}

function render() {
  const me = info.seats[you], foe = info.seats[1 - you];
  if (info.phase === 'fight') {
    show('game');
    return;
  }
  if (info.phase === 'over' && performance.now() - overAt < 2500) { setTimeout(() => info?.phase === 'over' && render(), 2600); return; }
  show('lobby');
  for (const b of $('cards').children) b.classList.toggle('sel', me?.ready && me.char === b.dataset.id);
  const result = info.phase === 'over' && info.winner !== null ? (info.winner < 0 ? 'Draw! ' : info.winner === you ? 'You win! ' : 'You lose. ') : '';
  $('status').textContent = result + (!foe ? 'Send your friend the code. Pick a fighter.' : !foe.online ? 'Waiting for your friend to come back…'
    : me?.ready ? 'Waiting for your friend to pick…' : info.phase === 'over' ? 'Pick again for a rematch.' : foe.ready ? 'Your friend is ready. Pick a fighter!' : 'Both here. Pick your fighter!');
}

// Controls
const held = { l: false, r: false };
let move = 0;
function sendMove() { const d = (held.r ? 1 : 0) - (held.l ? 1 : 0); if (d !== move) { move = d; send({ t: 'move', d }); } }
function act(k, down) {
  if (k === 'l' || k === 'r') { held[k] = down; sendMove(); }
  else if (down) send({ t: 'press', k });
}
for (const [id, k] of [['bl', 'l'], ['br', 'r'], ['ba', 'a'], ['bj', 'j'], ['bs', 's'], ['bt', 't']]) {
  const b = $(id);
  b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); act(k, true); };
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => { b.classList.remove('down'); act(k, false); };
}
const KEYS = { ArrowLeft: 'l', a: 'l', ArrowRight: 'r', d: 'r', ArrowUp: 'j', w: 'j', ' ': 'j', j: 'a', k: 's', l: 't' };
addEventListener('keydown', e => { if (!e.repeat && KEYS[e.key] && $('game').classList.contains('on')) act(KEYS[e.key], true); });
addEventListener('keyup', e => { if (KEYS[e.key]) act(KEYS[e.key], false); });
addEventListener('blur', () => { held.l = held.r = false; sendMove(); });
document.addEventListener('contextmenu', e => e.preventDefault());

// Drawing
const cv = $('cv'), c = cv.getContext('2d');
let scale = 1;
function layout() {
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  const s = Math.min(W / ARENA.w, H / ARENA.h), w = ARENA.w * s, h = ARENA.h * s;
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  cv.style.left = (W - w) / 2 + 'px';
  cv.style.top = (H > W ? Math.max(60, (H - h) / 2 - 90) : (H - h) / 2) + 'px';
  cv.width = w * dpr; cv.height = h * dpr; scale = s * dpr;
}
addEventListener('resize', layout);

function text(s, x, y, size, color = '#fff6e0', align = 'center') {
  c.font = `900 ${size}px ui-rounded, system-ui, sans-serif`; c.textAlign = align;
  c.lineWidth = size / 6; c.strokeStyle = '#171130'; c.lineJoin = 'round'; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y);
}
function backdrop() {
  const g = c.createLinearGradient(0, 0, 0, ARENA.floor);
  g.addColorStop(0, '#241a4d'); g.addColorStop(1, '#b4567a');
  c.fillStyle = g; c.fillRect(0, 0, ARENA.w, ARENA.h);
  c.fillStyle = '#ffe9b8'; c.beginPath(); c.arc(720, 170, 62, 0, 7); c.fill();
  c.fillStyle = '#3a2a5e';
  for (const [x, w, h] of [[0, 150, 130], [110, 120, 200], [300, 200, 110], [540, 110, 180], [800, 170, 140]]) {
    c.beginPath(); c.moveTo(x, ARENA.floor); c.lineTo(x + w / 2, ARENA.floor - h); c.lineTo(x + w, ARENA.floor); c.fill();
  }
  c.fillStyle = '#2b2040'; c.fillRect(0, ARENA.floor, ARENA.w, ARENA.h - ARENA.floor);
  c.fillStyle = '#d9a46b'; c.fillRect(0, ARENA.floor, ARENA.w, 7);
}
function frame(ms) {
  requestAnimationFrame(frame);
  if (!$('game').classList.contains('on') || !state) return;
  const t = ms / 1000;
  c.setTransform(scale, 0, 0, scale, 0, 0);
  backdrop();
  view ||= state.p.map(p => ({ x: p.x, y: p.y }));
  state.p.forEach((p, i) => {
    const v = view[i];
    if (Math.abs(p.x - v.x) > 200) v.x = p.x;
    v.x += (p.x - v.x) * 0.5; v.y += (p.y - v.y) * 0.6;
    c.fillStyle = i === you ? '#ffd66bcc' : '#0006'; c.beginPath(); c.ellipse(v.x, ARENA.floor + 4, 36, 8, 0, 0, 7); c.fill();
    c.save(); c.translate(v.x, v.y); c.scale(p.face * 1.15, 1.15);
    if (p.hurt > 0) c.globalAlpha = 0.5;
    if (p.giggle > 0) { c.rotate(Math.sin(t * 38) * 0.16); c.translate(0, -Math.abs(Math.sin(t * 22)) * 8); }
    PAINT[p.char](c, { step: p.walk ? Math.sin(t * 16) * 7 : 0, swing: p.swing > 0 });
    if (p.tease > 0) { // wiggling fingers
      c.strokeStyle = '#fff6e0'; c.lineWidth = 4; c.lineCap = 'round';
      for (let k = 0; k < 4; k++) { const y = -68 + k * 13, w = Math.sin(t * 34 + k * 2) * 8; c.beginPath(); c.moveTo(36, y); c.quadraticCurveTo(48, y - w, 60, y + w); c.stroke(); }
    }
    c.restore();
    if (p.giggle > 0) text('HEHE!', v.x + Math.sin(t * 30) * 5, v.y - 218, 30, '#ff9d7a');
    else if (p.tease > 0 && !(state.p[1 - i].giggle > 0)) text('tickle tickle', v.x, v.y - 218, 22, '#fff6e0');
    if (i === you) text('YOU', v.x, v.y - 190, 20, '#ffd66b');
  });
  for (const s of state.shots) drawShot(c, s, ARENA.floor, t);
  state.p.forEach((p, i) => {
    const f = ROSTER[p.char], x = i ? ARENA.w - 390 : 30;
    c.fillStyle = '#171130'; c.fillRect(x - 4, 22, 368, 30);
    c.fillStyle = f.color; const w = 360 * p.hp / 100; c.fillRect(i ? x + 360 - w : x, 26, w, 22);
    text(f.name, i ? x + 360 : x, 80, 24, '#fff6e0', i ? 'right' : 'left');
  });
  text(String(state.time), ARENA.w / 2, 48, 36);
  if (state.count > 0) text(String(Math.ceil(state.count)), ARENA.w / 2, 260, 110, '#ffd66b');
  const me = state.p[you];
  if (info?.phase === 'over') text(info.winner < 0 ? 'DRAW' : info.winner === you ? 'YOU WIN!' : 'YOU LOSE', ARENA.w / 2, 260, 90, '#ffd66b');
  if (info?.phase === 'fight' && !info.seats.every(s => s?.online)) text('Waiting for your friend…', ARENA.w / 2, 210, 40);
  const b = $('bs'), label = me.cd > 0 ? Math.ceil(me.cd) + 's' : ROSTER[me.char].special.name;
  if (b.textContent !== label) b.textContent = label;
  b.style.opacity = me.cd > 0 ? 0.4 : 0.9;
}
requestAnimationFrame(frame);

const invited = new URLSearchParams(location.search).get('room');
if (invited) { history.replaceState(null, '', location.pathname); enter(invited.toUpperCase().slice(0, 4)); }
else if (sessionStorage.room) enter(sessionStorage.room);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
