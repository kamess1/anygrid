import type { Level, Mode, Puzzle } from './types.ts';
import { blockShape } from './layout.ts';
import { Topology } from './logic.ts';
import { generate, maxLevel, type Options } from './generate.ts';
import { cellAt, draw } from './board.ts';
import { points, rank, totals, type Win } from './score.ts';
import { applyPattern, COLORS, PATTERNS, type Color, type Pattern } from './theme.ts';
import { dailyOptions, dayDate, dayKey } from './daily.ts';
import { buy, coins, owns, PRICES, reward, type Item, type Wallet } from './shop.ts';
import { browserLang, TEXTS, type Lang } from './i18n.ts';

declare const WORKER_SRC: string;
declare global { interface Window { claude?: { use?: (name: string) => Promise<any>; hot?: { data?: any; ready?: (f: (d: any) => void) => void; snapshot?: (f: () => unknown) => void } } } }

const MIN = 4, MAX = 12, LIVES = 3, TIPS = 3;

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const store = {
  get<T>(k: string, or: T): T { try { return JSON.parse(localStorage.getItem('sudoku.' + k)!) ?? or; } catch { return or; } },
  set(k: string, v: unknown) { try { localStorage.setItem('sudoku.' + k, JSON.stringify(v)); } catch { /* ohne Speicher weiterspielen */ } },
};

interface Game { p: Puzzle; v: number[]; notes: number[]; secs: number; hints: number; errors: number; done: boolean; lost: boolean; /** Felder, für die schon ein Tipp bezahlt ist */ tipped: number[]; /** Tag der Challenge, zum Beispiel 2026-12-17 */ daily?: string; win?: Win }
type Snap = Pick<Game, 'v' | 'notes'>;

const want = store.get('setup', { mode: 'classic' as Mode, size: 11, level: 2 as Level, tall: false });
let game: Game | null = null, topo: Topology | null = null;
let undo: Snap[] = [], redo: Snap[] = [];
let sel = -1, noting = false, paused = false, busy = false;

