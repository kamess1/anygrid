import type { Level, Mode, Puzzle } from './types.ts';
import { blockShape } from './layout.ts';
import { nextStep, Topology, type Tech } from './logic.ts';
import { generate, maxLevel, type Options } from './generate.ts';
import { cellAt, draw } from './board.ts';
import { points, rank, totals, type Win } from './score.ts';
import { applyPattern, COLORS, PATTERNS, type Color, type Pattern } from './theme.ts';

declare const WORKER_SRC: string;
declare global { interface Window { claude?: { use?: (name: string) => Promise<any>; hot?: { data?: any; ready?: (f: (d: any) => void) => void; snapshot?: (f: () => unknown) => void } } } }

const MODES: Record<Mode, string> = { classic: 'Klassisch', killer: 'Killer', kropki: 'Kropki' };
const LEVELS: Record<Level, string> = { 1: 'Einfach', 2: 'Mittel', 3: 'Schwer', 4: 'Experte' };
const MIN = 4, MAX = 12, LIVES = 3, TIPS = 3;
const TECH: Record<Tech, string> = {
  nakedSingle: '', hiddenSingle: '',
  cageSmall: 'die Summe eines fast vollen Käfigs', dotDirect: 'ein Punkt neben einer bekannten Zahl',
  locked: 'eine Zahl, die in einem Gebiet nur in einer Zeile oder Spalte möglich ist (oder umgekehrt)',
  cageCombo: 'die möglichen Summenkombinationen eines Käfigs', dotPair: 'ein Punkt (oder fehlender Punkt) zwischen zwei offenen Feldern',
  subset: 'ein Paar oder Drilling', cageMust: 'eine Zahl, die in einem Käfig sicher vorkommt',
  sumRule: 'die feste Summe einer Zeile, Spalte oder eines Gebiets', sumRuleBig: 'die feste Summe mehrerer Zeilen, Spalten oder Gebiete',
  dotChain: 'drei Felder in einer Reihe und ihre Punkte', fish: 'ein X-Wing oder Swordfish', xyWing: 'ein XY-Wing',
};

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const store = {
  get<T>(k: string, or: T): T { try { return JSON.parse(localStorage.getItem('sudoku.' + k)!) ?? or; } catch { return or; } },
  set(k: string, v: unknown) { try { localStorage.setItem('sudoku.' + k, JSON.stringify(v)); } catch { /* ohne Speicher weiterspielen */ } },
};

interface Game { p: Puzzle; v: number[]; notes: number[]; secs: number; hints: number; errors: number; done: boolean; lost: boolean; /** bezahlter, noch offener Tipp */ tip: { cell: number; why: string } | null; win?: Win }
type Snap = Pick<Game, 'v' | 'notes'>;

const want = store.get('setup', { mode: 'classic' as Mode, size: 11, level: 2 as Level });
let game: Game | null = null, topo: Topology | null = null;
let undo: Snap[] = [], redo: Snap[] = [];
let sel = -1, noting = false, paused = false, busy = false, hinted = -1;

