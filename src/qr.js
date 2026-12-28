// QR codes: drawing one, and reading one from a photo.
import qrcode from 'qrcode-generator';
import jsQR from 'jsqr';
import { h } from './inspector.js';

export function qrFor(text, label) {
  try {
    const qr = qrcode(0, 'L'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), cell = Math.max(2, Math.floor(300 / (n + 8))), size = (n + 8) * cell;
    const canvas = h('canvas', { width: size, height: size, class: 'qr', 'aria-label': label }), g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + 4) * cell, (y + 4) * cell, cell, cell);
    return canvas;
  } catch { return h('p', { class: 'hint' }, 'This one is too long for a QR code. Send the link or code instead.'); }
}

/** The text of the QR code in a picture, or '' if none can be read. */
export async function readQr(file) {
  const image = await createImageBitmap(file);
  // A photo of a monitor is noisy and the code is often small: try the whole picture, then tighter middles,
  // at several sizes (shrinking smooths the screen's pixel grid), softened and in hard black and white.
  for (const part of [1, 0.7, 0.45]) for (const side of [1200, 900, 700, 500, 350]) for (const look of ['none', 'grayscale(1) contrast(2)', 'blur(1px) contrast(1.6)']) {
    const sw = image.width * part, sh = image.height * part, k = Math.min(1, side / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), ht = Math.max(1, Math.round(sh * k));
    const g = Object.assign(document.createElement('canvas'), { width: w, height: ht }).getContext('2d', { willReadFrequently: true });
    g.filter = look;
    g.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, 0, 0, w, ht);
    const found = jsQR(g.getImageData(0, 0, w, ht).data, w, ht);
    if (found) return found.data;
  }
  return '';
}
