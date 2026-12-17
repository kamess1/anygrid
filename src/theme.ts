// Hintergründe: Farben stehen in style.css unter [data-color], Muster entstehen hier als SVG-Kacheln.
export const COLORS = { indigo: 'Indigo', petrol: 'Petrol', wald: 'Wald', pflaume: 'Pflaume', schiefer: 'Schiefer', papier: 'Papier', weiss: 'Weiß', schwarz: 'Schwarz' };
export const PATTERNS = { wellen: 'Wellen', sterne: 'Sterne', ringe: 'Ringe', waben: 'Waben', karo: 'Karo', punkte: 'Punkte', zacken: 'Zacken', ohne: 'Ohne' };
export type Color = keyof typeof COLORS;
export type Pattern = keyof typeof PATTERNS;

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

const TILES: Record<Pattern, [number, number, string] | null> = {
  wellen: [80, 40, [38, 27, 16, 5].map(r => circles(r, [40, 40])).join('')],
  sterne: [48, 84, stars()],
  ringe: [48, 48, circles(24, [0, 0], [48, 0], [0, 48], [48, 48], [24, 24])],
  waben: [28, 48, '<path d="M14 0V8L0 16V32L14 40V48M14 8L28 16V32L14 40"/>'],
  karo: [48, 48, '<path fill="#000" stroke="none" d="M0 0H24V24H0zM24 24H48V48H24z"/>'],
  punkte: [28, 28, `<g fill="#000" stroke="none">${circles(3.2, [7, 7], [21, 21])}</g>`],
  zacken: [40, 20, '<path d="M-2 17L20 3L42 17" stroke-width="3"/>'],
  ohne: null,
};

/** Setzt das Muster als Maske; gefärbt wird es mit der Textfarbe des Hintergrunds. */
export function applyPattern(el: HTMLElement, p: Pattern) {
  const t = TILES[p];
  el.style.setProperty('--pattern', t
    ? `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${t[0]}" height="${t[1]}" fill="none" stroke="#000" stroke-width="1.6">${t[2]}</svg>`)}")`
    : 'linear-gradient(transparent,transparent)');
  el.style.setProperty('--tile', t ? `${t[0]}px ${t[1]}px` : 'auto');
}