// ---------- Einstellungen ----------
const ACTIONS = { notes: 'Notizen', erase: 'Radiergummi', hint: 'Tipp', undo: 'Rückgängig', redo: 'Wiederholen' };
type Action = keyof typeof ACTIONS;
const actions = Object.keys(ACTIONS) as Action[];
const KEYS: Record<Action, string> = { notes: 'n', erase: 'e', hint: 't', undo: 'z', redo: 'y' };
interface Prefs { errors: boolean; guide: boolean; keys: Record<Action, string>; color: Color; pattern: Pattern }
const prefs = loadPrefs();
function loadPrefs(): Prefs {
  const old = store.get<Partial<Prefs> & { noteKey?: string }>('prefs', {}), keys = { ...KEYS };
  if (old.keys) Object.assign(keys, old.keys);
  else if (old.noteKey) bind(keys, 'notes', old.noteKey); // Einstellung aus der Vorversion
  return {
    errors: old.errors ?? true, guide: old.guide ?? true, keys,
    color: old.color && old.color in COLORS ? old.color : 'indigo',
    pattern: old.pattern && old.pattern in PATTERNS ? old.pattern : 'wellen',
  };
}
/** Belegt eine Taste; hatte eine andere Funktion sie schon, tauschen beide. */
function bind(keys: Record<Action, string>, a: Action, k: string): Action | undefined {
  const other = (Object.keys(keys) as Action[]).find(x => x !== a && keys[x] === k);
  if (other) keys[other] = keys[a];
  keys[a] = k;
  return other;
}
function look() {
  document.documentElement.dataset.color = prefs.color;
  applyPattern(document.documentElement, prefs.pattern);
  // Titelleiste der installierten App
  document.querySelector('meta[name=theme-color]')!.setAttribute('content', getComputedStyle(document.body).backgroundColor);
}
look();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', look);

let justSet = -1, catching: Action | null = null;
let wins: Win[] = [];
// „1" auf großen Rastern: kurz warten, ob daraus 10, 11 oder 12 wird. Sonst zählte schon die 1 als Fehler.
let waiting = 0;

