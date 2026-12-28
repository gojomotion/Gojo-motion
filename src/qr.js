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
  for (const side of [1200, 800, 500]) {
    const k = Math.min(1, side / Math.max(image.width, image.height)), w = Math.round(image.width * k), ht = Math.round(image.height * k);
    const g = Object.assign(document.createElement('canvas'), { width: w, height: ht }).getContext('2d', { willReadFrequently: true });
    g.drawImage(image, 0, 0, w, ht);
    const found = jsQR(g.getImageData(0, 0, w, ht).data, w, ht);
    if (found) return found.data;
  }
  return '';
}
