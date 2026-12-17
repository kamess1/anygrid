// Prüft erzeugte Rätsel mit einem eigenständigen Backtracking-Löser,
// der keinen Code mit src/logic.ts teilt.
import { generate, maxLevel } from '../src/generate.ts';
import { nextStep, Topology } from '../src/logic.ts';
import type { Level, Mode, Puzzle } from '../src/types.ts';

function countSolutions(p: Puzzle, cap: number): number | null {
  const n = p.size, v = p.givens.slice(), row = Array(n).fill(0), col = Array(n).fill(0), reg = Array(n).fill(0);
  const cageOf = Array(n * n).fill(null), dot = new Map<string, number>();
  p.cages.forEach(c => c.cells.forEach(x => (cageOf[x] = c)));
  p.dots?.forEach(d => { dot.set(d.a + ',' + d.b, d.type); dot.set(d.b + ',' + d.a, d.type); });
  const ok = (i: number, d: number) => {
    const r = Math.floor(i / n), c = i % n, b = 1 << d;
    if ((row[r] | col[c] | reg[p.regions[i]]) & b) return false;
    const cage = cageOf[i];
    if (cage) {
      let sum = d, open = 0; const used = new Set([d]);
      for (const x of cage.cells) if (x !== i) { if (!v[x]) open++; else { if (used.has(v[x])) return false; used.add(v[x]); sum += v[x]; } }
      let lo = 0, hi = 0;
      for (let q = 1, k = open; k; q++) if (!used.has(q)) { lo += q; k--; if (q > n) return false; }
      for (let q = n, k = open; k; q--) if (!used.has(q)) { hi += q; k--; }
      if (sum + lo > cage.sum || sum + hi < cage.sum) return false;
    }
    if (p.dots) for (const x of [r ? i - n : -1, r < n - 1 ? i + n : -1, c ? i - 1 : -1, c < n - 1 ? i + 1 : -1]) {
      if (x < 0 || !v[x]) continue;
      const t = dot.get(i + ',' + x) ?? 0, w = Math.abs(v[x] - d) === 1, k = v[x] === 2 * d || d === 2 * v[x];
      if (t === 1 ? !w : t === 2 ? !k : w || k) return false;
    }
    return true;
  };
  const mark = (i: number, d: number) => { const b = 1 << d; row[Math.floor(i / n)] ^= b; col[i % n] ^= b; reg[p.regions[i]] ^= b; };
  v.forEach((d, i) => d && mark(i, d));
  let nodes = 0, found = 0;
  const rec = (): boolean => {
    if (++nodes > cap) return false;
    let at = -1, opts: number[] = [], best = 99;
    for (let i = 0; i < n * n && best > 1; i++) if (!v[i]) {
      const o: number[] = [];
      for (let d = 1; d <= n; d++) if (ok(i, d)) o.push(d);
      if (o.length < best) { best = o.length; at = i; opts = o; }
    }
    if (at < 0) { if (v.some((d, i) => d !== p.solution[i])) wrong = true; return ++found < 2; }
    for (const d of opts) {
      v[at] = d; mark(at, d);
      const go = rec();
      mark(at, d); v[at] = 0;
      if (!go) return false;
    }
    return true;
  };
  let wrong = false;
  rec();
  if (wrong) return 99;
  return nodes > cap ? null : found;
}

const fail = (p: Puzzle, why: string) => { console.error('FEHLER', p.size, p.mode, p.level, why); process.exitCode = 1; };
let total = 0, unique = 0;
const open: Record<string, number> = {};
const runs = Number(process.argv[2] ?? 3);
for (const mode of ['classic', 'killer', 'kropki'] as Mode[]) for (let size = 4; size <= 12; size++)
  for (let level = 1; level <= maxLevel(size, mode); level++) for (let k = 0; k < runs; k++) {
    const p = generate({ size, mode, level: level as Level, seed: 1000 * k + size * 10 + level, tall: k % 2 === 1 });
    total++;
    if (p.tier !== level) fail(p, 'falsche Stufe ' + p.tier);
    const want = Array.from({ length: size }, (_, i) => i + 1).join();
    for (let h = 0; h < size; h++) for (const f of [(i: number) => Math.floor(i / size), (i: number) => i % size, (i: number) => p.regions[i]])
      if (p.solution.filter((_, i) => f(i) === h).sort((a, b) => a - b).join() !== want) fail(p, 'Haus ungültig');
    if (mode === 'killer') {
      const cells = p.cages.flatMap(c => c.cells);
      if (cells.length !== size * size || new Set(cells).size !== size * size) fail(p, 'Käfige decken das Raster nicht ab');
      for (const c of p.cages) if (c.cells.reduce((s, x) => s + p.solution[x], 0) !== c.sum || new Set(c.cells.map(x => p.solution[x])).size !== c.cells.length) fail(p, 'Käfig falsch');
    }
    const found = countSolutions(p, 400000);
    if (found === 1) unique++; else if (found === null) open[`${mode} ${size}`] = (open[`${mode} ${size}`] ?? 0) + 1; else fail(p, found + ' Lösungen');
    // Tipps führen Schritt für Schritt bis zur Lösung
    const t = new Topology(p), v = p.givens.slice();
    while (v.includes(0)) {
      const s = nextStep(t, v);
      if (!s || p.solution[s.cells[0]] !== s.digit) { fail(p, 'Tipp falsch oder fehlt'); break; }
      v[s.cells[0]] = s.digit;
    }
  }
console.log(`${total} Rätsel geprüft, ${unique} unabhängig als eindeutig bestätigt, Suchbudget erschöpft:`, open);