const svg = $<SVGSVGElement>('board'), cover = $('cover');
const clock = (s: number) => (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
const say = (t: string) => { $('msg').textContent = t; };
const openDialog = () => document.querySelector('dialog[open]');
const keyName = (k: string) => (k === ' ' ? 'Leertaste' : k.toUpperCase());
const save = () => store.set('game', game);

// ---------- Auswahl ----------
function seg<T extends string | number>(id: string, name: string, items: [T, string][], pick: (v: T) => void) {
  for (const [value, label] of items) {
    const l = document.createElement('label'), i = document.createElement('input');
    i.type = 'radio'; i.name = name; i.value = String(value); i.id = `${name}-${value}`;
    i.onchange = () => pick(value);
    l.append(i, label);
    $(id).append(l);
  }
}

function showSetup() {
  const top = maxLevel(want.size, want.mode), box = blockShape(want.size);
  if (want.level > top) want.level = top;
  $<HTMLInputElement>('mode-' + want.mode).checked = true;
  for (const lv of [1, 2, 3, 4]) $<HTMLInputElement>('level-' + lv).disabled = lv > top;
  $<HTMLInputElement>('level-' + want.level).checked = true;
  $('size').textContent = `${want.size} × ${want.size}`;
  $('shape').textContent = box ? `(Blöcke ${box[0]}×${box[1]})` : '(freie Gebiete)';
  $('levelnote').textContent = top < 4 ? '(mehr ab 6 × 6)' : '';
  $<HTMLButtonElement>('smaller').disabled = want.size <= MIN;
  $<HTMLButtonElement>('larger').disabled = want.size >= MAX;
  store.set('setup', want);
}

// ---------- Erzeugen ----------
let worker: Worker | null = null;
function make(o: Options): Promise<Puzzle> {
  worker?.terminate();
  const direct = () => new Promise<Puzzle>(ok => setTimeout(() => ok(generate(o)), 60));
  try {
    const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    const w = worker = new Worker(url);
    return new Promise<Puzzle>(ok => {
      const end = (p: Puzzle | Promise<Puzzle>) => { ok(p); w.terminate(); URL.revokeObjectURL(url); };
      w.onmessage = e => end(e.data);
      w.onerror = () => end(direct());
      w.postMessage(o);
    });
  } catch { return direct(); }
}

async function fresh() {
  if (busy) return;
  forget();
  busy = true;
  $<HTMLButtonElement>('new').disabled = true;
  const wait = setTimeout(() => showCover('Rätsel wird erzeugt …'), 200);
  const p = await make({ ...want });
  clearTimeout(wait);
  busy = false;
  $<HTMLButtonElement>('new').disabled = false;
  begin(p);
  say(p.tier === p.level ? '' : `Dieses Rätsel ist etwas ${p.tier < p.level ? 'leichter' : 'schwerer'} als gewünscht.`);
}

/** Startet ein Rätsel von vorn */
function begin(p: Puzzle) {
  start({ p, v: p.givens.slice(), notes: new Array(p.size ** 2).fill(0), secs: 0, hints: 0, errors: 0, done: false, lost: false, tip: null });
  say(''); save();
}

function start(g: Game) {
  forget();
  g.errors ??= 0; g.lost ??= false; g.tip ??= null; // Spielstände aus älteren Versionen
  game = g; topo = new Topology(g.p);
  undo = []; redo = []; paused = false; hinted = -1;
  sel = g.v.indexOf(0);
  cover.hidden = true;
  const n = g.p.size, pad = $('pad');
  pad.style.setProperty('--cols', String(n === 4 ? 2 : 3));
  pad.style.setProperty('--phone', String(n <= 6 ? n : Math.ceil(n / 2)));
  pad.style.setProperty('--rows', String(Math.ceil(n / (n === 4 ? 2 : 3))));
  pad.replaceChildren(...Array.from({ length: n }, (_, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'key' + (i + 1);
    b.textContent = String(i + 1);
    b.onclick = () => put(i + 1);
    return b;
  }));
  const box = blockShape(n) ? 'Block' : 'Gebiet';
  $('what').textContent = `${MODES[g.p.mode]} ${n} × ${n}, ${LEVELS[g.p.level]}`;
  $('rules').textContent = `Jede Zahl von 1 bis ${n} steht in jeder Zeile, jeder Spalte und jedem ${box} genau einmal.` + ({
    classic: '',
    killer: ' Die Zahlen in einem gestrichelten Käfig ergeben die kleine Summe, ohne Wiederholung im Käfig.',
    kropki: ' Weißer Punkt: Die Nachbarn unterscheiden sich um 1. Schwarzer Punkt: Einer ist das Doppelte des anderen. Kein Punkt: keins von beidem. Zwischen 1 und 2 kann jede Farbe stehen.',
  })[g.p.mode];
  showPrefs();
  render();
}

// ---------- Anzeige ----------
function showCover(text: string, buttons: [string, () => void][] = [], kind = '', extra = '') {
  cover.className = 'cover ' + kind;
  const p = document.createElement('p'); p.className = 'big'; p.textContent = text;
  cover.replaceChildren(p);
  if (extra) { const e = document.createElement('p'); e.textContent = extra; cover.append(e); }
  const row = document.createElement('div'); row.className = 'row';
  for (const [label, act] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = act; row.append(b); }
  if (buttons.length) cover.append(row);
  cover.hidden = false;
}

function showPrefs(info = 'Anklicken, dann die neue Taste drücken.') {
  const k = Object.fromEntries(actions.map(a => [a, keyName(prefs.keys[a])])) as Record<Action, string>;
  for (const a of actions) {
    const b = $('bind-' + a);
    b.textContent = catching === a ? '…' : k[a];
    b.classList.toggle('catching', catching === a);
    b.setAttribute('aria-label', `${ACTIONS[a]}: ${catching === a ? 'neue Taste drücken' : k[a]}`);
    $(a).title = `${ACTIONS[a]} (${k[a]})`;
  }
  $('keyinfo').textContent = info;
  $<HTMLInputElement>('showerr').checked = prefs.errors;
  $<HTMLInputElement>('guide').checked = prefs.guide;
  $('keys').textContent = `Tastatur: Pfeile bewegen, ${actions.map(a => `${k[a]} = ${ACTIONS[a]}`).join(', ')}. Entf löscht ebenfalls.${(game?.p.size ?? 9) > 9 ? ' Für 10 und mehr beide Ziffern zügig tippen.' : ''}`;
}

function render() {
  if (!game || !topo) return;
  const { p, v, notes, done } = game, n = p.size;
  const view = { p, v, notes, sel, sees: topo.sees, showErrors: prefs.errors, guide: prefs.guide, fresh: justSet, open: -1 };
  if (waiting) { // die getippte 1 schon zeigen, aber noch nicht bewerten
    if (!noting) { view.v = v.slice(); view.v[sel] = 1; view.open = sel; }
    else if (!v[sel]) { view.notes = notes.slice(); view.notes[sel] ^= 1; }
  }
  draw(svg, view);
  justSet = -1;
  for (let d = 1; d <= n; d++) {
    const left = n - v.filter(x => x === d).length, b = $<HTMLButtonElement>('key' + d);
    b.disabled = done || paused;
    b.classList.toggle('full', left <= 0);
    b.setAttribute('aria-label', left > 0 ? String(d) : `${d}, vollständig`);
  }
  $('pad').classList.toggle('noting', noting);
  $('notes').setAttribute('aria-pressed', String(noting));
  $('notestate').textContent = noting ? 'AN' : 'AUS';
  $<HTMLButtonElement>('undo').disabled = !undo.length || done || paused;
  $<HTMLButtonElement>('redo').disabled = !redo.length || done || paused;
  for (const id of ['notes', 'erase', 'hint', 'pause']) $<HTMLButtonElement>(id).disabled = done || (paused && id !== 'pause');
  const left = tipsLeft();
  $('tipsleft').textContent = String(left);
  $('hint').setAttribute('aria-label', `Tipp, noch ${left}`);
  if (!left && !openTip()) $<HTMLButtonElement>('hint').disabled = true;
  $('pause').setAttribute('aria-label', paused ? 'Weiterspielen' : 'Pause');
  $('pause').querySelector('path')!.setAttribute('d', paused ? 'M8 5l11 7-11 7z' : 'M8 5v14M16 5v14');
  $('time').textContent = clock(game.secs);
  $('overview').hidden = !game.win;
  $('filled').textContent = `${v.filter(Boolean).length}/${n * n}`;
  $('errors').textContent = `${game.errors}/${LIVES}`;
  $('errbox').hidden = !prefs.errors;
}

// ---------- Züge ----------
const active = () => !!game && !game.done && !paused && !busy;
function remember() {
  undo.push({ v: game!.v.slice(), notes: game!.notes.slice() });
  if (undo.length > 500) undo.shift();
  redo = []; hinted = -1; say('');
}

function write(cell: number, d: number) {
  justSet = cell;
  game!.v[cell] = d; game!.notes[cell] = 0;
  for (const x of topo!.peers[cell]) game!.notes[x] &= ~(1 << (d - 1));
}

function put(d: number) {
  flush();
  if (!active() || sel < 0 || d > game!.p.size || game!.p.givens[sel]) return;
  if (noting) {
    if (game!.v[sel]) return;
    remember();
    game!.notes[sel] ^= 1 << (d - 1);
  } else {
    remember();
    if (game!.v[sel] === d) game!.v[sel] = 0;
    else {
      write(sel, d);
      if (prefs.errors && d !== game!.p.solution[sel] && ++game!.errors >= LIVES) { lose(); return; }
    }
  }
  after();
}

/** Wartende 1 eintragen */
function flush() {
  if (!waiting) return;
  forget();
  put(1);
}
/** Wartende 1 verwerfen */
function forget() { clearTimeout(waiting); waiting = 0; }

function erase() {
  if (waiting) { forget(); render(); return; }
  if (!active() || sel < 0 || game!.p.givens[sel] || (!game!.v[sel] && !game!.notes[sel])) return;
  remember();
  game!.v[sel] = 0; game!.notes[sel] = 0;
  after();
}

function step(from: Snap[], to: Snap[]) {
  if (waiting) { forget(); render(); return; }
  if (!active() || !from.length) return;
  to.push({ v: game!.v, notes: game!.notes });
  Object.assign(game!, from.pop());
  hinted = -1; say('');
  after();
}

function after() {
  const g = game!;
  if (!g.v.includes(0)) {
    const wrong = g.v.filter((d, i) => d !== g.p.solution[i]).length;
    if (wrong) say(wrong === 1 ? 'Ein Feld stimmt noch nicht.' : `${wrong} Felder stimmen noch nicht.`);
    else win();
  }
  render(); save();
}

function win() {
  const g = game!, { mode, size, level } = g.p, key = [mode, size, level].join('-');
  g.done = true; g.tip = null; sel = -1; say('');
  const run = { mode, size, level, secs: g.secs, errors: g.errors, hints: g.hints };
  g.win = { t: Date.now(), ...run, points: points(run) };
  wins = [...store.get('history', wins), g.win];
  store.set('history', wins);
  const best = store.get<Record<string, number>>('best', {});
  if (!g.hints && (best[key] === undefined || g.secs < best[key])) { best[key] = g.secs; store.set('best', best); }
  setTimeout(() => { if (game === g && !openDialog()) showResult(); }, 600);
}

// ---------- Übersicht nach dem Sieg ----------
const num = (x: number) => x.toLocaleString('de-DE');
const ICONS = {
  bars: 'M5 20v-5M12 20V10M19 20V4', grid: 'M4 4h16v16H4zM4 9.300h16M4 14.700h16M9.300 4v16M14.700 4v16',
  time: 'M12 6a7.500 7.500 0 100 15 7.500 7.500 0 000-15zM12 13.500V10M10 2.500h4', cup: 'M8 4h8v6a4 4 0 01-8 0zM8 6H4.500c0 3 1.500 5 4 5M16 6h3.500c0 3-1.500 5-4 5M12 14v4M8.500 20.500h7',
  cross: 'M6 6l12 12M18 6L6 18', bulb: 'M9 17.500h6M10 21h4M9 17.500c0-3-3-4-3-8a6 6 0 0112 0c0 4-3 5-3 8',
};
function rows(id: string, list: [label: string, value: string, badge?: string, icon?: string][]) {
  $(id).replaceChildren(...list.map(([label, value, badge, icon]) => {
    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    if (icon) {
      const ns = 'http://www.w3.org/2000/svg', i = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
      i.setAttribute('class', 'ic'); i.setAttribute('viewBox', '0 0 24 24'); i.setAttribute('aria-hidden', 'true');
      path.setAttribute('d', icon); i.append(path); dt.append(i);
    }
    dt.append(label);
    if (badge) { const b = document.createElement('span'); b.className = 'badge'; b.textContent = badge; dd.append(b); }
    dd.append(value);
    row.append(dt, dd);
    return row;
  }));
}
function showResult() {
  const w = game?.win;
  if (!w) return;
  // Stand zum Zeitpunkt des Sieges, auch wenn die Seite später neu geladen wird
  const all = store.get('history', wins), sum = totals(all, w.t), r = rank(all, w), best = store.get<Record<string, number>>('best', {})[[w.mode, w.size, w.level].join('-')];
  $('points').textContent = num(w.points);
  rows('sumrows', [['Heute', num(sum.day), '+' + num(w.points)], ['Diese Woche', num(sum.week)], ['Dieser Monat', num(sum.month)], ['Gesamt', num(sum.all)]]);
  $('rankof').textContent = `${MODES[w.mode]} ${w.size} × ${w.size}, ${LEVELS[w.level]}`;
  rows('rankrows', [['Platzierung', `${r.place} von ${r.of}`, r.place === 1 && r.of > 1 ? 'Rekord' : undefined], ['Beste Punktzahl', num(r.top)]]);
  rows('statrows', [
    ['Schwierigkeit', LEVELS[w.level], undefined, ICONS.bars],
    ['Raster', `${MODES[w.mode]} ${w.size} × ${w.size}`, undefined, ICONS.grid],
    ['Zeit', clock(w.secs), undefined, ICONS.time],
    ['Bestzeit ohne Tipps', best === undefined ? '–' : clock(best), !w.hints && best === w.secs ? 'Neu' : undefined, ICONS.cup],
    ['Fehler', prefs.errors || w.errors ? String(w.errors) : 'nicht gezählt', undefined, ICONS.cross],
    ['Tipps', `${w.hints} von ${TIPS}`, undefined, ICONS.bulb],
  ]);
  $<HTMLDialogElement>('result').showModal();
}

function lose() {
  const g = game!;
  g.done = g.lost = true; say('');
  showLost(); render(); save();
}
function showLost() {
  showCover('Verloren', [['Nochmal versuchen', () => begin(game!.p)], ['Neues Spiel', openNew]], 'win lost', 'Das war der dritte Fehler.');
}

const tipsLeft = () => Math.max(0, TIPS - (game?.hints ?? 0));
const openTip = () => (game?.tip && !game.v[game.tip.cell] ? game.tip : null);

/** Ein Tipp zeigt Feld und Begründung und kostet einen von drei. Noch einmal gedrückt trägt er die Zahl ohne weitere Kosten ein. */
function hint() {
  flush();
  if (!active()) return;
  const g = game!, none = () => say(`Alle ${TIPS} Tipps sind verbraucht.`);
  const wrong = g.v.findIndex((d, i) => d && d !== g.p.solution[i]);
  if (wrong >= 0) {
    if (!prefs.errors) { // sonst ist der Fehler ohnehin schon rot
      if (hinted === wrong && sel === wrong) return;
      if (!tipsLeft()) { none(); return; }
      g.hints++;
    }
    sel = hinted = wrong;
    say('Die Zahl im markierten Feld stimmt nicht.'); render(); save();
    return;
  }
  const open = openTip();
  if (open && hinted === open.cell && sel === hinted) {
    remember(); g.tip = null;
    write(open.cell, g.p.solution[open.cell]);
    after();
    return;
  }
  if (!open) {
    if (!tipsLeft()) { none(); return; }
    const s = nextStep(topo!, g.v);
    const why = !s ? 'Dieses Feld lässt sich als Nächstes lösen.' : s.tech === 'hiddenSingle'
      ? 'Eine Zahl kann in ihrer Zeile, Spalte oder ihrem Gebiet nur noch hier stehen.'
      : 'In dieses Feld passt nur noch eine Zahl.';
    g.hints++;
    g.tip = { cell: s ? s.cells[0] : g.v.indexOf(0), why: `${why}${s?.via ? ` Dabei hilft: ${TECH[s.via]}.` : ''} Noch einmal „Tipp“ trägt sie ein.` };
  }
  sel = hinted = g.tip!.cell;
  say(g.tip!.why);
  render(); save();
}

function pause(on = !paused) {
  flush();
  if (!game || game.done || busy || on === paused) return;
  paused = on;
  if (on) showCover('Pause', [['Weiterspielen', () => pause(false)]]); else cover.hidden = true;
  render(); save();
}

// ---------- Ereignisse ----------
seg('modes', 'mode', Object.entries(MODES) as [Mode, string][], m => { want.mode = m; showSetup(); });
seg('levels', 'level', ([1, 2, 3, 4] as Level[]).map(l => [l, LEVELS[l]] as [Level, string]), l => { want.level = l; showSetup(); });
$('smaller').onclick = () => { if (want.size > MIN) want.size--; showSetup(); };
$('larger').onclick = () => { if (want.size < MAX) want.size++; showSetup(); };
function openNew() {
  flush();
  $('replace').hidden = !game || game.done || !game.v.some((d, i) => d !== game!.p.givens[i]);
  showSetup();
  $<HTMLDialogElement>('newgame').showModal();
}
$('setup').onsubmit = e => { e.preventDefault(); $<HTMLDialogElement>('newgame').close(); fresh(); };
$('open').onclick = openNew;
$('overview').onclick = showResult;
$('openhelp').onclick = () => { flush(); $<HTMLDialogElement>('help').showModal(); };
$('openprefs').onclick = () => { flush(); catching = null; showPrefs(); $<HTMLDialogElement>('prefs').showModal(); };
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-close]')) b.onclick = () => b.closest('dialog')!.close();

