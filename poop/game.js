const SERVER = location.hostname.endsWith('.github.io') ? 'https://plop-race.gojomotion.workers.dev' : location.origin;
const ROUND = 10000;
const outMs = size => 1200 + size * 25; // bigger takes longer to come out
const $ = id => document.getElementById(id);
const sides = [...document.querySelectorAll('.side')];
const token = sessionStorage.plopToken ||= Math.random().toString(36).slice(2) + Date.now().toString(36);
let mode = null, ws, code = null, you = 0, s = null, retry, timer, later, since = 0;
const pushed = [0, 0]; // time of each stickman's last push, for the strain shake

// Nicknames: yours is remembered on this device; same-screen mode has one per player.
const clean = v => [...v.trim()].slice(0, 12).join('');
const mine = [...document.querySelectorAll('.mine')];
const stored = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const store = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
mine.forEach(i => { i.value = stored('plopName'); i.oninput = () => { store('plopName', i.value); mine.forEach(o => { if (o !== i) o.value = i.value; }); sendName(); }; });
$('n1').value = stored('plopName'); $('n2').value = stored('plopName2');
const sendName = () => { if (ws?.readyState === 1) ws.send('name:' + clean(mine[0].value)); };
const nameOf = p => mode === 'local' ? clean($(p ? 'n2' : 'n1').value) || `Player ${p + 1}` : s.names?.[p] || (p === you ? 'You' : 'Friend');
const fresh = () => ({ phase: 'count', winner: null, size: [0, 0], ready: [false, false], online: [true, true] });
function show(id) { for (const x of ['home', 'lobby', 'names', 'play']) $(x).classList.toggle('on', x === id); }
// In online play your own stickman is always the first (big) side.
const seatOf = side => mode === 'online' ? (side ? 1 - you : you) : side;

function update(next) {
  const was = s?.phase;
  if (s) next.size.forEach((p, i) => { if (p > s.size[i]) pushed[i] = performance.now(); });
  s = next;
  if (s.phase !== was) since = performance.now();
  if (s.phase === 'lobby') {
    show('lobby');
    const other = 1 - you;
    const friend = s.names?.[other] || 'Your friend';
    $('status').textContent = !s.online[other] ? 'Send your friend the code.' : s.ready[you] ? `Waiting for ${friend}…` : s.ready[other] ? `${friend} is ready!` : `${friend} is here!`;
    $('ready').disabled = s.ready[you] || !s.online[other];
    return;
  }
  show('play');
  if (s.phase === 'count' && was !== 'count') {
    let n = 3;
    clearInterval(timer);
    $('banner').textContent = n;
    timer = setInterval(() => {
      if (--n > 0) $('banner').textContent = n;
      else {
        clearInterval(timer);
        if (mode === 'local') localRound();
      }
    }, 1000);
  }
  if (s.phase === 'race' && was !== 'race') { clearInterval(timer); $('banner').textContent = 'GO!'; timer = setTimeout(() => $('banner').textContent = '', 700); }
  if (s.phase === 'out') { clearTimeout(timer); $('banner').textContent = ''; }
  if (s.phase === 'over') {
    clearInterval(timer);
    $('banner').textContent = s.winner < 0 ? 'TIE!' : `${nameOf(s.winner)} WINS!`;
  }
  $('after').style.display = s.phase === 'over' ? 'flex' : 'none';
  $('play').classList.toggle('over', s.phase === 'over');
  $('play').classList.toggle('racing', s.phase === 'race' || s.phase === 'out');
  $('again').textContent = mode === 'online' && s.ready[you] ? 'Waiting…' : mode === 'online' && s.ready[1 - you] ? 'Friend wants a rematch!' : 'Rematch';
  sides.forEach((el, side) => {
    const p = seatOf(side);
    el.querySelector('.name').textContent = `${nameOf(p)} · size ${s.size[p]}`;
  });
}

