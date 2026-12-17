// Logik-Löser: löst nur mit menschlichen Techniken, ohne Raten.
// Er bestimmt die Schwierigkeit, garantiert die Eindeutigkeit und liefert Tipps.
import type { Layout, Level } from './types.ts';
import { orthogonal } from './layout.ts';

export const popcount = (x: number) => {
  x -= (x >> 1) & 0x5555;
  x = (x & 0x3333) + ((x >> 2) & 0x3333);
  x = (x + (x >> 4)) & 0x0f0f;
  return (x + (x >> 8)) & 0x1f;
};
/** Ziffer (1-basiert) des niedrigsten gesetzten Bits */
export const lowDigit = (x: number) => 32 - Math.clz32(x & -x);

export type Tech =
  | 'nakedSingle' | 'hiddenSingle' | 'cageSmall' | 'dotDirect'
  | 'locked' | 'cageCombo' | 'dotPair'
  | 'subset' | 'cageMust' | 'sumRule' | 'dotChain'
  | 'fish' | 'xyWing' | 'sumRuleBig';

interface SumGroup { cells: number[]; sum: number }
interface Edge { a: number; b: number; rel: number[] }

const comboCache = new Map<number, number[]>();
/** Alle Ziffernmengen (Bitmasken) aus 1..n mit k verschiedenen Ziffern und Summe s */
export function combos(n: number, k: number, s: number): number[] {
  const key = n * 100000 + k * 1000 + s;
  let out = comboCache.get(key);
  if (!out) {
    out = [];
    const rec = (from: number, left: number, sum: number, mask: number) => {
      if (!left) { if (!sum) out!.push(mask); return; }
      for (let d = from; d <= n && d <= sum; d++) rec(d + 1, left - 1, sum - d, mask | (1 << (d - 1)));
    };
    rec(1, k, s, 0);
    comboCache.set(key, out);
  }
  return out;
}

/** Erlaubte Partnerziffern je Ziffer und Punkttyp (0 = kein Punkt) */
export function dotRelations(n: number): [number[], number[], number[]] {
  const none = [0], white = [0], black = [0];
  for (let d = 1; d <= n; d++) {
    let w = 0, b = 0, o = 0;
    for (let e = 1; e <= n; e++) {
      if (e === d) continue;
      const bit = 1 << (e - 1), isW = Math.abs(d - e) === 1, isB = d === 2 * e || e === 2 * d;
      if (isW) w |= bit;
      if (isB) b |= bit;
      if (!isW && !isB) o |= bit;
    }
    none.push(o); white.push(w); black.push(b);
  }
  return [none, white, black];
}

/** Alles, was vom Raster, aber nicht von den Vorgaben abhängt. */
export class Topology {
  n: number; count: number; full: number;
  houses: number[][] = [];
  sees: Uint8Array;
  peers: number[][] = [];
  crossings: { inter: number[]; restLine: number[]; restRegion: number[] }[] = [];
  cages: SumGroup[];
  groups: SumGroup[] = [];
  edges: Edge[] = [];
  cellEdges: { other: number; rel: number[] }[][] = [];

  constructor(l: Layout) {
    const n = this.n = l.size, count = this.count = n * n;
    this.full = (1 << n) - 1;
    const rows: number[][] = [], cols: number[][] = [], regs: number[][] = [];
    for (let i = 0; i < n; i++) { rows.push([]); cols.push([]); regs.push([]); }
    for (let i = 0; i < count; i++) {
      rows[Math.floor(i / n)].push(i); cols[i % n].push(i); regs[l.regions[i]].push(i);
    }
    this.houses = [...rows, ...cols, ...regs];
    this.sees = new Uint8Array(count * count);
    this.cages = l.cages;
    for (const g of [...this.houses, ...l.cages.map(c => c.cells)])
      for (const a of g) for (const b of g) if (a !== b) this.sees[a * count + b] = 1;
    for (let i = 0; i < count; i++) {
      const p: number[] = [];
      for (let j = 0; j < count; j++) if (this.sees[i * count + j]) p.push(j);
      this.peers.push(p);
    }
    for (const reg of regs) for (const line of [...rows, ...cols]) {
      const inter = line.filter(c => reg.includes(c));
      if (inter.length < 2 || inter.length === n) continue;
      this.crossings.push({
        inter, restLine: line.filter(c => !inter.includes(c)), restRegion: reg.filter(c => !inter.includes(c)),
      });
    }
    if (l.cages.length) this.deriveGroups([rows, cols], regs);
    for (let i = 0; i < count; i++) this.cellEdges.push([]);
    if (l.dots) {
      const rel = dotRelations(n), type = new Map(l.dots.map(d => [Math.min(d.a, d.b) * count + Math.max(d.a, d.b), d.type]));
      for (let a = 0; a < count; a++) for (const b of orthogonal(a, n)) {
        if (b < a) continue;
        const r = rel[type.get(a * count + b) ?? 0];
        this.edges.push({ a, b, rel: r });
        this.cellEdges[a].push({ other: b, rel: r });
        this.cellEdges[b].push({ other: a, rel: r });
      }
    }
  }