svg.addEventListener('pointerdown', e => {
  if (!game || !active()) return;
  const c = cellAt(svg, game.p.size, e);
  if (c >= 0) { flush(); sel = c; render(); }
});
const toggleNotes = () => { flush(); if (active()) { noting = !noting; render(); } };
const DO: Record<Action, () => void> = { notes: toggleNotes, erase, hint, undo: () => step(undo, redo), redo: () => step(redo, undo) };
for (const a of actions) $(a).onclick = DO[a];
$('resultnew').onclick = () => { $<HTMLDialogElement>('result').close(); openNew(); };
$('pause').onclick = () => pause();
$('showerr').onchange = () => { prefs.errors = $<HTMLInputElement>('showerr').checked; store.set('prefs', prefs); render(); };

$('guide').onchange = () => { prefs.guide = $<HTMLInputElement>('guide').checked; store.set('prefs', prefs); render(); };

// Hintergrund
seg('colors', 'color', Object.entries(COLORS) as [Color, string][], c => { prefs.color = c; look(); store.set('prefs', prefs); });
seg('patterns', 'pattern', Object.entries(PATTERNS) as [Pattern, string][], p => { prefs.pattern = p; look(); store.set('prefs', prefs); });
for (const c of Object.keys(COLORS)) $('color-' + c).parentElement!.dataset.color = c;
for (const p of Object.keys(PATTERNS) as Pattern[]) applyPattern($('pattern-' + p).parentElement!, p);
$<HTMLInputElement>('color-' + prefs.color).checked = true;
$<HTMLInputElement>('pattern-' + prefs.pattern).checked = true;