function push(side) {
  if (s?.phase !== 'race') return;
  if (mode === 'online') { if (side === 0 && ws?.readyState === 1) ws.send('tap'); return; }
  const size = [...s.size], now = performance.now(), r = recent[side];
  while (r.length && now - r[0] > 1000) r.shift();
  if (r.length >= 20) return;
  r.push(now);
  size[side]++;
  update({ ...s, size });
}
const recent = [[], []];
function localRound() {
  update({ ...s, phase: 'race' });
  later = setTimeout(() => {
    update({ ...s, phase: 'out' });
    later = setTimeout(() => {
      const [a, b] = s.size;
      update({ ...s, phase: 'over', winner: a === b ? -1 : a > b ? 0 : 1 });
    }, outMs(Math.max(a0(0), a0(1))) + 500);
  }, ROUND);
}
const a0 = i => s.size[i];
// The whole screen is the button. Online, both halves count for you; same screen, each half is one player.
sides.forEach((el, side) => {
  el.onpointerdown = e => { e.preventDefault(); el.classList.add('down'); push(mode === 'online' ? 0 : side); };
  el.onpointerup = el.onpointercancel = el.onpointerleave = () => el.classList.remove('down');
});
addEventListener('keydown', e => {
  if (e.repeat || e.target.tagName === 'INPUT' || !$('play').classList.contains('on')) return;
  const k = e.key.toLowerCase();
  if (mode === 'local') { if (k === 'a') push(0); if (k === 'l') push(1); }
  else if (k === ' ' || k === 'a' || k === 'l') { e.preventDefault(); push(0); }
});

function start(m) { mode = m; s = null; $('play').className = 'on ' + m; $('play').classList.remove('on'); $('banner').textContent = ''; $('after').style.display = 'none'; }
$('back').onclick = () => show('home');
$('local').onclick = () => show('names');
$('go').onclick = () => { store('plopName', $('n1').value); store('plopName2', $('n2').value); mine.forEach(i => i.value = $('n1').value); document.activeElement?.blur(); start('local'); (clearTimeout(later), clearInterval(timer), s = null, update(fresh())); };
$('again').onclick = () => { if (mode === 'local') (clearTimeout(later), clearInterval(timer), s = null, update(fresh())); else ws?.send('ready'); };
$('ready').onclick = () => ws?.send('ready');

function connect() {
  clearTimeout(retry);
  if (!code) return;
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); }
  ws = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/ws?room=${code}&token=${token}`);
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'error') return leave(m.msg);
    if (m.t === 'hello') { you = m.you; sendName(); }
    else update(m);
  };
  ws.onclose = e => {
    if (e.code === 4001) return leave('This room was opened somewhere else.');
    $('status').textContent = 'Reconnecting…';
    retry = setTimeout(connect, 1000);
  };
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && code && ws?.readyState !== 1) connect(); });
function enter(c) {
  start('online'); code = c;
  $('code').textContent = c; $('status').textContent = 'Connecting…'; $('ready').disabled = true; $('err').textContent = '';
  show('lobby'); connect();
}
function leave(msg = '') {
  code = null; mode = null; s = null; clearTimeout(retry); clearTimeout(later); clearInterval(timer);
  if (ws) { ws.onclose = ws.onmessage = null; ws.close(); }
  $('err').textContent = msg; show('home');
}
$('leave').onclick = $('quit').onclick = () => leave();
$('create').onclick = async () => {
  $('err').textContent = 'Creating…';
  try { const r = await fetch(`${SERVER}/api/new`, { method: 'POST' }); if (!r.ok) throw 0; enter((await r.json()).code); }
  catch { $('err').textContent = 'Could not create a room. Try again.'; }
};
const join = () => { const c = $('codein').value.trim().toUpperCase(); if (/^[A-Z]{4}$/.test(c)) { $('codein').blur(); enter(c); } else $('err').textContent = 'Codes are 4 letters.'; };
$('join').onclick = join;
$('codein').onkeydown = e => { if (e.key === 'Enter') join(); };
$('share').onclick = async () => {
  const url = `${location.origin}${location.pathname}?room=${code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Plop Race', text: `Race me. Room code ${code}`, url });
    else { await navigator.clipboard.writeText(url); $('share').textContent = 'Link copied'; }
  } catch {}
};

