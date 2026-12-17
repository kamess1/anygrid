// Prüft Punkte, Zeiträume und Platzierung.
import assert from 'node:assert/strict';
import { points, rank, totals, type Win } from '../src/score.ts';

const base = { mode: 'classic', size: 9, level: 1, secs: 200, errors: 0, hints: 0 } as const;
assert.ok(points(base) > points({ ...base, secs: 900 }), 'schneller bringt mehr');
assert.ok(points(base) > points({ ...base, errors: 1 }), 'Fehler kosten');
assert.ok(points(base) > points({ ...base, hints: 1 }), 'Tipps kosten');
assert.ok(points({ ...base, level: 4 }) > points(base) && points({ ...base, size: 12 }) > points(base));
assert.ok(points({ ...base, size: 4, secs: 1e6, errors: 2, hints: 3 }) > 0);

const at = (y: number, m: number, d: number, h: number, p: number): Win => ({ ...base, t: new Date(y, m - 1, d, h).getTime(), points: p });
// Donnerstag, 17. Dezember 2026
const all = [at(2026, 11, 30, 12, 1), at(2026, 12, 1, 0, 10), at(2026, 12, 13, 23, 100), at(2026, 12, 14, 0, 1000), at(2026, 12, 17, 0, 10000), at(2026, 12, 17, 20, 100000)];
assert.deepEqual(totals(all, all[4].t), { day: 10000, week: 11000, month: 11110, all: 11111 });
assert.deepEqual(totals(all, all[5].t), { day: 110000, week: 111000, month: 111110, all: 111111 });
// Sonntag gehört noch zur Woche davor
assert.equal(totals(all, all[2].t).week, 100);
assert.deepEqual(rank(all, all[4]), { place: 1, of: 5, top: 10000 });
assert.deepEqual(rank([at(2026, 1, 1, 1, 50), at(2026, 1, 2, 1, 20)], at(2026, 1, 2, 1, 20)), { place: 2, of: 2, top: 50 });
console.log('Punkte: alles in Ordnung');
