// Punkte und Auswertung gewonnener Spiele. Alles bleibt auf dem eigenen Gerät.
import type { Level, Mode } from './types.ts';

export interface Win { t: number; mode: Mode; size: number; level: Level; secs: number; errors: number; hints: number; points: number; /** brachte einen Coin */ coin?: boolean }

const LEVEL = { 1: 1, 2: 1.5, 3: 2.2, 4: 3 };

/** Grundwert nach Größe und Stufe, dazu bis zum Doppelten für Tempo; je Fehler und je Tipp 10 % weniger. */
export function points(w: Omit<Win, 't' | 'points'>): number {
  const cells = w.size ** 2, base = cells * 50 * LEVEL[w.level], par = cells * 4 * LEVEL[w.level];
  const off = 0.9 ** (w.errors + w.hints);
  return Math.round((base * (1 + par / (par + w.secs)) * off) / 10) * 10;
}

/** Punktsummen aus Sicht des Zeitpunkts `now`, Wochen beginnen montags. */
export function totals(all: Win[], now: number) {
  const d = new Date(now), y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
  const from = {
    day: new Date(y, m, day).getTime(),
    week: new Date(y, m, day - ((d.getDay() + 6) % 7)).getTime(),
    month: new Date(y, m, 1).getTime(),
    all: -Infinity,
  };
  const sum = (since: number) => all.reduce((s, w) => s + (w.t >= since && w.t <= now ? w.points : 0), 0);
  return { day: sum(from.day), week: sum(from.week), month: sum(from.month), all: sum(from.all) };
}

/** Platz dieses Spiels unter den eigenen Spielen gleicher Art, Stand damals */
export function rank(all: Win[], me: Win) {
  const same = all.filter(w => w.mode === me.mode && w.size === me.size && w.level === me.level && w.t <= me.t);
  return { place: 1 + same.filter(w => w.points > me.points).length, of: same.length, top: Math.max(me.points, ...same.map(w => w.points)) };
}