// Tasten neu belegen
for (const a of actions) {
  const row = document.createElement('div'), b = document.createElement('button');
  b.type = 'button'; b.id = 'bind-' + a; b.className = 'bind';
  b.onclick = () => { b.focus(); catching = catching === a ? null : a; showPrefs(catching ? `Neue Taste für „${ACTIONS[a]}“ drücken (Esc bricht ab).` : undefined); };
  b.onblur = () => { if (catching === a) { catching = null; showPrefs(); } };
  // die Leertaste löst beim Loslassen sonst gleich wieder einen Klick aus
  b.onkeyup = e => { if (e.key === ' ') e.preventDefault(); };
  row.append(ACTIONS[a], b);
  $('binds').append(row);
}
$('prefs').addEventListener('keydown', e => {
  if (!catching || e.key === 'Tab') return;
  e.preventDefault();
  if (e.key === 'Escape') { catching = null; showPrefs(); return; }
  const k = e.key.toLowerCase();
  if (['shift', 'control', 'alt', 'meta', 'capslock'].includes(k)) return;
  if (k.length !== 1 || /[0-9]/.test(k) || e.metaKey || e.ctrlKey) {
    showPrefs(/^[0-9]$/.test(k) ? 'Ziffern sind für die Eingabe reserviert. Bitte eine andere Taste.' : 'Das geht nicht. Bitte einen Buchstaben, ein Zeichen oder die Leertaste drücken.');
    return;
  }
  const a = catching, other = bind(prefs.keys, a, k);
  catching = null; store.set('prefs', prefs);
  showPrefs(other ? `Getauscht: „${ACTIONS[other]}“ liegt jetzt auf ${keyName(prefs.keys[other])}.` : 'Gespeichert.');
});

