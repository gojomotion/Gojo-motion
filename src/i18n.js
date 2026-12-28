// Languages. English is the source text; each file in lang/ maps English to one language. To add a language, drop in
// another file and list it below. Text is translated as it appears on screen, so the rest of the code stays in English.
import es from './lang/es.json';
import pt from './lang/pt.json';
import ja from './lang/ja.json';

export const LANGUAGES = { en: ['English', {}], es: ['Español', es], pt: ['Português', pt], ja: ['日本語', ja] };
const KEY = 'gojo-motion-lang';
export const storedLang = () => { try { return localStorage.getItem(KEY); } catch { return 'en'; } };
const lang = LANGUAGES[storedLang()] ? storedLang() : 'en';
const table = LANGUAGES[lang][1];
/** For text that never reaches the page as text: prompt() and confirm(). */
export const tr = s => table[s] ?? s;

export function setLang(code) {
  try { localStorage.setItem(KEY, code); } catch { return; }
  location.reload(); // simplest way for every screen to start over in the new language
}

const ATTRS = ['title', 'aria-label', 'placeholder'];
const skip = el => el?.closest?.('textarea, [translate="no"], script, style');
function textNode(node) {
  const raw = node.nodeValue, text = raw.trim(), to = text && table[text];
  if (!to || skip(node.parentElement)) return;
  const el = node.parentElement;
  if (el?.tagName === 'OPTION' && !el.hasAttribute('value')) el.setAttribute('value', el.textContent); // its meaning must not change
  node.nodeValue = raw.replace(text, to);
}
function element(el) {
  if (skip(el)) return;
  for (const a of ATTRS) { const to = table[el.getAttribute(a)]; if (to) el.setAttribute(a, to); }
}
function walk(root) {
  if (root.nodeType === Node.TEXT_NODE) return textNode(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  element(root);
  for (const child of root.childNodes) walk(child);
}

export function startTranslating() {
  document.documentElement.lang = lang;
  if (lang === 'en') return;
  walk(document.body);
  new MutationObserver(changes => {
    for (const c of changes) {
      if (c.type === 'childList') c.addedNodes.forEach(walk);
      else if (c.type === 'characterData') textNode(c.target);
      else element(c.target);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/** A popup with the languages in their own names. `first` = no way past it but choosing. */
export function chooseLanguage({ first = false } = {}) {
  let picked = storedLang() ?? (LANGUAGES[navigator.language.slice(0, 2)] ? navigator.language.slice(0, 2) : 'en');
  const box = Object.assign(document.createElement('dialog'), { className: 'popup langpick' });
  box.setAttribute('translate', 'no'); // it speaks whichever language is highlighted
  const title = document.createElement('h3'), confirm = Object.assign(document.createElement('button'), { className: 'primary', id: 'lang-confirm' });
  const choices = Object.entries(LANGUAGES).map(([code, [name]]) => {
    const b = Object.assign(document.createElement('button'), { textContent: name, onclick: () => { picked = code; paint(); } });
    b.dataset.lang = code;
    return b;
  });
  const paint = () => {
    const words = LANGUAGES[picked][1];
    title.textContent = words['Choose your language'] ?? 'Choose your language';
    confirm.textContent = words['Confirm language'] ?? 'Confirm language';
    choices.forEach(b => b.classList.toggle('on', b.dataset.lang === picked));
  };
  confirm.onclick = () => setLang(picked);
  box.append(title, ...choices, confirm);
  if (!first) box.append(Object.assign(document.createElement('button'), { className: 'x', textContent: '✕', onclick: () => box.close() }));
  box.oncancel = e => { if (first) e.preventDefault(); };
  box.onclose = () => { if (first && !storedLang()) box.showModal(); else box.remove(); };
  box.onkeydown = e => e.stopPropagation();
  paint(); document.body.append(box); box.showModal();
}
