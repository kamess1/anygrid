// Prüft, dass jede Beschriftung in index.html in beiden Sprachen existiert und keine ungenutzt ist.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTS } from '../src/i18n.ts';

const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const used = new Set([...html.matchAll(/data-(?:t|label)="([^"]+)"/g)].map(m => m[1]));
for (const [lang, t] of Object.entries(TEXTS)) {
  assert.deepEqual([...used].filter(k => !(t.ui as Record<string, string>)[k]), [], `${lang}: Text fehlt`);
  assert.deepEqual(Object.keys(t.ui).filter(k => !used.has(k)), [], `${lang}: Text wird nicht benutzt`);
}
console.log(`Texte: ${used.size} Beschriftungen in ${Object.keys(TEXTS).length} Sprachen`);
