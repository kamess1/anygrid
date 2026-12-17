export type Rng = () => number;

export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(a: T[], r: Rng): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Blockmaße [Höhe, Breite] oder null, wenn nur unregelmäßige Gebiete möglich sind. `tall` stellt die Blöcke hochkant. */
export function blockShape(n: number, tall = false): [number, number] | null {
  for (let h = Math.floor(Math.sqrt(n)); h >= 2; h--) if (n % h === 0) return tall ? [n / h, h] : [h, n / h];
  return null;
}

export function orthogonal(c: number, n: number): number[] {
  const out: number[] = [], r = Math.floor(c / n), k = c % n;
  if (r > 0) out.push(c - n);
  if (r < n - 1) out.push(c + n);
  if (k > 0) out.push(c - 1);
  if (k < n - 1) out.push(c + 1);
  return out;
}

export function boxRegions(n: number, tall = false): number[] {
  const [h, w] = blockShape(n, tall)!;
  return Array.from({ length: n * n }, (_, i) => Math.floor(Math.floor(i / n) / h) * h + Math.floor((i % n) / w));
}

function connected(reg: number[], id: number, n: number): boolean {
  const start = reg.indexOf(id);
  const seen = new Set([start]), stack = [start];
  while (stack.length) for (const x of orthogonal(stack.pop()!, n))
    if (reg[x] === id && !seen.has(x)) { seen.add(x); stack.push(x); }
  return seen.size === n;
}

/** e^x nur aus Grundrechenarten: Math.exp darf je nach Browser in der letzten Stelle abweichen, die Tagesrätsel müssen aber überall gleich sein. */
function exp(x: number): number {
  let y = Math.max(0, 1 + x / 1024);
  for (let k = 0; k < 10; k++) y *= y;
  return y;
}

/**
 * Unregelmäßige Gebiete: beginnt mit den Zeilen als Gebieten und tauscht
 * Randfelder zwischen Nachbargebieten. Jedes Gebiet bleibt zusammenhängend und
 * behält genau n Felder; kompakte Formen werden bevorzugt (Simulated Annealing).
 */
export function jigsawRegions(n: number, r: Rng): number[] {
  const reg = Array.from({ length: n * n }, (_, i) => Math.floor(i / n));
  const spread = (id: number) => {
    let sr = 0, sc = 0, s2 = 0;
    for (let i = 0; i < reg.length; i++) if (reg[i] === id) {
      const y = Math.floor(i / n), x = i % n;
      sr += y; sc += x; s2 += y * y + x * x;
    }
    return s2 - (sr * sr + sc * sc) / n;
  };
  const steps = n * n * 120;
  for (let s = 0; s < steps; s++) {
    const temp = n * 0.9 * (1 - s / steps) + 0.6;
    const a = Math.floor(r() * n * n), A = reg[a];
    const nb = orthogonal(a, n).filter(x => reg[x] !== A);
    if (!nb.length) continue;
    const B = reg[nb[Math.floor(r() * nb.length)]];
    const back: number[] = [];
    for (let i = 0; i < reg.length; i++)
      if (reg[i] === B && i !== a && orthogonal(i, n).some(x => reg[x] === A && x !== a)) back.push(i);
    if (!back.length) continue;
    const b = back[Math.floor(r() * back.length)];
    const before = spread(A) + spread(B);
    reg[a] = B; reg[b] = A;
    const delta = spread(A) + spread(B) - before;
    if ((delta > 0 && r() >= exp(-delta / temp)) || !connected(reg, A, n) || !connected(reg, B, n)) {
      reg[a] = A; reg[b] = B;
    }
  }
  return reg;
}
