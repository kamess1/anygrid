export type Mode = 'classic' | 'killer' | 'kropki';
/** 1 = einfach, 2 = mittel, 3 = schwer, 4 = experte */
export type Level = 1 | 2 | 3 | 4;

export interface Cage { cells: number[]; sum: number }
/** type 1 = weiß (Differenz 1), 2 = schwarz (Doppeltes) */
export interface Dot { a: number; b: number; type: 1 | 2 }

export interface Layout { size: number; regions: number[]; cages: Cage[]; dots: Dot[] | null }

export interface Puzzle extends Layout {
  mode: Mode;
  /** gewünschte Stufe */
  level: Level;
  /** tatsächlich benötigte Technikstufe */
  tier: Level;
  givens: number[];
  solution: number[];
}
