// Coins und Shop. Der Kontostand wird immer aus geschafften Tagen und Käufen berechnet.
import type { Color, Pattern } from './theme.ts';

export type Item = Color | Pattern;
/** Preise in Coins; alles andere ist von Anfang an frei */
export const PRICES: Partial<Record<Item, number>> = {
  kirsche: 1, minze: 1, kupfer: 2, galaxie: 3, polarlicht: 3, sonnenuntergang: 3,
  kreuze: 1, pfeile: 1, wirbel: 2, blueten: 2, ziffern: 2, faecher: 3,
};

/** days: geschaffte Tage, je ein Coin */
export interface Wallet { days: string[]; owned: Item[] }

export const owns = (w: Wallet, i: Item) => !PRICES[i] || w.owned.includes(i);
export const coins = (w: Wallet) => w.days.length - w.owned.reduce((s, i) => s + (PRICES[i] ?? 0), 0);
/** Ein Coin pro Tag; false, wenn es für diesen Tag schon einen gab */
export function reward(w: Wallet, day: string): boolean {
  if (w.days.includes(day)) return false;
  w.days.push(day);
  return true;
}
export function buy(w: Wallet, i: Item): boolean {
  if (owns(w, i) || coins(w) < PRICES[i]!) return false;
  w.owned.push(i);
  return true;
}
