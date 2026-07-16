'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeToggle = document.getElementById('theme-toggle');
const skinSelect = document.getElementById('skin-select');

const THEME_KEY = 'tetris-theme';
const SKIN_KEY = 'tetris-skin';
const GRID_LINE_COLOR = { dark: '#22222e', light: '#dcdce4' };

// ---- Skins ----
// Each palette keeps the piece-type-index === color-index invariant:
// 8 entries, null padding at 0, values 1-7 mirroring PIECES.
const NEON_COLORS = [
  null,
  '#00f0ff', // I
  '#ffe600', // O
  '#c04dff', // T
  '#39ff6a', // S
  '#ff2d55', // Z
  '#2b7bff', // J
  '#ff8a00', // L
];

const PASTEL_COLORS = [
  null,
  '#a8e6ef', // I
  '#ffe9a8', // O
  '#d9b8ea', // T
  '#b8e6c1', // S
  '#f4b8b8', // Z
  '#b8c9f0', // J
  '#f7d3a8', // L
];

const PIXEL_COLORS = [
  null,
  '#2ec4d6', // I
  '#e8b81f', // O
  '#9b4fc4', // T
  '#4fa85c', // S
  '#c94b4b', // Z
  '#3f6fbf', // J
  '#d4802a', // L
];

// Turns a #rrggbb palette entry into an rgba() string. Palettes are authored
// as 7-char hex, so no short-form or alpha parsing is needed.
function withAlpha(hex, a) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}

// Translucent neon fills, keyed by palette color. Precomputed at load because
// drawBlock runs hundreds of times per frame and the inputs never change.
const NEON_FILLS = Object.fromEntries(
  NEON_COLORS.filter(Boolean).map(c => [c, withAlpha(c, 0.22)])
);

// Skin block renderers. They receive pixel coordinates (already multiplied by
// size) so they work for both the board (BLOCK) and the next preview (NB).
// Canvas state they dirty is restored by the caller via save()/restore().
function drawRetroBlock(context, px, py, size, color) {
  context.fillStyle = color;
  context.fillRect(px + 1, py + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(px + 1, py + 1, size - 2, 4);
}

function drawNeonBlock(context, px, py, size, color) {
  context.fillStyle = NEON_FILLS[color];
  context.fillRect(px + 2, py + 2, size - 4, size - 4);
  context.shadowColor = color;
  context.shadowBlur = size * 0.35;
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.strokeRect(px + 3, py + 3, size - 6, size - 6);
}

function drawPastelBlock(context, px, py, size, color) {
  const radius = Math.max(3, size * 0.25);
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(px + 2, py + 2, size - 4, size - 4, radius);
  context.fill();
  // soft gloss on the upper half
  context.fillStyle = 'rgba(255,255,255,0.4)';
  context.beginPath();
  context.roundRect(px + 5, py + 5, size - 10, (size - 10) * 0.35, radius * 0.5);
  context.fill();
}

function drawPixelBlock(context, px, py, size, color) {
  const u = Math.max(1, Math.floor(size / 6)); // texture pixel unit
  context.fillStyle = color;
  context.fillRect(px, py, size, size);
  // bevel: light top/left, dark bottom/right
  context.fillStyle = 'rgba(255,255,255,0.35)';
  context.fillRect(px, py, size, u);
  context.fillRect(px, py, u, size);
  context.fillStyle = 'rgba(0,0,0,0.35)';
  context.fillRect(px, py + size - u, size, u);
  context.fillRect(px + size - u, py, u, size);
  // dithered texture in the middle
  context.fillStyle = 'rgba(255,255,255,0.18)';
  context.fillRect(px + u * 2, py + u * 2, u, u);
  context.fillRect(px + u * 3, py + u * 3, u, u);
  context.fillStyle = 'rgba(0,0,0,0.18)';
  context.fillRect(px + u * 3, py + u * 2, u, u);
  context.fillRect(px + u * 2, py + u * 3, u, u);
  // outline
  context.strokeStyle = 'rgba(0,0,0,0.5)';
  context.lineWidth = 1;
  context.strokeRect(px + 0.5, py + 0.5, size - 1, size - 1);
}

const SKINS = {
  retro: { colors: COLORS, drawBlock: drawRetroBlock, gridColor: GRID_LINE_COLOR },
  neon: { colors: NEON_COLORS, drawBlock: drawNeonBlock, gridColor: { dark: '#1e2340', light: '#1e2340' } },
  pastel: { colors: PASTEL_COLORS, drawBlock: drawPastelBlock, gridColor: { dark: '#2b2b3c', light: '#e6e6f0' } },
  pixel: { colors: PIXEL_COLORS, drawBlock: drawPixelBlock, gridColor: { dark: '#1c1c28', light: '#d2d2dc' } },
};

const DEFAULT_SKIN = 'retro';

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId, theme, skin;

function activeSkin() {
  return SKINS[skin] || SKINS[DEFAULT_SKIN];
}

// Skin is a persisted preference, not game state: applied once at load and on
// every change, deliberately not reset by init().
function applySkin(name) {
  skin = SKINS[name] ? name : DEFAULT_SKIN;
  document.documentElement.dataset.skin = skin;
  skinSelect.value = skin;
  localStorage.setItem(SKIN_KEY, skin);
  if (board && current && next) {
    drawNext();
    draw();
  }
}

function applyTheme(name) {
  theme = name;
  document.documentElement.dataset.theme = theme;
  themeToggle.checked = theme === 'light';
  localStorage.setItem(THEME_KEY, theme);
  drawNext();
  draw();
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const active = activeSkin();
  const color = active.colors[colorIndex];
  // save/restore keeps shadowBlur, globalAlpha, lineWidth… from leaking between
  // blocks: the ghost relies on globalAlpha being exactly what draw() expects.
  context.save();
  context.globalAlpha = alpha ?? 1;
  active.drawBlock(context, x * size, y * size, size, color);
  context.restore();
}

function drawGrid() {
  const grid = activeSkin().gridColor;
  ctx.strokeStyle = grid[theme] || grid.dark;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  if (gameOver || paused) return;
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
      if (gameOver) return;
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  applyTheme(localStorage.getItem(THEME_KEY) || 'dark');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
themeToggle.addEventListener('change', () => applyTheme(themeToggle.checked ? 'light' : 'dark'));
skinSelect.addEventListener('change', () => applySkin(skinSelect.value));

applySkin(localStorage.getItem(SKIN_KEY) || DEFAULT_SKIN);
init();
