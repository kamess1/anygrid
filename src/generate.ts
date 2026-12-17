import type { Cage, Dot, Layout, Level, Mode, Puzzle } from './types.ts';
import { blockShape, boxRegions, jigsawRegions, orthogonal, rng, shuffle, type Rng } from './layout.ts';
import { lowDigit, popcount, solve, State, Topology } from './logic.ts';

const clone = (s: State): State => {
  const c: State = Object.create(State.prototype);
  Object.assign(c, s, { cand: s.cand.slice(), val: s.val.slice() });
  return c;
};

/** Füllt ein leeres Raster zufällig; null, wenn das Suchbudget nicht reicht. */
function fill(t: Topology, r: Rng, budget: number): number[] | null {
  let nodes = 0;
  const rec = (s: State): State | null => {
    while (s.left && !s.bad) if (!s.nakedSingle(false) && !s.hiddenSingle(false) && !s.locked()) break;
    if (s.bad) return null;
    if (!s.left) return s;
    if (++nodes > budget) return null;
    let best = 99, at = -1, ties = 0;
    for (let i = 0; i < t.count; i++) {
      if (s.val[i]) continue;
      const k = popcount(s.cand[i]);
      if (k < best) { best = k; at = i; ties = 1; } else if (k === best && r() * ++ties < 1) at = i;
    }
    const ds: number[] = [];
    for (let m = s.cand[at]; m; m &= m - 1) ds.push(lowDigit(m));
    for (const d of shuffle(ds, r)) {
      const c = clone(s);
      c.set(at, d);
      const res = rec(c);
      if (res) return res;
      if (nodes > budget) return null;
    }
    return null;
  };
  const s = rec(new State(t, []));
  return s ? Array.from(s.val) : null;
}

export function makeGrid(n: number, r: Rng, tall = false): { regions: number[]; solution: number[] } {
  for (;;) {
    const regions = blockShape(n) ? boxRegions(n, tall) : jigsawRegions(n, r);
    const t = new Topology({ size: n, regions, cages: [], dots: null });
    for (let k = 0; k < 4; k++) {
      const solution = fill(t, r, n * 12);
      if (solution) return { regions, solution };
    }
  }
}

function makeCages(n: number, sol: number[], r: Rng, level: Level): Cage[] {
  const sizes = { 1: [2, 2, 3], 2: [2, 2, 3, 3], 3: [2, 3, 3, 4], 4: [2, 3, 4, 4, 5] }[level];
  const of = new Array<number>(n * n).fill(-1), cages: number[][] = [];
  for (const start of shuffle([...of.keys()], r)) {
    if (of[start] >= 0) continue;
    const want = Math.min(sizes[Math.floor(r() * sizes.length)], n - 1), cells = [start], id = cages.length;
    of[start] = id;
    while (cells.length < want) {
      const opts = cells.flatMap(c => orthogonal(c, n)).filter(x => of[x] < 0 && !cells.some(c => sol[c] === sol[x]));
      if (!opts.length) break;
      const x = opts[Math.floor(r() * opts.length)];
      of[x] = id; cells.push(x);
    }
    cages.push(cells);
  }
  // Einzelfelder möglichst an Nachbarkäfige anhängen
  for (let id = 0; id < cages.length; id++) {
    if (cages[id].length !== 1) continue;
    const c = cages[id][0];
    const to = orthogonal(c, n).map(x => of[x])
      .filter(k => k !== id && cages[k].length <= Math.max(3, level) && !cages[k].some(x => sol[x] === sol[c]))
      .sort((a, b) => cages[a].length - cages[b].length)[0];
    if (to === undefined) continue;
    cages[to].push(c); of[c] = to; cages[id] = [];
  }
  return cages.filter(c => c.length).map(cells => toCage(cells, sol));
}

const toCage = (cells: number[], sol: number[]): Cage =>
  ({ cells: [...cells].sort((a, b) => a - b), sum: cells.reduce((s, c) => s + sol[c], 0) });

function makeDots(n: number, sol: number[], r: Rng): Dot[] {
  const dots: Dot[] = [];
  for (let a = 0; a < n * n; a++) for (const b of orthogonal(a, n)) {
    if (b < a) continue;
    const x = Math.min(sol[a], sol[b]), y = Math.max(sol[a], sol[b]);
    const white = y - x === 1, black = y === 2 * x;
    if (white || black) dots.push({ a, b, type: white && black ? (r() < 0.5 ? 1 : 2) : white ? 1 : 2 });
  }
  return dots;
}