  /** „45er-Regel": Summen von Feldern, die aus Häusern heraus- oder in sie hineinragen. */
  private deriveGroups(lines: number[][][], regs: number[][]) {
    const n = this.n, total = (n * (n + 1)) / 2, seen = new Set<string>();
    const add = (cells: number[], sum: number) => {
      if (!cells.length || cells.length > 4) return;
      cells.sort((a, b) => a - b);
      const key = cells.join();
      if (!seen.has(key)) { seen.add(key); this.groups.push({ cells, sum }); }
    };
    const area = (cells: number[], k: number) => {
      const inside = new Set(cells), innies = new Set(cells), outies: number[] = [];
      let inSum = 0, touchSum = 0;
      for (const c of this.cages) {
        const inC = c.cells.filter(x => inside.has(x));
        if (!inC.length) continue;
        touchSum += c.sum;
        if (inC.length === c.cells.length) { inSum += c.sum; inC.forEach(x => innies.delete(x)); }
        else outies.push(...c.cells.filter(x => !inside.has(x)));
      }
      add([...innies], k * total - inSum);
      add(outies, touchSum - k * total);
    };
    for (const set of lines) for (let k = 1; k <= 4; k++)
      for (let i = 0; i + k <= n; i++) area(set.slice(i, i + k).flat(), k);
    for (const r of regs) area(r, 1);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) area([...regs[i], ...regs[j]], 2);
  }
}

export interface Step { tech: Tech; tier: Level; cells: number[]; digit: number }

export class State {
  t: Topology;
  cand: Uint16Array;
  val: Uint8Array;
  left: number;
  bad = false;
  private cageSig: Int32Array[];
  private groupSig: Int32Array[];

  constructor(t: Topology, givens: ArrayLike<number>) {
    this.t = t;
    this.cand = new Uint16Array(t.count).fill(t.full);
    this.val = new Uint8Array(t.count);
    this.left = t.count;
    this.cageSig = t.cages.map(c => new Int32Array(c.cells.length));
    this.groupSig = t.groups.map(c => new Int32Array(c.cells.length));
    for (let i = 0; i < t.count; i++) if (givens[i]) this.set(i, givens[i]);
  }

  keep(c: number, mask: number): boolean {
    const now = this.cand[c] & mask;
    if (now === this.cand[c]) return false;
    this.cand[c] = now;
    if (!now) this.bad = true;
    return true;
  }

  set(c: number, d: number) {
    const bit = 1 << (d - 1);
    if (!(this.cand[c] & bit) || (this.val[c] && this.val[c] !== d)) { this.bad = true; return; }
    if (this.val[c]) return;
    this.val[c] = d; this.cand[c] = bit; this.left--;
    for (const p of this.t.peers[c]) if (this.cand[p] & bit) this.keep(p, ~bit);
  }

  // ---------- Stufe 1 ----------
  nakedSingle(one: boolean): Step | null {
    let hit: Step | null = null;
    for (let i = 0; i < this.t.count; i++) {
      const m = this.cand[i];
      if (this.val[i] || !m || m & (m - 1)) continue;
      const d = lowDigit(m);
      this.set(i, d);
      hit = { tech: 'nakedSingle', tier: 1, cells: [i], digit: d };
      if (one) return hit;
    }
    return hit;
  }

