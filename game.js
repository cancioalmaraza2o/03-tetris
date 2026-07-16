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
// Start screen + highscores
const startScreen = document.getElementById('start-screen');
const startScores = document.getElementById('start-scores');
const startStats = document.getElementById('start-stats');
const playBtn = document.getElementById('play-btn');
const resetScoresBtn = document.getElementById('reset-scores-btn');
const overlayHighscores = document.getElementById('overlay-highscores');
const overlayScores = document.getElementById('overlay-scores');
const overlayStats = document.getElementById('overlay-stats');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
const menuBtn = document.getElementById('menu-btn');

const THEME_KEY = 'tetris-theme';
const HIGHSCORES_KEY = 'tetris-highscores';
const MAX_HIGHSCORES = 5;
const MAX_NAME_LENGTH = 12;
const GRID_LINE_COLOR = { dark: '#22222e', light: '#dcdce4' };

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId, theme;

// Storage can be blocked (private mode) — never let it break boot.
function readTheme() {
  try {
    return localStorage.getItem(THEME_KEY) || 'dark';
  } catch (err) {
    return 'dark';
  }
}

function applyTheme(name) {
  theme = name;
  document.documentElement.dataset.theme = theme;
  themeToggle.checked = theme === 'light';
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch (err) {
    /* storage unavailable; theme still applies for this session */
  }
  drawNext();
  draw();
}

/* ---- Highscores (localStorage) ---- */

// Reading may fail on corrupt JSON or blocked storage (private mode).
// Always degrade to an empty table instead of breaking page load.
function loadHighscores() {
  try {
    const raw = localStorage.getItem(HIGHSCORES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(e => e && typeof e === 'object' && Number.isFinite(Number(e.score)))
      .map(e => ({
        name: sanitizeName(e.name),
        score: Math.max(0, Math.floor(Number(e.score)) || 0),
        lines: Math.max(0, Math.floor(Number(e.lines)) || 0),
        level: Math.max(1, Math.floor(Number(e.level)) || 1),
        date: typeof e.date === 'string' ? e.date : '',
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_HIGHSCORES);
  } catch (err) {
    return [];
  }
}

function saveHighscores(list) {
  try {
    localStorage.setItem(HIGHSCORES_KEY, JSON.stringify(list));
    return true;
  } catch (err) {
    return false;
  }
}

function sanitizeName(value) {
  const name = String(value ?? '').trim().slice(0, MAX_NAME_LENGTH);
  return name || 'Anónimo';
}

function qualifies(list, value) {
  if (value <= 0) return false;
  return list.length < MAX_HIGHSCORES || value > list[list.length - 1].score;
}

// Returns { list, index } where index locates the freshly inserted entry.
function insertHighscore(list, entry) {
  const merged = [...list, entry].sort((a, b) => b.score - a.score).slice(0, MAX_HIGHSCORES);
  return { list: merged, index: merged.indexOf(entry) };
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-ES');
}

function renderScoreTable(container, list, highlightIndex) {
  container.textContent = '';
  if (!list.length) {
    const empty = document.createElement('p');
    empty.className = 'scores-empty';
    empty.textContent = 'Todavía no hay records. ¡Sé el primero!';
    container.appendChild(empty);
    return;
  }
  const table = document.createElement('table');
  table.className = 'scores-table';

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const title of ['#', 'Nombre', 'Puntos', 'Líneas', 'Nivel', 'Fecha']) {
    const th = document.createElement('th');
    th.textContent = title;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  list.forEach((entry, i) => {
    const tr = document.createElement('tr');
    if (i === highlightIndex) tr.classList.add('scores-new');
    const cells = [
      String(i + 1),
      entry.name,
      entry.score.toLocaleString(),
      String(entry.lines),
      String(entry.level),
      formatDate(entry.date),
    ];
    for (const value of cells) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  container.appendChild(table);
}

// Aggregates across every stored entry: best lines and best level.
function renderScoreStats(container, list) {
  container.textContent = '';
  const maxLines = list.reduce((m, e) => Math.max(m, e.lines), 0);
  const maxLevel = list.reduce((m, e) => Math.max(m, e.level), 0);
  const stats = [
    ['LÍNEAS MÁX.', list.length ? String(maxLines) : '—'],
    ['NIVEL MÁX.', list.length ? String(maxLevel) : '—'],
  ];
  for (const [label, value] of stats) {
    const box = document.createElement('div');
    box.className = 'score-stat';
    const l = document.createElement('span');
    l.className = 'label';
    l.textContent = label;
    const v = document.createElement('span');
    v.className = 'score-stat-value';
    v.textContent = value;
    box.appendChild(l);
    box.appendChild(v);
    container.appendChild(box);
  }
}

function showStartScreen() {
  const list = loadHighscores();
  renderScoreTable(startScores, list, -1);
  renderScoreStats(startStats, list);
  overlay.classList.add('hidden');
  startScreen.classList.remove('hidden');
}

function hideStartScreen() {
  startScreen.classList.add('hidden');
}

function resetHighscores() {
  if (!window.confirm('¿Seguro que quieres borrar todos los records? Esta acción no se puede deshacer.')) return;
  saveHighscores([]);
  showStartScreen();
}

// Game-over-only overlay extras; the pause path must never show them.
function setOverlayExtras(visible) {
  overlayHighscores.classList.toggle('hidden', !visible);
  menuBtn.classList.toggle('hidden', !visible);
  if (!visible) nameForm.classList.add('hidden');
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
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = GRID_LINE_COLOR[theme] || GRID_LINE_COLOR.dark;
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
  // May run before the first init() (theme applied on the start screen).
  if (!board || !current) return;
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
  if (!next) return;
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
  setOverlayExtras(true);

  // Table shows the stored top 5 until the player names the run.
  const list = loadHighscores();
  const isRecord = qualifies(list, score);
  renderScoreTable(overlayScores, list, -1);
  renderScoreStats(overlayStats, list);
  nameInput.value = '';
  nameForm.classList.toggle('hidden', !isRecord);
  overlay.classList.remove('hidden');
  if (isRecord) nameInput.focus();
}

function commitHighscore() {
  const entry = {
    name: sanitizeName(nameInput.value),
    score,
    lines,
    level,
    date: new Date().toISOString(),
  };
  const { list, index } = insertHighscore(loadHighscores(), entry);
  const saved = saveHighscores(list);
  nameForm.classList.add('hidden');
  renderScoreTable(overlayScores, list, index);
  renderScoreStats(overlayStats, list);
  // Don't imply the run was stored when storage is unavailable.
  if (!saved) {
    const warning = document.createElement('p');
    warning.className = 'scores-empty';
    warning.textContent = 'No se pudo guardar: el almacenamiento del navegador no está disponible.';
    overlayScores.appendChild(warning);
  }
}

function togglePause() {
  // Ignore pause before the first game starts (start screen).
  if (gameOver || !current) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    setOverlayExtras(false);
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
  nameInput.value = '';
  setOverlayExtras(false);
  hideStartScreen();
  overlay.classList.add('hidden');
  applyTheme(readTheme());
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.code === 'KeyP') { togglePause(); return; }
  // `!current` covers the start screen, where no game exists yet.
  if (!current || paused || gameOver) return;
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

nameInput.maxLength = MAX_NAME_LENGTH;

playBtn.addEventListener('click', init);
resetScoresBtn.addEventListener('click', resetHighscores);
menuBtn.addEventListener('click', showStartScreen);
nameForm.addEventListener('submit', e => {
  e.preventDefault();
  commitHighscore();
});

// Boot into the start screen; init() now runs from the JUGAR button.
applyTheme(readTheme());
showStartScreen();