/** Angestrebter Anteil vorgegebener Felder je Stufe */
const TARGET: Record<Mode, [number, number, number, number]> = {
  classic: [0.48, 0.4, 0.33, 0],
  killer: [0.25, 0.1, 0, 0],
  kropki: [0.25, 0.1, 0, 0],
};

function attempt(n: number, mode: Mode, level: Level, r: Rng, deadline: number, tall?: boolean): Puzzle {
  const { regions, solution } = makeGrid(n, r, tall);
  const layout: Layout = {
    size: n, regions,
    cages: mode === 'killer' ? makeCages(n, solution, r, level) : [],
    dots: mode === 'kropki' ? makeDots(n, solution, r) : null,
  };
  let topo = new Topology(layout);
  const givens = solution.slice(), target = Math.round(TARGET[mode][level - 1] * n * n);
  const late = () => Date.now() > deadline;
  let count = n * n;

  const order = shuffle([...solution.keys()], r);
  // Stufenweise entfernen: was erst mit der höheren Technik geht, erzwingt diese Technik.
  for (let lv = 1 as Level; lv <= level; lv++) {
    for (const c of order) {
      if (!givens[c] || (lv === 1 && level === 1 && count <= target)) continue;
      if (late()) break;
      const keep = givens[c];
      givens[c] = 0;
      if (solve(topo, givens, lv as Level, c).solved) count--; else givens[c] = keep;
    }
  }

  // Killer ohne Vorgaben noch zu leicht? Käfige zusammenlegen.
  if (mode === 'killer' && level >= 3 && solve(topo, givens, (level - 1) as Level).solved) {
    for (let k = 0; k < n * 4 && !late(); k++) {
      const cages = layout.cages, a = cages[Math.floor(r() * cages.length)];
      const near = new Set(a.cells.flatMap(c => orthogonal(c, n)));
      const b = cages.find(x => x !== a && x.cells.some(c => near.has(c)) &&
        x.cells.length + a.cells.length <= Math.min(level + 1, n - 1) && !x.cells.some(c => a.cells.some(d => solution[c] === solution[d])));
      if (!b) continue;
      const next = { ...layout, cages: [...cages.filter(x => x !== a && x !== b), toCage([...a.cells, ...b.cells], solution)] };
      const nt = new Topology(next);
      if (!solve(nt, givens, level).solved) continue;
      layout.cages = next.cages; topo = nt;
      if (!solve(topo, givens, (level - 1) as Level).solved) break;
    }
  }

  // Für angenehmere Rätsel wieder Vorgaben ergänzen, solange die Stufe erhalten bleibt.
  if (level > 1 && count < target) {
    for (const c of shuffle(order, r)) {
      if (givens[c] || count >= target || late()) continue;
      givens[c] = solution[c];
      if (solve(topo, givens, (level - 1) as Level).solved) givens[c] = 0; else count++;
    }
  }

  const res = solve(topo, givens, 4);
  return { ...layout, mode, level, tier: res.solved ? res.tier : 4, givens, solution };
}

export interface Options { size: number; mode: Mode; level: Level; /** Blöcke hochkant */ tall?: boolean; seed?: number; timeLimit?: number; /** feste Zahl von Versuchen statt Zeitgrenze, damit derselbe seed immer dasselbe Rätsel ergibt */ tries?: number }

/** Erzeugt ein Rätsel; liefert bei Zeitablauf das der gewünschten Stufe nächste. */
export function generate({ size, mode, level, tall, seed, timeLimit = 6000, tries }: Options): Puzzle {
  const r = rng(seed ?? Math.floor(Math.random() * 2 ** 32)), start = Date.now();
  let best: Puzzle | null = null;
  for (let k = 1; ; k++) {
    const p = attempt(size, mode, level, r, tries ? Infinity : best ? start + timeLimit : start + timeLimit * 1.5, tall);
    if (p.tier === level) return p;
    if (!best || Math.abs(p.tier - level) < Math.abs(best.tier - level)) best = p;
    if (tries ? k >= tries : Date.now() - start > timeLimit) return best!;
  }
}

/** Sehr kleine Raster geben die höheren Stufen nicht (zuverlässig) her. */
export function maxLevel(size: number, mode: Mode): Level {
  if (size === 4) return mode === 'classic' ? 1 : 2;
  if (size === 5) return mode === 'classic' ? 2 : 3;
  return 4;
}