  hiddenSingle(one: boolean): Step | null {
    let hit: Step | null = null;
    for (const h of this.t.houses) {
      let once = 0, more = 0;
      for (const c of h) { more |= once & this.cand[c]; once |= this.cand[c]; }
      if (once !== this.t.full) { this.bad = true; return hit; }
      let only = once & ~more;
      if (!only) continue;
      for (const c of h) {
        const m = this.cand[c] & only;
        if (!m || this.val[c]) continue;
        if (m & (m - 1)) { this.bad = true; return hit; }
        const d = lowDigit(m);
        this.set(c, d);
        hit = { tech: 'hiddenSingle', tier: 1, cells: [c], digit: d };
        if (one || this.bad) return hit;
      }
    }
    return hit;
  }

  dotDirect(): boolean {
    let ch = false;
    for (const e of this.t.edges) {
      if (this.val[e.a]) { if (this.keep(e.b, e.rel[this.val[e.a]])) ch = true; }
      if (this.val[e.b]) { if (this.keep(e.a, e.rel[this.val[e.b]])) ch = true; }
    }
    return ch;
  }

  private changed(sig: Int32Array, cells: number[]): boolean {
    let ch = false;
    for (let i = 0; i < cells.length; i++) {
      const v = this.cand[cells[i]];
      if (sig[i] !== v) { sig[i] = v; ch = true; }
    }
    return ch;
  }

  /** Käfige: nur Ziffern behalten, die in einer passenden Summenkombination vorkommen. */
  cages(small: boolean): boolean {
    let ch = false;
    const { cages, n } = this.t;
    for (let k = 0; k < cages.length; k++) {
      const { cells, sum } = cages[k];
      if (small) {
        let open = 0;
        for (const c of cells) if (!this.val[c]) open++;
        if (!open || open > 2) continue;
      }
      if (!this.changed(this.cageSig[k], cells)) continue;
      const sup = this.cageSupport(cells, combos(n, cells.length, sum)).sup;
      for (let i = 0; i < cells.length; i++) if (this.keep(cells[i], sup[i])) ch = true;
      this.changed(this.cageSig[k], cells);
      if (this.bad) return true;
    }
    return ch;
  }

  private cageSupport(cells: number[], list: number[]): { sup: number[]; must: number } {
    const k = cells.length, sup = new Array<number>(k).fill(0), cand = this.cand;
    let union = 0, must = this.t.full;
    for (const c of cells) union |= cand[c];
    const rec = (i: number, left: number): boolean => {
      if (i === k) return true;
      let ok = false;
      for (let m = cand[cells[i]] & left; m; m &= m - 1) {
        const bit = m & -m;
        if (rec(i + 1, left & ~bit)) { sup[i] |= bit; ok = true; }
      }
      return ok;
    };
    for (const mask of list) {
      if (mask & ~union) continue;
      if (rec(0, mask)) must &= mask;
    }
    return { sup, must };
  }

  // ---------- Stufe 2 ----------
  locked(): boolean {
    let ch = false;
    for (const x of this.t.crossings) {
      let a = 0, l = 0, r = 0;
      for (const c of x.inter) a |= this.cand[c];
      for (const c of x.restLine) l |= this.cand[c];
      for (const c of x.restRegion) r |= this.cand[c];
      const fromLine = a & ~r & l, fromReg = a & ~l & r;
      if (fromLine) for (const c of x.restLine) if (this.keep(c, ~fromLine)) ch = true;
      if (fromReg) for (const c of x.restRegion) if (this.keep(c, ~fromReg)) ch = true;
    }
    return ch;
  }

  dotPair(): boolean {
    let ch = false;
    const half = (from: number, to: number, rel: number[]) => {
      let sup = 0;
      for (let m = this.cand[from]; m; m &= m - 1) sup |= rel[lowDigit(m)];
      if (this.keep(to, sup)) ch = true;
    };
    for (const e of this.t.edges) { half(e.a, e.b, e.rel); half(e.b, e.a, e.rel); }
    return ch;
  }

  // ---------- Stufe 3 ----------
  subsets(): boolean {
    let ch = false;
    const n = this.t.n;
    for (const h of this.t.houses) {
      const cells = h.filter(c => !this.val[c]);
      if (cells.length < 4) continue;
      for (let k = 2; k <= 3; k++) {
        // nackt
        this.pickK(cells.map(c => this.cand[c]), k, (idx, u) => {
          for (let i = 0; i < cells.length; i++) if (!idx.includes(i) && this.keep(cells[i], ~u)) ch = true;
        });
        if (ch) return true;
        // versteckt
        const digits: number[] = [], pos: number[] = [];
        for (let d = 1; d <= n; d++) {
          let p = 0;
          for (let i = 0; i < cells.length; i++) if (this.cand[cells[i]] & (1 << (d - 1))) p |= 1 << i;
          if (p) { digits.push(d); pos.push(p); }
        }
        this.pickK(pos, k, (idx, u) => {
          let keep = 0;
          for (const i of idx) keep |= 1 << (digits[i] - 1);
          for (let i = 0; i < cells.length; i++) if (u & (1 << i) && this.keep(cells[i], keep)) ch = true;
        });
        if (ch) return true;
      }
    }
    return ch;
  }