// Stickman on a toilet, side view with a see-through bowl.
function draw(c, size, out, won, lost, idle, t) {
  const strain = idle < 250 || (out > 0 && out < 1);
  const done = out >= 1;
  c.clearRect(0, 0, 360, 360);
  c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#222'; c.lineWidth = 6;
  const path = (pts, close) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (close) c.closePath(); };
  const shape = (pts, fill) => { path(pts, true); c.fillStyle = fill; c.fill(); c.stroke(); };
  const dot = (x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill(); };
  shape([[55, 80], [110, 80], [110, 220], [55, 220]], '#fff');                       // tank
  shape([[105, 215], [265, 215], [240, 290], [205, 305], [215, 345], [125, 345], [130, 300]], '#fff'); // bowl
  shape([[130, 265], [248, 265], [236, 288], [200, 300], [140, 290]], '#9ddcf5');    // water
  const j = strain && !done ? Math.sin(t * 90) * 3 : 0;
  c.save(); c.translate(j, done ? -34 : 0);
  path([[160, 205], [175, 115]]); c.stroke();                                         // back
  path([[162, 205], [255, 195], [265, 335]]); c.stroke(); path([[265, 335], [292, 335]]); c.stroke();
  if (done && !lost) { path([[130, 90], [173, 135], [220, 85]]); c.stroke(); }
  else { path([[173, 135], [215, 170], [250, 190]]); c.stroke(); }
  dot(180, 80, 36, strain && !done ? '#ffb3a0' : '#fff'); c.stroke();
  c.lineWidth = 4;
  if (done && !lost) { path([[182, 70], [190, 62], [198, 70]]); c.stroke(); c.beginPath(); c.arc(192, 90, 12, 0, 3.14); c.stroke(); }
  else if (strain) { path([[180, 66], [192, 74], [180, 80]]); c.stroke(); path([[214, 66], [202, 74], [214, 80]]); c.stroke(); path([[180, 96], [188, 90], [196, 97], [204, 90]]); c.stroke(); }
  else { dot(188, 72, 4, '#222'); dot(207, 72, 4, '#222'); path(lost ? [[184, 100], [196, 92], [208, 100]] : [[186, 95], [206, 95]]); c.stroke(); }
  if (size > 30 && !done) for (let i = 0; i < 2; i++) dot(132 - i * 14, 55 + ((t * 70 + i * 30) % 45), 6, '#4db8ff');
  c.restore();
  // The poop: grows with every tap, then slides out and drops into the bowl.
  if (size > 0) {
    const full = 0.3 + size / 90;
    const k = out > 0 ? full : full * 0.6;
    c.save();
    c.translate(168 + j, done ? 300 - 40 * k : 212 + out * 30);
    c.scale(k, k); c.lineWidth = 5 / k;
    for (const [y, rx] of [[34, 30], [18, 22], [4, 13]]) { c.beginPath(); c.ellipse(0, y, rx, 12, 0, 0, 7); c.fillStyle = '#8a5a2b'; c.fill(); c.stroke(); }
    c.restore();
    if (done) { for (const [x, y] of [[-60, -16], [-42, -38], [48, -36], [68, -12]]) dot(172 + x, 262 + y, 7, '#4db8ff'); c.fillStyle = '#6b3f1d'; c.font = '900 40px sans-serif'; c.fillText('PLOP!', 232, 140); }
  }
}
function frame(ms) {
  requestAnimationFrame(frame);
  if (!s || !$('play').classList.contains('on')) return;
  sides.forEach((el, side) => {
    const p = seatOf(side);
    const out = s.phase === 'over' ? 1 : s.phase === 'out' ? Math.min(1, (ms - since) / outMs(s.size[p])) : 0;
    draw(el.querySelector('canvas').getContext('2d'), s.size[p], out, s.winner === p, s.winner === 1 - p, ms - pushed[p], ms / 1000);
    el.querySelector('.bar i').style.width = (s.phase === 'race' ? Math.max(0, 1 - (ms - since) / ROUND) : s.phase === 'count' ? 1 : 0) * 100 + '%';
  });
}
requestAnimationFrame(frame);

const invited = new URLSearchParams(location.search).get('room');
if (invited) { history.replaceState(null, '', location.pathname); enter(invited.toUpperCase().slice(0, 4)); }
