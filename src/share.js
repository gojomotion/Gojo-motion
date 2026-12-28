// Share codes: a layer's look and motion (effects, keyframes, transform, blending) as a line of text. No media inside.
import { uid, TRANSFORM } from './model.js';
import { EFFECTS, upgradeEffect } from './effects.js';

const PREFIX = 'GOJO1:';
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function toCode(style) {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(style)), new CompressionStream('deflate-raw'));
  return PREFIX + btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
}
/** Reads a code somebody sent. Only known settings and effects are taken from it. */
export async function fromCode(text) {
  try {
    const clean = text.replace(/\s/g, '').replace(/^https?:[^#]*#c=/i, ''); // a whole share link works too
    if (!clean.startsWith(PREFIX)) throw 0;
    const bytes = Uint8Array.from(atob(clean.slice(PREFIX.length)), c => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'))));
    const style = { props: Object.fromEntries(TRANSFORM.map(d => [d.key, data.props?.[d.key] ?? d.def])),
      effects: (data.effects ?? []).filter(fx => Object.hasOwn(EFFECTS, fx.type)).map(upgradeEffect).map(fx => ({ id: uid(), type: fx.type, on: fx.on !== false,
        params: Object.fromEntries(EFFECTS[fx.type].params.map(p => [p.key, fx.params?.[p.key] ?? p.def])) })) };
    for (const key of ['blend', 'edge']) if (typeof data[key] === 'string') style[key] = data[key];
    return style;
  } catch { throw new Error('That is not a Gojo Motion share code. Copy the whole thing and try again.'); }
}