  /** Ruft `hit` für k Masken auf, deren Vereinigung genau k Bits hat. */
  private pickK(masks: number[], k: number, hit: (idx: number[], union: number) => void) {
    const idx: number[] = [];
    const rec = (from: number, u: number) => {
      if (idx.length === k) { if (popcount(u) === k) hit([...idx], u); return; }
      for (let i = from; i < masks.length; i++) {
        const v = u | masks[i];
        if (!masks[i] || popcount(v) > k) continue;
        idx.push(i); rec(i + 1, v); idx.pop();
      }
    };
    rec(0, 0);
  }

  /** Ziffern, die sicher im Käfig stehen, bei gemeinsamen Nachbarn streichen. */
  cageMust(): boolean {
    let ch = false;
    const { count, sees, n } = this.t;
    for (const { cells, sum } of this.t.cages) {
      if (cells.every(c => this.val[c])) continue;
      const must = this.cageSupport(cells, combos(n, cells.length, sum)).must;
      for (let m = must; m; m &= m - 1) {
        const bit = m & -m, at = cells.filter(c => this.cand[c] & bit);
        if (!at.length) continue;
        for (const p of this.t.peers[at[0]])
          if (this.cand[p] & bit && !cells.includes(p) && at.every(c => sees[c * count + p]) && this.keep(p, ~bit)) ch = true;
      }
    }
    return ch;
  }

  sumGroups(max: number): boolean {
    let ch = false;
    const { count, sees, groups, n } = this.t, cand = this.cand;
    for (let g = 0; g < groups.length; g++) {
      const { cells, sum } = groups[g], k = cells.length;
      if (k > max || !this.changed(this.groupSig[g], cells)) continue;
      const sup = new Array<number>(k).fill(0), pick = new Array<number>(k);
      const rec = (i: number, left: number): boolean => {
        if (left < k - i || left > (k - i) * n) return false;
        let ok = false, m = cand[cells[i]];
        if (i === k - 1) m &= 1 << (left - 1);
        outer: for (; m; m &= m - 1) {
          const d = lowDigit(m);
          for (let j = 0; j < i; j++) if (pick[j] === d && sees[cells[i] * count + cells[j]]) continue outer;
          pick[i] = d;
          if (i === k - 1 || rec(i + 1, left - d)) { sup[i] |= m & -m; ok = true; }
        }
        return ok;
      };
      rec(0, sum);
      for (let i = 0; i < k; i++) if (this.keep(cells[i], sup[i])) ch = true;
      this.changed(this.groupSig[g], cells);
      if (this.bad) return true;
    }
    return ch;
  }

