# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla-JS Tetris (HTML5 Canvas). Three files: `index.html`, `style.css`, `game.js`. No `package.json`, no build step, no bundler, no test suite, no lint config — don't introduce one unless asked.

## Running

```bash
xdg-open index.html          # direct (works, no server needed)
python3 -m http.server 8000  # or any static server
```

There are no build/lint/test commands. Verification is manual: open the page and play.

## Architecture (`game.js`)

Single global scope, `'use strict'`, top-level `let` for all mutable state (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropAccum`, `dropInterval`, `animId`). `init()` resets every one of them and is also the restart-button handler.

Key invariants:

- **Piece type index doubles as color index.** `PIECES[t]` is a matrix filled with the value `t` (1–7); `0` means empty. `board` cells hold the same 1–7 values and index directly into `COLORS`. `PIECES[0]` and `COLORS[0]` are `null` padding so indices line up. Adding a piece means appending to *both* arrays and updating `Math.random() * 7` in `randomPiece()`.
- **Rotation is naive** (transpose + reverse in `rotateCW`), not SRS. `tryRotate()` compensates with horizontal kicks `[0,-1,1,-2,2]`. There is no rotation-state tracking.
- **`collide(shape, ox, oy)` reads the module-level `board`** but takes the candidate position as arguments — this is how move/rotate/ghost/drop all test speculatively before committing.
- **`ghostY()` is called every frame** in `draw()` and also drives `hardDrop()`.
- **The game loop is `requestAnimationFrame` + accumulator.** `togglePause()` cancels `animId` and, on resume, resets `lastTime` before re-entering `loop()` — otherwise `dt` would be the full pause duration.
- **One overlay element hosts several mutually exclusive boxes** (`.overlay-box` for GAME OVER, `#pause-menu` for the pause menu). `showOverlay(kind)` is the single writer of that invariant: it toggles `hidden` on every box registered in `OVERLAY_BOXES` and hides the overlay itself for `kind === null`. Add a new box by registering it there rather than touching `classList` directly.
- **`startLevel` is the base for `level`.** `init()` reads it from `localStorage` (`tetris-start-level`) and `clearLines()` derives `level = startLevel + Math.floor(lines / 10)` — not `Math.floor(lines / 10) + 1`, which would stomp a custom start level back to 1 on the first clear. `speedForLevel(lvl)` owns the drop-speed formula.

## Coupling to watch

`COLS`, `ROWS`, `BLOCK` in `game.js` must satisfy `canvas#board` `width = COLS * BLOCK` and `height = ROWS * BLOCK` in `index.html`. Changing one without the other silently mis-scales the board.

`drawNext()` hardcodes a 4×4 preview grid (`(4 - shape.length) / 2`) against a 120×120 canvas with `NB = 30`.

## Conventions

- UI strings and README are in Spanish; code identifiers and comments in English.
- DOM elements are looked up once at module load into `const`s at the top of `game.js`.
