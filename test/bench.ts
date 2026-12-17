import { generate } from '../src/generate.ts';
import type { Level, Mode } from '../src/types.ts';
const runs = Number(process.argv[3] ?? 4), sizes = (process.argv[2] ?? '4,5,6,7,8,9,10,11,12').split(',').map(Number);
const modes = (process.argv[4]?.split(',') ?? ['classic', 'killer', 'kropki']) as Mode[];
for (const mode of modes) for (const size of sizes) {
  const row: string[] = [];
  for (const level of [1, 2, 3, 4] as Level[]) {
    const ts: number[] = [], givens: number[] = []; let hit = 0;
    for (let k = 0; k < runs; k++) {
      const t = performance.now(), p = generate({ size, mode, level, seed: k * 7919 + size * 31 + level });
      ts.push(performance.now() - t); givens.push(p.givens.filter(Boolean).length); if (p.tier === level) hit++;
    }
    row.push(`${hit}/${runs} max ${Math.round(Math.max(...ts))}ms v${Math.round(givens.reduce((a, b) => a + b) / runs)}`);
  }
  console.log(mode.padEnd(8), String(size).padStart(2), row.map(x => x.padEnd(24)).join(' | '));
}