  /** Zwei Nachbarn a, c von b, die sich gegenseitig sehen: gemeinsam mit b prüfen. */
  dotChain(): boolean {
    let ch = false;
    const { count, sees, cellEdges } = this.t;
    for (let b = 0; b < count; b++) {
      const es = cellEdges[b];
      for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
        const a = es[i].other, c = es[j].other;
        if (!sees[a * count + c]) continue;
        let sa = 0, sb = 0, sc = 0;
        for (let m = this.cand[b]; m; m &= m - 1) {
          const d = lowDigit(m);
          let ma = es[i].rel[d] & this.cand[a], mc = es[j].rel[d] & this.cand[c];
          if (!ma || !mc) continue;
          const oneA = !(ma & (ma - 1)), oneC = !(mc & (mc - 1));
          if (oneA && ma === mc) continue;
          const na = oneC ? ma & ~mc : ma, nc = oneA ? mc & ~ma : mc;
          if (!na || !nc) continue;
          sa |= na; sc |= nc; sb |= m & -m;
        }
        if (this.keep(a, sa)) ch = true;
        if (this.keep(b, sb)) ch = true;
        if (this.keep(c, sc)) ch = true;
        if (this.bad) return true;
      }
    }
    return ch;
  }

  // ---------- Stufe 4 ----------
  fish(): boolean {
    const n = this.t.n;
    let ch = false;
    for (let d = 0; d < n; d++) {
      const bit = 1 << d;
      for (let swap = 0; swap < 2; swap++) {
        const at = (line: number, k: number) => (swap ? k * n + line : line * n + k);
        const lines: number[] = [], pos: number[] = [];
        for (let i = 0; i < n; i++) {
          let p = 0;
          for (let k = 0; k < n; k++) if (this.cand[at(i, k)] & bit) p |= 1 << k;
          if (p & (p - 1)) { lines.push(i); pos.push(p); }
        }
        for (let k = 2; k <= 3; k++) {
          this.pickK(pos, k, (idx, u) => {
            for (let i = 0; i < n; i++) {
              if (idx.some(x => lines[x] === i)) continue;
              for (let q = 0; q < n; q++) if (u & (1 << q) && this.cand[at(i, q)] & bit && this.keep(at(i, q), ~bit)) ch = true;
            }
          });
          if (ch) return true;
        }
      }
    }
    return ch;
  }

  xyWing(): boolean {
    const { count, sees, peers } = this.t;
    let ch = false;
    for (let p = 0; p < count; p++) {
      const P = this.cand[p];
      if (popcount(P) !== 2) continue;
      const wings = peers[p].filter(x => popcount(this.cand[x]) === 2 && popcount(this.cand[x] & P) === 1);
      for (let i = 0; i < wings.length; i++) for (let j = i + 1; j < wings.length; j++) {
        const A = this.cand[wings[i]], B = this.cand[wings[j]], z = A & B & ~P;
        if (popcount(z) !== 1 || (A & P) === (B & P)) continue;
        for (const x of peers[wings[i]])
          if (x !== p && this.cand[x] & z && sees[x * count + wings[j]] && this.keep(x, ~z)) ch = true;
        if (ch) return true;
      }
    }
    return ch;
  }
}

type Elim = [Tech, Level, (s: State) => boolean];
const ELIMS: Elim[] = [
  ['dotDirect', 1, s => s.dotDirect()],
  ['cageSmall', 1, s => s.cages(true)],
  ['dotPair', 2, s => s.dotPair()],
  ['cageCombo', 2, s => s.cages(false)],
  ['locked', 2, s => s.locked()],
  ['cageMust', 3, s => s.cageMust()],
  ['sumRule', 3, s => s.sumGroups(2)],
  ['subset', 3, s => s.subsets()],
  ['dotChain', 4, s => s.dotChain()],
  ['sumRuleBig', 4, s => s.sumGroups(4)],
  ['fish', 4, s => s.fish()],
  ['xyWing', 4, s => s.xyWing()],
];

export interface Result { solved: boolean; tier: Level; state: State }

/** Löst so weit wie möglich. `until`: abbrechen, sobald dieses Feld bestimmt ist. */
export function solve(t: Topology, givens: ArrayLike<number>, max: Level, until = -1): Result {
  const s = new State(t, givens);
  let tier: Level = 1;
  loop: while (s.left && !s.bad) {
    if (until >= 0 && s.val[until]) return { solved: true, tier, state: s };
    if (s.nakedSingle(false) || s.bad) continue;
    if (s.hiddenSingle(false) || s.bad) continue;
    for (const [, lv, run] of ELIMS) {
      if (lv > max) break;
      if (run(s)) { if (lv > tier) tier = lv; continue loop; }
    }
    break;
  }
  return { solved: !s.left && !s.bad, tier, state: s };
}

/** Nächster logischer Schritt: ein Feld, seine Ziffer und die schwerste dafür nötige Technik. */
export function nextStep(t: Topology, givens: ArrayLike<number>): (Step & { via: Tech | null }) | null {
  const s = new State(t, givens);
  let via: Tech | null = null, viaTier = 0;
  loop: while (s.left && !s.bad) {
    const hit = s.nakedSingle(true) ?? s.hiddenSingle(true);
    if (hit) return { ...hit, via };
    for (const [tech, lv, run] of ELIMS) if (run(s)) {
      if (lv >= viaTier) { via = tech; viaTier = lv; }
      continue loop;
    }
    break;
  }
  return null;
}
