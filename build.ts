// Baut zwei Fassungen:
//   dist/index.html  eine einzige Datei, läuft per Doppelklick
//   website/         dasselbe Spiel zum Hochladen, installierbar und offline spielbar
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { icon } from './icon.ts';

const bundle = async (entry: string, define: Record<string, string> = {}) =>
  (await build({ entryPoints: [entry], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', charset: 'utf8', define })).outputFiles[0].text;

const worker = await bundle('src/worker.ts');
const js = (await bundle('src/main.ts', { WORKER_SRC: JSON.stringify(worker) })).replaceAll('</script', '<\\/script');
// Schrift fest eingebaut: keine Verbindung zu Google Fonts, funktioniert auch offline
const fonts = [500, 700, 900].map(w => {
  const data = readFileSync(`node_modules/@fontsource/zen-maru-gothic/files/zen-maru-gothic-latin-${w}-normal.woff2`).toString('base64');
  return `@font-face{font-family:"Zen Maru Gothic";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${data}) format("woff2")}\n`;
}).join('');
const page = (web: string) => readFileSync('src/index.html', 'utf8')
  .replace('<!--WEB-->\n', () => web)
  .replace('/*FONTS*/', () => fonts)
  .replace('/*CSS*/', () => readFileSync('src/style.css', 'utf8'))
  .replace('/*JS*/', () => js);

mkdirSync('dist', { recursive: true });
const single = page('');
writeFileSync('dist/index.html', single);

mkdirSync('website', { recursive: true });
const site = page(`<meta name="description" content="Play classic Sudoku, Killer and Kropki on any grid from 4×4 to 12×12, free in your browser. In English and German.">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="AnyGrid">
<script>if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}))</script>
`);
writeFileSync('website/index.html', site);
writeFileSync('website/sw.js', readFileSync('src/sw.js', 'utf8').replace('VERSION', createHash('sha256').update(site).digest('hex').slice(0, 10)));
writeFileSync('website/manifest.webmanifest', JSON.stringify({
  name: 'AnyGrid – Sudoku in any size', short_name: 'AnyGrid', lang: 'en', id: './', start_url: './', scope: './', display: 'standalone',
  background_color: '#2b3f9e', theme_color: '#2b3f9e', categories: ['games'],
  icons: [192, 512].flatMap(s => ['any', 'maskable'].map(purpose => ({ src: `icon-${s}.png`, sizes: `${s}x${s}`, type: 'image/png', purpose }))),
}, null, 2));
for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['apple-touch-icon', 180]] as const) writeFileSync(`website/${name}.png`, icon(size));
// Die Schriftlizenz (OFL) muss mitgeliefert werden
writeFileSync('website/font-license.txt', readFileSync('node_modules/@fontsource/zen-maru-gothic/LICENSE'));
console.log(`dist/index.html und website/: ${Math.round(single.length / 1024)} KB`);