document.addEventListener('keydown', e => {
  if (openDialog() || !game) return;
  const k = e.key.toLowerCase(), n = game.p.size;
  if (e.metaKey || e.ctrlKey) {
    if (k === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); }
    else if (k === 'y') { e.preventDefault(); step(redo, undo); }
    return;
  }
  if (e.altKey) return;
  const move = { arrowup: -n, arrowdown: n, arrowleft: -1, arrowright: 1 }[k];
  const act = actions.find(a => prefs.keys[a] === k);
  if (act) {
    e.preventDefault();
    if (k === ' ') svg.focus({ preventScroll: true }); // sonst drückt die Leertaste den zuletzt benutzten Knopf
    if (!e.repeat || act === 'undo' || act === 'redo') DO[act]();
  } else if (move !== undefined) {
    if (!active()) return;
    e.preventDefault();
    flush();
    if (!active()) return;
    if (sel < 0) sel = 0;
    else if (Math.abs(move) === 1) sel = sel - (sel % n) + ((sel % n) + move + n) % n;
    else sel = (sel + move + n * n) % (n * n);
    svg.focus({ preventScroll: true });
    render();
  } else if (/^[0-9]$/.test(k)) {
    const d = Number(k);
    if (waiting && d + 10 <= n) { forget(); put(10 + d); }
    else if (d === 1 && n > 9 && !e.repeat) {
      flush();
      if (!active() || sel < 0 || game.p.givens[sel]) return;
      waiting = window.setTimeout(flush, 700);
      render();
    } else if (d) put(d);
  } else if (k === 'backspace' || k === 'delete') { e.preventDefault(); erase(); }
});

