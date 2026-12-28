// Dark (the default) or light. The choice is kept on this device and applied before anything is drawn.
const KEY = 'gojo-motion-theme';
const stored = () => { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };
function apply(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'light' ? '#f3f4f9' : '#0b0d12');
}
apply(stored());

export function chooseTheme() {
  const box = Object.assign(document.createElement('dialog'), { className: 'popup langpick themepick' });
  const title = Object.assign(document.createElement('h3'), { textContent: 'Settings' });
  const choices = [['dark', 'Dark mode'], ['light', 'Light mode']].map(([id, label]) => {
    const b = Object.assign(document.createElement('button'), { textContent: label, onclick: () => {
      try { localStorage.setItem(KEY, id); } catch {}
      apply(id); paint();
    } });
    b.dataset.theme = id;
    return b;
  });
  const paint = () => choices.forEach(b => { const on = b.dataset.theme === stored(); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  box.append(title, ...choices, Object.assign(document.createElement('button'), { className: 'x', textContent: '✕', 'ariaLabel': 'Close', onclick: () => box.close() }));
  box.onclose = () => box.remove();
  box.onkeydown = e => e.stopPropagation();
  paint(); document.body.append(box); box.showModal();
}
