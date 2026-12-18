// Zeichnet das Raster als SVG. Alle Werte sind Zahlen aus dem eigenen Generator.
import type { Puzzle } from './types.ts';
import { orthogonal } from './layout.ts';

const U = 60, PAD = 3;
export interface View { p: Puzzle; v: number[]; notes: number[]; sel: number; sees: Uint8Array; showErrors: boolean; /** Zeile, Spalte und Gebiet des gewählten Felds tönen */ guide: boolean; fresh: number; /** noch nicht bewertetes Feld */ open: number }

/** Färbt Nachbargebiete unterschiedlich, damit unregelmäßige Formen gut lesbar sind. */
function tints(p: Puzzle): number[] {
  const n = p.size, adj = Array.from({ length: n }, () => new Set<number>());
  p.regions.forEach((a, i) => orthogonal(i, n).forEach(x => { if (p.regions[x] !== a) adj[a].add(p.regions[x]); }));
  const col = new Array<number>(n).fill(0);
  const go = (k: number): boolean => {
    if (k === n) return true;
    for (let c = 1; c <= 4; c++) if (![...adj[k]].some(a => col[a] === c)) {
      col[k] = c;
      if (go(k + 1)) return true;
    }
    col[k] = 0;
    return false;
  };
  go(0);
  return col;
}

function cagePath(cells: number[], n: number): string {
  const inC = new Set(cells), q = 4.5;
  const has = (r: number, c: number) => r >= 0 && c >= 0 && r < n && c < n && inC.has(r * n + c);
  let d = '';
  for (const i of cells) {
    const r = Math.floor(i / n), c = i % n, x = c * U, y = r * U, X = x + U, Y = y + U;
    const u = has(r - 1, c), b = has(r + 1, c), l = has(r, c - 1), k = has(r, c + 1);
    const s = (side: boolean, diag: boolean, edge: number, dir: number) => (side ? (diag ? edge - dir * q : edge) : edge + dir * q);
    if (!u) d += `M${s(l, has(r - 1, c - 1), x, 1)} ${y + q}H${s(k, has(r - 1, c + 1), X, -1)}`;
    if (!b) d += `M${s(l, has(r + 1, c - 1), x, 1)} ${Y - q}H${s(k, has(r + 1, c + 1), X, -1)}`;
    if (!l) d += `M${x + q} ${s(u, has(r - 1, c - 1), y, 1)}V${s(b, has(r + 1, c - 1), Y, -1)}`;
    if (!k) d += `M${X - q} ${s(u, has(r - 1, c + 1), y, 1)}V${s(b, has(r + 1, c + 1), Y, -1)}`;
  }
  return d;
}

let cached: Puzzle | null = null, tint: number[] = [], over = '';

function overlay(p: Puzzle): string {
  const n = p.size, L = n * U;
  let thin = '', thick = `M0 0H${L}V${L}H0Z`;
  for (let k = 1; k < n; k++) thin += `M${k * U} 0V${L}M0 ${k * U}H${L}`;
  for (let i = 0; i < n * n; i++) {
    const r = Math.floor(i / n), c = i % n;
    if (c < n - 1 && p.regions[i] !== p.regions[i + 1]) thick += `M${(c + 1) * U} ${r * U}v${U}`;
    if (r < n - 1 && p.regions[i] !== p.regions[i + n]) thick += `M${c * U} ${(r + 1) * U}h${U}`;
  }
  let s = `<path class="thin" d="${thin}"/>`;
  for (const c of p.cages) s += `<path class="cage" d="${cagePath(c.cells, n)}"/>`;
  s += `<path class="thick" d="${thick}"/>`;
  for (const c of p.cages) s += `<text class="sum" x="${(c.cells[0] % n) * U + 7.5}" y="${Math.floor(c.cells[0] / n) * U + 18}">${c.sum}</text>`;
  for (const d of p.dots ?? []) {
    const side = d.b === d.a + 1, x = (d.a % n) * U + (side ? U : U / 2), y = Math.floor(d.a / n) * U + (side ? U / 2 : U);
    s += `<circle class="dot ${d.type === 1 ? 'w' : 'b'}" cx="${x}" cy="${y}" r="6.5"/>`;
  }
  return s;
}

export function draw(svg: SVGSVGElement, g: View) {
  const { p, v, notes, sel } = g, n = p.size, L = n * U;
  if (cached !== p) {
    cached = p; tint = tints(p); over = overlay(p);
    svg.setAttribute('viewBox', `${-PAD} ${-PAD} ${L + 2 * PAD} ${L + 2 * PAD}`);
  }
  const digit = sel >= 0 ? v[sel] : 0, killer = p.mode === 'killer';
  const cols = n <= 4 ? 2 : n <= 9 ? 3 : 4, rows = Math.ceil(n / cols), top = killer ? 19 : 6, h = (U - top - 5) / rows, w = (U - 12) / cols;
  const fs = Math.min(h * 1.02, n > 9 ? 13.5 : 16);
  let back = '', text = '';
  for (let i = 0; i < n * n; i++) {
    const x = (i % n) * U, y = Math.floor(i / n) * U;
    const fill = i === sel ? 'sel' : digit && v[i] === digit ? 'same' : 'tint' + tint[p.regions[i]];
    const box = `<rect x="${x}" y="${y}" width="${U}" height="${U}" style="fill:var(--`;
    back += `${box}${fill})"/>`;
    // Durchsichtiger Schleier statt eigener Farbe: die Gebietsfarbe bleibt erkennbar.
    if (fill[0] === 't' && g.guide && sel >= 0 && g.sees[sel * n * n + i]) back += `${box}peer)"/>`;
    if (v[i]) {
      const bad = g.showErrors && i !== g.open && v[i] !== p.solution[i], cy = y + U / 2 + (killer ? 4 : 0);
      text += `<text class="${p.givens[i] ? 'given' : bad ? 'wrong' : 'mine'}${i === g.fresh ? ' pop' : ''}" x="${x + U / 2}" y="${cy + 13}" font-size="${v[i] > 9 ? 33 : 38}">${v[i]}</text>`;
      if (bad) text += `<path class="slash" d="M${x + 14} ${cy + 16}L${x + U - 14} ${cy - 16}"/>`;
    } else for (let d = 1; d <= n; d++) if (notes[i] & (1 << (d - 1))) {
      const k = d - 1;
      text += `<text class="note${d === digit ? ' hot' : ''}" font-size="${d > 9 ? fs * 0.8 : fs}" x="${x + 6 + w * ((k % cols) + 0.5)}" y="${y + top + h * (Math.floor(k / cols) + 0.5) + fs * 0.36}">${d}</text>`;
    }
  }
  const ring = sel >= 0 ? `<rect class="ring" x="${(sel % n) * U + 2}" y="${Math.floor(sel / n) * U + 2}" width="${U - 4}" height="${U - 4}" rx="3"/>` : '';
  svg.innerHTML = back + over + ring + text;
}

export function cellAt(svg: SVGSVGElement, n: number, e: PointerEvent): number {
  const b = svg.getBoundingClientRect(), L = n * U, k = (L + 2 * PAD) / b.width;
  const c = Math.floor(((e.clientX - b.left) * k - PAD) / U), r = Math.floor(((e.clientY - b.top) * k - PAD) / U);
  return r < 0 || c < 0 || r >= n || c >= n ? -1 : r * n + c;
}