setInterval(() => {
  if (!active() || document.hidden || openDialog()) return;
  game!.secs++;
  $('time').textContent = clock(game!.secs);
  if (game!.secs % 5 === 0) save();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); save(); } });

// ---------- Als App installieren ----------
// Eigene Website: Chrome, Edge und Android melden, wenn die Seite installierbar ist
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  const b = $<HTMLButtonElement>('install'), ask = e as Event & { prompt(): Promise<unknown> };
  b.title = 'Als App installieren';
  b.setAttribute('aria-label', b.title);
  b.hidden = false;
  b.onclick = () => { b.hidden = true; void ask.prompt(); };
});

// ---------- Als Desktop-App über Claude (nur innerhalb von Claude verfügbar) ----------
function appIcon(): string {
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = c.height = 256;
  x.fillStyle = '#2b3f9e'; x.beginPath(); x.roundRect(0, 0, 256, 256, 56); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(44, 44, 168, 168, 14); x.fill();
  x.fillStyle = '#e2472b'; x.fillRect(128, 44, 42, 84); x.fillRect(170, 86, 42, 42);
  x.strokeStyle = '#141a3a'; x.lineWidth = 5; x.beginPath();
  for (const k of [86, 128, 170]) { x.moveTo(k, 44); x.lineTo(k, 212); x.moveTo(44, k); x.lineTo(212, k); }
  x.stroke();
  return c.toDataURL('image/png');
}

window.claude?.use?.('desktop').then(async d => {
  d?.app?.dock.setIcon(appIcon()).catch(() => {});
  const state = await d?.install?.state();
  const open = state === 'installed' && !d.app && d.install.open;
  if (!open && state !== 'available') return;
  const b = $<HTMLButtonElement>('install');
  b.title = open ? 'App öffnen' : 'Als App installieren';
  b.setAttribute('aria-label', b.title);
  b.hidden = false;
  b.onclick = () => d.install[open ? 'open' : 'request']().then((r: string) => { if (r === 'installed') b.hidden = true; }, () => {});
}).catch(() => {});

function boot(data: { game?: Game | null } | null | undefined) {
  showSetup();
  const saved = data?.game ?? store.get<Game | null>('game', null);
  if (saved?.p && saved.p.solution?.length === saved.v?.length) {
    start(saved);
    if (saved.done) { sel = -1; render(); if (saved.lost) showLost(); }
  } else fresh();
}
// Spielstand behalten, wenn die veröffentlichte Seite im Betrieb aktualisiert wird
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ game }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
