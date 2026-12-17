// Hintergründe: Farben stehen in style.css unter [data-color], Muster entstehen hier als SVG-Kacheln.
export const COLORS = ['indigo', 'petrol', 'wald', 'pflaume', 'schiefer', 'papier', 'weiss', 'schwarz',
  'kirsche', 'minze', 'kupfer', 'galaxie', 'polarlicht', 'sonnenuntergang'] as const;
export const PATTERNS = ['wellen', 'sterne', 'ringe', 'waben', 'karo', 'punkte', 'zacken', 'ohne',
  'kreuze', 'pfeile', 'wirbel', 'blueten', 'ziffern', 'faecher'] as const;
export type Color = (typeof COLORS)[number];
export type Pattern = (typeof PATTERNS)[number];

/** Asanoha: gleichseitige Dreiecke, deren Ecken mit dem Schwerpunkt verbunden sind */
function stars(): string {
  const a = 48, h = 42;
  let d = '';
  for (const flip of [false, true]) {
    const tri = (...p: [number, number][]) => {
      const q = p.map(([x, y]) => [x, flip ? 2 * h - y : y]);
      const cx = (q[0][0] + q[1][0] + q[2][0]) / 3, cy = (q[0][1] + q[1][1] + q[2][1]) / 3;
      d += `M${q.map(c => c.join(' ')).join('L')}Z` + q.map(c => `M${c.join(' ')}L${cx} ${cy}`).join('');
    };
    for (let i = -1; i < 2; i++) {
      const x = i * a;
      tri([x + a / 2, 0], [x, h], [x + a, h]);
      tri([x + a / 2, 0], [x + a * 1.5, 0], [x + a, h]);
    }
  }
  return `<path d="${d}"/>`;
}
const circles = (r: number, ...at: [number, number][]) => at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');

const FILL = 'fill="#000" stroke="none"';
const spiral = (x: number, y: number, dir: number) => {
  let d = '';
  for (let k = 0; k <= 60; k++) { const a = k / 60 * Math.PI * 5, q = 1 + a * 0.95; d += `${k ? 'L' : 'M'}${(x + dir * q * Math.cos(a)).toFixed(1)} ${(y + q * Math.sin(a)).toFixed(1)}`; }
  return `<path stroke-width="2" d="${d}"/>`;
};
const flower = (x: number, y: number, turn: number) => `<g transform="translate(${x} ${y}) rotate(${turn})">${[0, 72, 144, 216, 288].map(a => `<path transform="rotate(${a})" d="M0 -2C-6 -6 -5 -13 -1.500 -14L0 -12L1.500 -14C5 -13 6 -6 0 -2Z"/>`).join('')}</g>`;
const fan = (x: number, y: number, turn: number) => {
  const at = (q: number, a: number) => `${(q * Math.cos(a)).toFixed(1)} ${(q * Math.sin(a)).toFixed(1)}`, from = -Math.PI * 0.9, to = -Math.PI * 0.1;
  const ribs = Array.from({ length: 8 }, (_, k) => { const a = from + (to - from) * k / 7; return `M0 0L${at(26, a)}`; }).join('');
  return `<path transform="translate(${x} ${y}) rotate(${turn})" d="${ribs}M${at(26, from)}A26 26 0 0 1 ${at(26, to)}M${at(11, from)}A11 11 0 0 1 ${at(11, to)}"/>`;
};
const digits = ([[14, 22, -12, 3], [50, 18, 10, 7], [32, 46, 6, 9], [10, 64, 14, 5], [58, 60, -8, 1]] as const)
  .map(([x, y, a, d]) => `<text x="${x}" y="${y}" transform="rotate(${a} ${x} ${y})">${d}</text>`).join('');

const TILES: Record<Pattern, [number, number, string] | null> = {
  wellen: [80, 40, [38, 27, 16, 5].map(r => circles(r, [40, 40])).join('')],
  sterne: [48, 84, stars()],
  ringe: [48, 48, circles(24, [0, 0], [48, 0], [0, 48], [48, 48], [24, 24])],
  waben: [28, 48, '<path d="M14 0V8L0 16V32L14 40V48M14 8L28 16V32L14 40"/>'],
  karo: [48, 48, '<path fill="#000" stroke="none" d="M0 0H24V24H0zM24 24H48V48H24z"/>'],
  punkte: [28, 28, `<g fill="#000" stroke="none">${circles(3.2, [7, 7], [21, 21])}</g>`],
  zacken: [40, 20, '<path d="M-2 17L20 3L42 17" stroke-width="3"/>'],
  ohne: null,
  kreuze: [32, 32, '<path stroke-width="3" stroke-linecap="round" d="M8 3V13M3 8H13M24 19V29M19 24H29"/>'],
  pfeile: [40, 48, `<path ${FILL} d="M0 0L10 10L20 0V24L10 34L0 24ZM20 24L30 34L40 24V48L30 58L20 48ZM20 0L30 10L40 0Z"/>`],
  wirbel: [72, 72, spiral(18, 18, 1) + spiral(54, 54, -1)],
  blueten: [64, 64, flower(17, 18, 0) + flower(48, 48, 30)],
  ziffern: [72, 72, `<g ${FILL} font-family="Arial,sans-serif" font-weight="700" font-size="20" text-anchor="middle">${digits}</g>`],
  faecher: [96, 80, fan(26, 32, -14) + fan(72, 72, 12)],
};

/** Setzt das Muster als Maske; gefärbt wird es mit der Textfarbe des Hintergrunds. */
export function applyPattern(el: HTMLElement, p: Pattern) {
  const t = TILES[p];
  el.style.setProperty('--pattern', t
    ? `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${t[0]}" height="${t[1]}" fill="none" stroke="#000" stroke-width="1.6">${t[2]}</svg>`)}")`
    : 'linear-gradient(transparent,transparent)');
  el.style.setProperty('--tile', t ? `${t[0]}px ${t[1]}px` : 'auto');
}
