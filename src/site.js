// The public home of Gojo Motion (GitHub Pages). Update notices and share links point here; change it in one place.
import { h } from './inspector.js';

export const SITE = 'https://goojomotion.github.io/';

/** A share code as a link that opens the web app with the code ready to apply. */
export const shareLink = code => `${SITE}app/#c=${code}`;
export const linkedCode = () => /^#c=(GOJO1:.+)$/.exec(decodeURIComponent(location.hash))?.[1] ?? '';

const newer = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;
/** Quietly asks the site for the latest version; offline or unpublished just means no notice. */
export async function updateNotice() {
  try {
    const { version } = await (await fetch(`${SITE}version.json`, { cache: 'no-store' })).json();
    if (typeof version === 'string' && /^[\d.]+$/.test(version) && newer(version, __VERSION__))
      return h('a', { class: 'update', href: SITE, target: '_blank', rel: 'noopener' }, `Gojo Motion ${version} is out. Get the update`);
  } catch { /* no notice */ }
  return null;
}