// ---------- Einstellungen ----------
const actions = ['notes', 'erase', 'hint', 'undo', 'redo'] as const;
type Action = (typeof actions)[number];
const bigDigits = { d10: 10, d11: 11, d12: 12 } as const;
type Key = Action | keyof typeof bigDigits;
const bindable = [...actions, 'd10', 'd11', 'd12'] as const;
type Keys = Record<Key, string>;
// „code:“ meint die Taste an ihrem Platz, unabhängig von der Beschriftung: die zwei rechts neben der 0,
// auf deutschen Tastaturen ß und ´, auf englischen - und =. Akzenttasten wie ´ melden kein Zeichen, nur ihren Platz.
const KEYS: Keys = { notes: 'n', erase: 'e', hint: 't', undo: 'z', redo: 'y', d10: '0', d11: 'code:Minus', d12: 'code:Equal' };
interface Prefs { lang: Lang; errors: boolean; guide: boolean; keys: Keys; color: Color; pattern: Pattern }
const wallet = loadWallet();
const prefs = loadPrefs();
let t = TEXTS[prefs.lang];
function loadWallet(): Wallet { const w = store.get<Partial<Wallet>>('wallet', {}); return { days: w.days ?? [], owned: w.owned ?? [] }; }
function loadPrefs(): Prefs {
  const old = store.get<Partial<Prefs> & { noteKey?: string }>('prefs', {}), keys = { ...KEYS };
  if (old.keys) Object.assign(keys, old.keys);
  else if (old.noteKey) bind(keys, 'notes', old.noteKey); // Einstellung aus der Vorversion
  return {
    lang: old.lang && old.lang in TEXTS ? old.lang : browserLang(),
    errors: old.errors ?? true, guide: old.guide ?? true, keys,
    color: old.color && COLORS.includes(old.color) && owns(wallet, old.color) ? old.color : 'indigo',
    pattern: old.pattern && PATTERNS.includes(old.pattern) && owns(wallet, old.pattern) ? old.pattern : 'wellen',
  };
}
/** Belegt eine Taste; hatte eine andere Funktion sie schon, tauschen beide. */
function bind(keys: Keys, a: Key, k: string, code = ''): Key | undefined {
  const other = bindable.find(x => x !== a && (keys[x] === k || keys[x] === 'code:' + code));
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

let justSet = -1, catching: Key | null = null;
let wins: Win[] = [];
// „1" auf großen Rastern: kurz warten, ob daraus 10, 11 oder 12 wird. Sonst zählte schon die 1 als Fehler.
let waiting = 0;

const svg = $<SVGSVGElement>('board'), cover = $('cover');
const clock = (s: number) => (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
// Meldungen als Funktion, damit sie beim Umschalten der Sprache neu erscheinen
let told = () => '';
const say = (f: (() => string) | '') => { told = f || (() => ''); $('msg').textContent = told(); };
const openDialog = () => document.querySelector('dialog[open]');
let keyboard: Map<string, string> | null = null; // Beschriftung der Tasten, soweit der Browser sie verrät
const keyName = (k: string) => {
  if (k === ' ') return t.space;
  const at = k.startsWith('code:') ? k.slice(5) : '', name = at ? keyboard?.get(at) ?? t.keyAt[at as 'Minus'] ?? at : k, up = name.toUpperCase();
  return up.length === 1 ? up : name; // aus ß würde sonst SS
};
// Die Challenge hat einen eigenen Speicherplatz, damit das normale Spiel erhalten bleibt
const save = () => { if (game) store.set(game.daily ? 'daily' : 'game', game); };

// ---------- Auswahl ----------
const live: (() => void)[] = [];
function seg<T extends string | number>(id: string, name: string, items: readonly T[], label: (v: T) => string, pick: (v: T) => void) {
  for (const value of items) {
    const l = document.createElement('label'), i = document.createElement('input'), text = document.createTextNode('');
    i.type = 'radio'; i.name = name; i.value = String(value); i.id = `${name}-${value}`;
    i.onchange = () => pick(value);
    live.push(() => { text.data = label(value); });
    l.append(i, text);
    $(id).append(l);
  }
}

function showSetup() {
  const top = maxLevel(want.size, want.mode), box = blockShape(want.size, want.tall);
  if (want.level > top) want.level = top;
  $<HTMLInputElement>('mode-' + want.mode).checked = true;
  for (const lv of [1, 2, 3, 4]) $<HTMLInputElement>('level-' + lv).disabled = lv > top;
  $<HTMLInputElement>('level-' + want.level).checked = true;
  $('size').textContent = `${want.size} × ${want.size}`;
  $('shape').textContent = box ? '' : t.jigsaw;
  $('shapes').hidden = !box || box[0] === box[1];
  for (const tall of [0, 1]) {
    const [h, w] = blockShape(want.size, !!tall) ?? [1, 1], i = $<HTMLInputElement>('shape-' + tall), l = i.parentElement!;
    i.checked = want.tall === !!tall;
    i.setAttribute('aria-label', t.blockSize(h, w));
    l.lastChild!.nodeValue = `${h}×${w}`;
    l.style.setProperty('--ratio', String(w / h));
  }
  $('levelnote').textContent = top < 4 ? t.moreLevels : '';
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

async function create(o: Options, daily?: string) {
  if (busy) return;
  flush();
  if (game) save();
  busy = true;
  $<HTMLButtonElement>('new').disabled = true;
  const wait = setTimeout(() => showCover(t.making), 200);
  const p = await make(o);
  clearTimeout(wait);
  busy = false;
  $<HTMLButtonElement>('new').disabled = false;
  begin(p, daily);
  say(daily || p.tier === p.level ? '' : () => t.offLevel(p.tier < p.level));
}
const fresh = () => create({ ...want });

/** Startet ein Rätsel von vorn */
function begin(p: Puzzle, daily?: string) {
  start({ p, v: p.givens.slice(), notes: new Array(p.size ** 2).fill(0), secs: 0, hints: 0, errors: 0, done: false, lost: false, tipped: [], daily });
  say(''); save();
}

function start(g: Game) {
  forget();
  g.errors ??= 0; g.lost ??= false; g.tipped ??= []; // Spielstände aus älteren Versionen
  game = g; topo = new Topology(g.p);
  store.set('slot', g.daily ? 'daily' : 'game');
  undo = []; redo = []; paused = false;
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
  relabel();
  render();
}

// ---------- Sprache ----------
/** Setzt alle Beschriftungen in der gewählten Sprache */
function relabel() {
  document.documentElement.lang = prefs.lang;
  const ui = t.ui as Record<string, string>;
  for (const e of document.querySelectorAll<HTMLElement>('[data-t]')) e.textContent = ui[e.dataset.t!];
  for (const e of document.querySelectorAll<HTMLElement>('[data-label]')) {
    e.setAttribute('aria-label', ui[e.dataset.label!]);
    if (e.classList.contains('round')) e.title = ui[e.dataset.label!];
  }
  for (const f of live) f();
  showSetup(); showPrefs(); showWallet();
  $('msg').textContent = told();
  if (!game) return;
  const { mode, size, level } = game.p;
  $('what').textContent = (game.daily ? t.challenge + ': ' : '') + `${t.modes[mode]} ${size} × ${size}, ${t.levels[level]}`;
  $('rules').textContent = t.rules(size, !!blockShape(size)) + t.modeRules[mode];
  if (paused) showPaused(); else if (game.lost) showLost();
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

function showPrefs(info = t.keyInfo) {
  const k = Object.fromEntries(bindable.map(a => [a, keyName(prefs.keys[a])])) as Keys, n = game?.p.size ?? 9;
  for (const a of bindable) {
    const b = $('bind-' + a);
    b.textContent = catching === a ? '…' : k[a];
    b.classList.toggle('catching', catching === a);
    b.setAttribute('aria-label', `${t.actions[a]}: ${catching === a ? t.keyWaiting : k[a]}`);
    if (a in bigDigits) {
      const pad = document.getElementById('key' + bigDigits[a as keyof typeof bigDigits]);
      if (pad) pad.title = k[a];
      continue;
    }
    $(a).title = `${t.actions[a]} (${k[a]})`;
    $(a).setAttribute('aria-label', t.actions[a]);
  }
  $('keyinfo').textContent = info;
  $<HTMLInputElement>('showerr').checked = prefs.errors;
  $<HTMLInputElement>('guide').checked = prefs.guide;
  $('keys').textContent = t.keys(actions.map(a => `${k[a]} = ${t.actions[a]}`).join(', '), Object.entries(bigDigits).filter(([, d]) => d <= n).map(([a, d]) => `${k[a as Key]} = ${d}`).join(', '));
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
    b.setAttribute('aria-label', left > 0 ? String(d) : t.digitFull(d));
  }
  $('pad').classList.toggle('noting', noting);
  $('notes').setAttribute('aria-pressed', String(noting));
  $('notestate').textContent = noting ? t.on : t.off;
  $<HTMLButtonElement>('undo').disabled = !undo.length || done || paused;
  $<HTMLButtonElement>('redo').disabled = !redo.length || done || paused;
  for (const id of ['notes', 'erase', 'hint', 'pause']) $<HTMLButtonElement>(id).disabled = done || (paused && id !== 'pause');
  const left = tipsLeft();
  $('tipsleft').textContent = String(left);
  $('hint').setAttribute('aria-label', t.hintsLeft(left));
  if (!left) $<HTMLButtonElement>('hint').disabled = true;
  $('pause').setAttribute('aria-label', paused ? t.resume : t.pause);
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
  redo = []; say('');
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
  say('');
  after();
}

function after() {
  const g = game!;
  if (!g.v.includes(0)) {
    const wrong = g.v.filter((d, i) => d !== g.p.solution[i]).length;
    if (wrong) say(() => t.wrongCells(wrong));
    else win();
  }
  render(); save();
}

function win() {
  const g = game!, { mode, size, level } = g.p, key = [mode, size, level].join('-');
  g.done = true; sel = -1; say('');
  const run = { mode, size, level, secs: g.secs, errors: g.errors, hints: g.hints };
  g.win = { t: Date.now(), ...run, points: points(run) };
  wins = [...store.get('history', wins), g.win];
  store.set('history', wins);
  const best = store.get<Record<string, number>>('best', {});
  if (!g.hints && (best[key] === undefined || g.secs < best[key])) { best[key] = g.secs; store.set('best', best); }
  if (g.daily && reward(wallet, g.daily)) { store.set('wallet', wallet); g.win.coin = true; showWallet(); }
  setTimeout(() => { if (game === g && !openDialog()) showResult(); }, 600);
}

// ---------- Übersicht nach dem Sieg ----------
const num = (x: number) => x.toLocaleString(t.locale);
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
  $('coinwon').hidden = !w.coin;
  $('coinwon').querySelector('span')!.textContent = t.coinWon(coins(wallet));
  rows('sumrows', [[t.today, num(sum.day), '+' + num(w.points)], [t.week, num(sum.week)], [t.month, num(sum.month)], [t.total, num(sum.all)]]);
  $('rankof').textContent = `${t.modes[w.mode]} ${w.size} × ${w.size}, ${t.levels[w.level]}`;
  rows('rankrows', [[t.place, t.of(r.place, r.of), r.place === 1 && r.of > 1 ? t.record : undefined], [t.topScore, num(r.top)]]);
  rows('statrows', [
    [t.ui.level, t.levels[w.level], undefined, ICONS.bars],
    [t.ui.grid, `${t.modes[w.mode]} ${w.size} × ${w.size}`, undefined, ICONS.grid],
    [t.ui.time, clock(w.secs), undefined, ICONS.time],
    [t.bestTime, best === undefined ? '–' : clock(best), !w.hints && best === w.secs ? t.isNew : undefined, ICONS.cup],
    [t.ui.mistakes, prefs.errors || w.errors ? String(w.errors) : t.notCounted, undefined, ICONS.cross],
    [t.hints, t.of(w.hints, TIPS), undefined, ICONS.bulb],
  ]);
  $<HTMLDialogElement>('result').showModal();
}

function lose() {
  const g = game!;
  g.done = g.lost = true; say('');
  showLost(); render(); save();
}
function showLost() {
  showCover(t.lost, [[t.retry, () => begin(game!.p, game!.daily)], [t.ui.newGame, openNew]], 'win lost', t.lostInfo);
}

const tipsLeft = () => Math.max(0, TIPS - (game?.hints ?? 0));

/** Ein Tipp trägt im ausgewählten Feld die richtige Zahl ein und kostet einen von drei. */
function hint() {
  flush();
  if (!active()) return;
  const g = game!, c = sel, d = g.p.solution[c];
  if (c < 0 || g.p.givens[c] || (prefs.errors && g.v[c] === d)) { say(() => t.hintPick); return; }
  const paid = g.tipped.includes(c); // nach Rückgängig nicht noch einmal bezahlen
  if (!paid && !tipsLeft()) { say(() => t.noHints(TIPS)); return; }
  if (!paid) { g.hints++; g.tipped.push(c); }
  if (g.v[c] === d) { say(() => t.hintRight); render(); save(); return; }
  remember();
  write(c, d);
  say(() => t.hintDone(d));
  after();
}

function pause(on = !paused) {
  flush();
  if (!game || game.done || busy || on === paused) return;
  paused = on;
  if (on) showPaused(); else cover.hidden = true;
  render(); save();
}
function showPaused() { showCover(t.pause, [[t.resume, () => pause(false)]]); }

// ---------- Ereignisse ----------
seg('modes', 'mode', ['classic', 'killer', 'kropki'] as const, m => t.modes[m], m => { want.mode = m; showSetup(); });
seg('shapes', 'shape', [0, 1] as const, () => '', v => { want.tall = !!v; showSetup(); });
seg('levels', 'level', [1, 2, 3, 4] as const, l => t.levels[l], l => { want.level = l; showSetup(); });
$('smaller').onclick = () => { if (want.size > MIN) want.size--; showSetup(); };
$('larger').onclick = () => { if (want.size < MAX) want.size++; showSetup(); };
function openNew() {
  flush();
  const g = game?.daily ? store.get<Game | null>('game', null) : game;
  $('replace').hidden = !g || g.done || !g.v.some((d, i) => d !== g.p.givens[i]);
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

// ---------- Tägliche Challenge ----------
const savedDaily = (key: string) => { const g = game?.daily ? game : store.get<Game | null>('daily', null); return g?.daily === key ? g : null; };
function openDaily() {
  flush();
  const key = dayKey(), o = dailyOptions(key), g = savedDaily(key), here = !!g && g === game;
  $('dailydate').textContent = dayDate(key).toLocaleDateString(t.locale, { weekday: 'long', day: 'numeric', month: 'long' });
  $('dailywhat').textContent = `${t.modes[o.mode]} ${o.size} × ${o.size}, ${t.levels[o.level]}`;
  $('dailystate').textContent = wallet.days.includes(key) ? t.dailyDone : t.dailyOpen;
  $('dailygo').textContent = !g ? t.dailyStart : g.done && !g.lost ? t.dailyView : t.dailyGoOn;
  $('dailyback').hidden = !game?.daily; $('dailycancel').hidden = !!game?.daily;
  $('dailygo').onclick = () => {
    $<HTMLDialogElement>('daily').close();
    if (here) return;
    if (g) resume(g); else create(o, key);
  };
  $<HTMLDialogElement>('daily').showModal();
}
/** Wechselt zu einem gespeicherten Spiel */
function resume(g: Game) {
  if (busy) return;
  if (game) save();
  say('');
  start(g);
  if (g.done) { sel = -1; render(); }
}
$('opendaily').onclick = openDaily;
$('dailyback').onclick = () => {
  $<HTMLDialogElement>('daily').close();
  const g = store.get<Game | null>('game', null);
  if (g?.p) resume(g); else openNew();
};

// ---------- Coins und Shop ----------
/** Kontostand, freigeschaltete Auswahl und Punkt an der offenen Challenge */
function showWallet() {
  const n = coins(wallet);
  $('balance').textContent = String(n);
  $('openshop').title = `${t.ui.shop}: ${t.coins(n)}`;
  $('openshop').setAttribute('aria-label', $('openshop').title);
  $('shopbalance').textContent = t.coins(n);
  $('dailydot').hidden = wallet.days.includes(dayKey());
  for (const c of COLORS) $('color-' + c).parentElement!.hidden = !owns(wallet, c);
  for (const p of PATTERNS) $('pattern-' + p).parentElement!.hidden = !owns(wallet, p);
  for (const [i, b] of cards) {
    const price = PRICES[i]!, used = i === prefs.color || i === prefs.pattern;
    b.disabled = used || (!owns(wallet, i) && n < price);
    b.textContent = used ? t.inUse : owns(wallet, i) ? t.use : n < price ? t.cost(price) : asking === i ? t.buySure : t.buy(price);
    b.classList.toggle('go', asking === i);
  }
}
function wear(i: Item) {
  if (COLORS.includes(i as Color)) prefs.color = i as Color; else prefs.pattern = i as Pattern;
  $<HTMLInputElement>(`${COLORS.includes(i as Color) ? 'color' : 'pattern'}-${i}`).checked = true;
  look(); store.set('prefs', prefs); showWallet();
}
const cards = new Map<Item, HTMLButtonElement>();
let asking: Item | null = null;
for (const i of Object.keys(PRICES) as Item[]) {
  const isColor = COLORS.includes(i as Color), card = document.createElement('div'), show = document.createElement('div'), b = document.createElement('button'), name = document.createTextNode('');
  card.className = 'card'; show.className = isColor ? 'sample' : 'sample tex';
  if (isColor) show.dataset.color = i; else applyPattern(show, i as Pattern);
  live.push(() => { name.data = isColor ? t.colors[i as Color] : t.patterns[i as Pattern]; });
  b.type = 'button'; b.id = 'buy-' + i;
  // Kaufen erst nach dem zweiten Klick, Coins sind selten
  b.onclick = () => {
    if (!owns(wallet, i)) {
      if (asking !== i) { asking = i; showWallet(); return; }
      asking = null;
      if (!buy(wallet, i)) { showWallet(); return; }
      store.set('wallet', wallet);
    }
    wear(i);
  };
  b.onblur = () => { if (asking === i) { asking = null; showWallet(); } };
  show.append(name); card.append(show, b);
  $(isColor ? 'shopcolors' : 'shoppatterns').append(card);
  cards.set(i, b);
}
const openShop = () => { flush(); asking = null; showWallet(); $<HTMLDialogElement>('shop').showModal(); };
$('openshop').onclick = openShop;
$('prefsshop').onclick = () => { $<HTMLDialogElement>('prefs').close(); openShop(); };

// Sprache
seg('langs', 'lang', Object.keys(TEXTS) as Lang[], l => ({ de: 'Deutsch', en: 'English' })[l], l => { prefs.lang = l; t = TEXTS[l]; store.set('prefs', prefs); relabel(); render(); });
$<HTMLInputElement>('lang-' + prefs.lang).checked = true;

// Hintergrund
seg('colors', 'color', COLORS, c => t.colors[c], c => { prefs.color = c; look(); store.set('prefs', prefs); });
seg('patterns', 'pattern', PATTERNS, p => t.patterns[p], p => { prefs.pattern = p; look(); store.set('prefs', prefs); });
for (const c of COLORS) $('color-' + c).parentElement!.dataset.color = c;
for (const p of PATTERNS) applyPattern($('pattern-' + p).parentElement!, p);
$<HTMLInputElement>('color-' + prefs.color).checked = true;
$<HTMLInputElement>('pattern-' + prefs.pattern).checked = true;

// Tasten neu belegen
(navigator as { keyboard?: { getLayoutMap?(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.().then(m => { keyboard = m; showPrefs(); }, () => {});
for (const a of bindable) {
  const row = document.createElement('div'), b = document.createElement('button');
  b.type = 'button'; b.id = 'bind-' + a; b.className = 'bind';
  b.onclick = () => { b.focus(); catching = catching === a ? null : a; showPrefs(catching ? t.keyCatch(t.actions[a]) : undefined); };
  b.onblur = () => { if (catching === a) { catching = null; showPrefs(); } };
  // die Leertaste löst beim Loslassen sonst gleich wieder einen Klick aus
  b.onkeyup = e => { if (e.key === ' ') e.preventDefault(); };
  const name = document.createTextNode('');
  live.push(() => { name.data = t.actions[a]; });
  row.append(name, b);
  $('binds').append(row);
}
$('prefs').addEventListener('keydown', e => {
  if (!catching || e.key === 'Tab') return;
  e.preventDefault();
  if (e.key === 'Escape') { catching = null; showPrefs(); return; }
  const k = e.key === 'Dead' && e.code ? 'code:' + e.code : e.key.toLowerCase();
  if (['shift', 'control', 'alt', 'meta', 'capslock'].includes(k)) return;
  if ((k.length !== 1 && !k.startsWith('code:')) || /^[1-9]$/.test(k) || e.metaKey || e.ctrlKey) {
    showPrefs(/^[1-9]$/.test(k) ? t.keyDigit : t.keyBad);
    return;
  }
  const a = catching, other = bind(prefs.keys, a, k, e.code);
  catching = null; store.set('prefs', prefs);
  showPrefs(other ? t.keySwapped(t.actions[other], keyName(prefs.keys[other])) : t.saved);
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
  if (waiting && /^[0-2]$/.test(k) && Number(k) + 10 <= n) { e.preventDefault(); forget(); put(10 + Number(k)); return; }
  const act = bindable.find(a => prefs.keys[a] === k) ?? (e.shiftKey ? undefined : bindable.find(a => prefs.keys[a] === 'code:' + e.code));
  if (act && act in bigDigits) {
    e.preventDefault();
    if (k === ' ') svg.focus({ preventScroll: true });
    if (!e.repeat) put(bigDigits[act as keyof typeof bigDigits]);
  } else if (act) {
    e.preventDefault();
    if (k === ' ') svg.focus({ preventScroll: true }); // sonst drückt die Leertaste den zuletzt benutzten Knopf
    if (!e.repeat || act === 'undo' || act === 'redo') DO[act as Action]();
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
  } else if (/^[1-9]$/.test(k)) {
    const d = Number(k);
    if (e.repeat) return;
    if (d === 1 && n > 9) {
      flush();
      if (!active() || sel < 0 || game.p.givens[sel]) return;
      waiting = window.setTimeout(flush, 700);
      render();
    } else put(d);
  } else if (k === 'backspace' || k === 'delete') { e.preventDefault(); erase(); }
});

setInterval(() => {
  if (!active() || document.hidden || openDialog()) return;
  game!.secs++;
  $('time').textContent = clock(game!.secs);
  if (game!.secs % 5 === 0) save();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); save(); } else showWallet(); });

// ---------- Als App installieren ----------
let nameInstall = () => t.install;
live.push(() => { $('install').title = nameInstall(); $('install').setAttribute('aria-label', nameInstall()); });
// Eigene Website: Chrome, Edge und Android melden, wenn die Seite installierbar ist
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  const b = $<HTMLButtonElement>('install'), ask = e as Event & { prompt(): Promise<unknown> };
  nameInstall = () => t.install;
  relabel();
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
  nameInstall = () => (open ? t.openApp : t.install);
  relabel();
  b.hidden = false;
  b.onclick = () => d.install[open ? 'open' : 'request']().then((r: string) => { if (r === 'installed') b.hidden = true; }, () => {});
}).catch(() => {});

function boot(data: { game?: Game | null } | null | undefined) {
  relabel();
  const saved = data?.game ?? store.get<Game | null>(store.get<string>('slot', 'game') === 'daily' ? 'daily' : 'game', null);
  if (saved?.p && saved.p.solution?.length === saved.v?.length) {
    start(saved);
    if (saved.done) { sel = -1; render(); if (saved.lost) showLost(); }
  } else fresh();
}
// Spielstand behalten, wenn die veröffentlichte Seite im Betrieb aktualisiert wird
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ game }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
