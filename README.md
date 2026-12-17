# AnyGrid

Sudoku in any size. **[Im Browser spielen](https://kamess1.github.io/anygrid/)**

Sudoku, Killer und Kropki auf Rastern von 4×4 bis 12×12, in vier Schwierigkeitsstufen.
Pro Spiel gibt es drei Tipps, beim dritten Fehler ist es verloren. Nach einem Sieg zeigt eine Übersicht Punkte und Statistik.
Farbe, Muster und Tasten lassen sich in den Einstellungen ändern.

- `npm install`, dann `npm run build`: baut das Spiel in zwei Fassungen
  - `dist/index.html`: eine einzige Datei, per Doppelklick im Browser spielbar
  - `website/`: zum Hochladen, dort als App installierbar und offline spielbar
- Jeder Push auf `main` baut und veröffentlicht die Website über GitHub Pages (`.github/workflows/pages.yml`)
- `npm test`: prüft erzeugte Rätsel mit einem unabhängigen Löser (gut 2 Minuten)
- `npm run bench`: misst die Erzeugungszeiten

| Datei | Inhalt |
|---|---|
| `src/logic.ts` | Logik-Löser mit allen Techniken, Stufenbewertung, Tipps |
| `src/generate.ts` | Rätsel-Generator |
| `src/layout.ts` | Blöcke und unregelmäßige Gebiete |
| `src/board.ts` | Zeichnen des Rasters |
| `src/score.ts` | Punkte, Zeiträume, Bestenliste |
| `src/theme.ts` | Farben und Muster des Hintergrunds |
| `src/main.ts` | Bedienung und Spielstand |

Schrift: [Zen Maru Gothic](https://github.com/googlefonts/zen-marugothic), SIL Open Font License 1.1.
