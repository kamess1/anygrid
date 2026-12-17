// Tägliche Challenge: Aus dem Datum entsteht überall dasselbe Rätsel, ganz ohne Server.
// Achtung: Änderungen am Generator ändern auch das Rätsel des laufenden Tages.
import type { Options } from './generate.ts';

/** Wochenplan, beginnend mit Sonntag */
const WEEK: Pick<Options, 'mode' | 'size' | 'level'>[] = [
  { mode: 'classic', size: 12, level: 3 },
  { mode: 'classic', size: 9, level: 2 },
  { mode: 'kropki', size: 8, level: 2 },
  { mode: 'killer', size: 9, level: 2 },
  { mode: 'classic', size: 11, level: 2 },
  { mode: 'kropki', size: 9, level: 3 },
  { mode: 'killer', size: 10, level: 3 },
];

/** Tag nach der Uhr des Geräts, zum Beispiel 2026-12-17 */
export function dayKey(now = new Date()): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(x => String(x).padStart(2, '0')).join('-');
}
export const dayDate = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };

export function dailyOptions(key: string): Options {
  const [y, m, d] = key.split('-').map(Number), days = Math.round(Date.UTC(y, m - 1, d) / 86400000);
  let seed = 2166136261;
  for (const c of 'anygrid ' + key) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  return { ...WEEK[(days + 4) % 7], tall: Math.floor(days / 7) % 2 === 1, seed: seed >>> 0, tries: 80 };
}
