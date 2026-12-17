// Zeichnet das App-Symbol als PNG, ohne Zusatzpakete. Randlos, weil die Systeme die Ecken selbst abrunden.
import { crc32, deflateSync } from 'node:zlib';

type RGB = [number, number, number];
const BLUE: RGB = [43, 63, 158], WHITE: RGB = [255, 255, 255], RED: RGB = [226, 71, 43], INK: RGB = [20, 26, 58];

/** Farbe an der Stelle x, y im Einheitsquadrat */
function at(x: number, y: number): RGB {
  const a = 0.2, w = 0.6, line = 0.011, u = (x - a) / w * 4, v = (y - a) / w * 4;
  const near = (q: number) => Math.abs(q - Math.round(q)) * w / 4 < line;
  const inside = u > -line * 4 / w && u < 4 + line * 4 / w && v > -line * 4 / w && v < 4 + line * 4 / w;
  if (!inside) return BLUE;
  if (near(u) || near(v)) return INK;
  const c = Math.floor(u), r = Math.floor(v);
  return (c === 2 && r < 2) || (c === 3 && r === 1) ? RED : WHITE;
}

export function icon(size: number): Buffer {
  const k = 4, raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0, p = 0; y < size; y++) {
    raw[p++] = 0;
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) at((x + (i + 0.5) / k) / size, (y + (j + 0.5) / k) / size).forEach((c, q) => { sum[q] += c; });
      for (const c of sum) raw[p++] = Math.round(c / (k * k));
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
