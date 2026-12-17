# AnyGrid

Sudoku in any size. **[Play in your browser](https://kamess1.github.io/anygrid/)**

Pick any grid from 4×4 to 12×12, including odd ones like 11×11, where irregular (jigsaw) regions replace the usual boxes. Sizes like 12×12 let you choose between 3×4 and 4×3 boxes.

- **Three modes:** classic Sudoku, Killer (cages with sums) and Kropki (dots between neighboring cells)
- **Four difficulty levels:** every puzzle has exactly one solution and can be solved by logic, without guessing
- **Daily challenge:** a new puzzle every day, the same for everyone. Solving it earns a coin
- **Shop:** spend coins on extra background colors and patterns
- **Three hints per game:** each one fills in the selected cell
- **Three mistakes** end the game (can be turned off in the settings)
- **Points and statistics** after every win, saved in your browser
- **Settings:** English or German, colors and patterns, custom hotkeys (the three keys right of 9 enter 10, 11 and 12)
- **Installable:** add the website as an app on your computer or phone and play offline

## Development

You need [Node.js](https://nodejs.org) 24 or newer.

| Command | What it does |
|---|---|
| `npm install` | Installs the build tools |
| `npm run build` | Builds `dist/index.html` (a single file, opens with a double-click) and `website/` (for hosting) |
| `npm run check` | Type check |
| `npm run test:quick` | Tests scoring, translations, daily challenges and coins |
| `npm test` | Also checks generated puzzles with an independent solver (takes a few minutes) |
| `npm run bench` | Measures how long puzzles take to generate |

Every push to `main` builds the website and publishes it on GitHub Pages (`.github/workflows/pages.yml`).

| File | Contents |
|---|---|
| `src/logic.ts` | Logic solver and difficulty rating |
| `src/generate.ts` | Puzzle generator |
| `src/layout.ts` | Boxes and irregular regions |
| `src/board.ts` | Draws the grid |
| `src/score.ts` | Points, time periods, ranking |
| `src/daily.ts` | Turns the date into the daily puzzle |
| `src/shop.ts` | Coins, prices and purchases |
| `src/theme.ts` | Background colors and patterns |
| `src/i18n.ts` | All texts in German and English |
| `src/main.ts` | Controls and saved games |

To add a language, copy the `en` block in `src/i18n.ts` and translate it. The type check reports any missing text.

## Credits

Font: [Zen Maru Gothic](https://github.com/googlefonts/zen-marugothic), SIL Open Font License 1.1.
