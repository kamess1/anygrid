// Prüft Tagesrätsel, Coins und Käufe. Mit einer Zahl als Argument werden so viele Tage geprüft.
import assert from 'node:assert/strict';
import { dailyOptions, dayDate, dayKey } from '../src/daily.ts';
import { generate } from '../src/generate.ts';
import { blockShape, boxRegions } from '../src/layout.ts';
import { buy, coins, owns, reward, type Wallet } from '../src/shop.ts';

assert.equal(dayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
assert.equal(dayKey(dayDate('2026-03-29')), '2026-03-29');
assert.deepEqual([blockShape(12), blockShape(12, true), blockShape(9, true), blockShape(11, true)], [[3, 4], [4, 3], [3, 3], null]);
for (const n of [6, 8, 10, 12]) for (const tall of [false, true]) {
  const reg = boxRegions(n, tall);
  for (let k = 0; k < n; k++) assert.equal(reg.filter(x => x === k).length, n);
}

const days = Number(process.argv[2] ?? 14), seen = new Set<string>();
let slowest = 0, off = 0;
for (let k = 0; k < days; k++) {
  const key = dayKey(new Date(2026, 11, 17 + k)), o = dailyOptions(key);
  assert.equal(dayDate(key).getDay() === 0, o.size === 12, 'sonntags 12×12');
  const t = performance.now(), a = generate(o);
  slowest = Math.max(slowest, performance.now() - t);
  if (k < 14) assert.deepEqual(generate(o), a, 'gleicher Tag, gleiches Rätsel');
  if (a.tier !== a.level) off++;
  seen.add(a.solution.join());
}
assert.equal(seen.size, days, 'jeder Tag ist anders');

const w: Wallet = { days: [], owned: [] };
assert.equal(reward(w, '2026-12-17'), true);
assert.equal(reward(w, '2026-12-17'), false);
assert.equal(coins(w), 1);
assert.equal(buy(w, 'kupfer'), false);
assert.equal(buy(w, 'minze'), true);
assert.equal(buy(w, 'minze'), false);
assert.deepEqual([coins(w), owns(w, 'minze'), owns(w, 'indigo'), owns(w, 'kupfer')], [0, true, true, false]);
console.log(`Challenge: ${days} Tage geprüft, langsamstes Rätsel ${Math.round(slowest)} ms, andere Stufe als geplant: ${off}`);
