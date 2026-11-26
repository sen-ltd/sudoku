import { validate, conflicts, isComplete, peers } from './solver.js?v=2';
import { generatePuzzle } from './generator.js?v=2';
import { nextHint } from './hints.js?v=2';
import { launchConfetti } from './confetti.js?v=2';
import { MESSAGES } from './i18n.js?v=2';

const $ = (id) => document.getElementById(id);
const PEERS_CACHE = Array.from({ length: 81 }, (_, i) => peers(i));
const MAX_HISTORY = 200;

function emptyNotes() {
  return Array.from({ length: 81 }, () => new Set());
}

const state = {
  lang: 'ja',
  difficulty: 'medium',
  puzzle: null,      // original clues (0 = empty)
  board: null,       // current user board
  solution: null,
  notes: emptyNotes(),
  notesMode: false,
  history: [],
  selected: -1,      // selected cell index
  timer: 0,          // seconds
  timerInterval: null,
  solved: false,
  highlightSame: true,
  mistakeCheck: false,
  revealedMistakes: new Set(),
  activeHint: null,
};

function readQuery() {
  const p = new URLSearchParams(location.search);
  if (p.get('lang') === 'en') state.lang = 'en';
  if (['easy', 'medium', 'hard'].includes(p.get('d'))) state.difficulty = p.get('d');
  if (p.get('hl') === '0') state.highlightSame = false;
  if (p.get('mc') === '1') state.mistakeCheck = true;
}

function writeQuery() {
  const p = new URLSearchParams();
  p.set('lang', state.lang);
  p.set('d', state.difficulty);
  if (!state.highlightSame) p.set('hl', '0');
  if (state.mistakeCheck) p.set('mc', '1');
  history.replaceState(null, '', '?' + p);
}

function applyLang() {
  const m = MESSAGES[state.lang];
  $('title').textContent = m.title;
  $('subtitle').textContent = m.subtitle;
  $('new-game-btn').textContent = m.newGame;
  $('check-btn').textContent = m.check;
  $('hint-btn').textContent = m.hint;
  $('undo-btn').textContent = m.undo;
  $('diff-label').textContent = m.difficulty;
  $('lang-label').textContent = m.lang;
  $('timer-label').textContent = m.timer;
  $('footer').textContent = m.footer;
  document.title = m.title;

  const sel = $('diff-select');
  sel.options[0].textContent = m.easy;
  sel.options[1].textContent = m.medium;
  sel.options[2].textContent = m.hard;

  $('highlight-label').textContent = m.highlight;
  $('mistake-label').textContent = m.mistakeCheck;

  $('lang-select').value = state.lang;
  $('diff-select').value = state.difficulty;
  updateNotesButton();
}

function updateNotesButton() {
  const m = MESSAGES[state.lang];
  const btn = $('notes-btn');
  btn.textContent = state.notesMode ? m.notesOn : m.notes;
  btn.classList.toggle('active', state.notesMode);
  btn.setAttribute('aria-pressed', String(state.notesMode));
}

function updateUndoButton() {
  $('undo-btn').disabled = state.history.length === 0 || state.solved;
}

function pushHistory() {
  state.history.push({
    board: state.board.slice(),
    notes: state.notes.map(s => [...s]),
    selected: state.selected,
  });
  if (state.history.length > MAX_HISTORY) state.history.shift();
}

function undo() {
  if (state.solved || state.history.length === 0) return;
  const prev = state.history.pop();
  state.board = prev.board;
  state.notes = prev.notes.map(arr => new Set(arr));
  state.selected = prev.selected;
  state.revealedMistakes.clear();
  state.activeHint = null;
  clearHintMessage();
  renderBoard();
}

function toggleNotesMode() {
  if (state.solved) return;
  state.notesMode = !state.notesMode;
  updateNotesButton();
}

function startTimer() {
  stopTimer();
  state.timer = 0;
  updateTimerDisplay();
  state.timerInterval = setInterval(() => {
    state.timer++;
    updateTimerDisplay();
  }, 1000);
}

function stopTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
}

function updateTimerDisplay() {
  const min = String(Math.floor(state.timer / 60)).padStart(2, '0');
  const sec = String(state.timer % 60).padStart(2, '0');
  $('timer-value').textContent = `${min}:${sec}`;
}

function formatTime(secs) {
  const min = String(Math.floor(secs / 60)).padStart(2, '0');
  const sec = String(secs % 60).padStart(2, '0');
  return `${min}:${sec}`;
}

function newGame() {
  state.solved = false;
  hideOverlay();
  clearHintMessage();
  const { puzzle, solution } = generatePuzzle(state.difficulty);
  state.puzzle = puzzle;
  state.board = puzzle.slice();
  state.solution = solution;
  state.notes = emptyNotes();
  state.history = [];
  state.revealedMistakes = new Set();
  state.activeHint = null;
  state.selected = -1;
  renderBoard();
  startTimer();
}

function isMistakeCell(index) {
  return (
    state.puzzle[index] === 0
    && state.board[index] !== 0
    && state.board[index] !== state.solution[index]
  );
}

function renderBoard() {
  const grid = $('board');
  grid.innerHTML = '';

  const selectedDigit = state.selected >= 0 ? state.board[state.selected] : 0;

  for (let i = 0; i < 81; i++) {
    const cell = document.createElement('button');
    cell.className = 'cell';
    cell.dataset.index = i;
    cell.type = 'button';

    const r = Math.floor(i / 9);
    const c = i % 9;
    if (r % 3 === 0) cell.classList.add('border-top');
    if (c % 3 === 0) cell.classList.add('border-left');
    if (r === 8) cell.classList.add('border-bottom');
    if (c === 8) cell.classList.add('border-right');

    if (state.puzzle[i] !== 0) {
      cell.textContent = state.puzzle[i];
      cell.classList.add('given');
    } else if (state.board[i] !== 0) {
      cell.textContent = state.board[i];
      cell.classList.add('user');
    } else if (state.notes[i].size > 0) {
      const notesGrid = document.createElement('span');
      notesGrid.className = 'notes-grid';
      for (let d = 1; d <= 9; d++) {
        const slot = document.createElement('span');
        slot.className = 'note';
        if (state.notes[i].has(d)) {
          slot.textContent = d;
          if (state.highlightSame && selectedDigit === d) {
            slot.classList.add('note-match');
          }
        }
        notesGrid.appendChild(slot);
      }
      cell.appendChild(notesGrid);
    }

    if (i === state.selected) {
      cell.classList.add('selected');
    }

    if (state.highlightSame && selectedDigit !== 0 && state.board[i] === selectedDigit) {
      cell.classList.add('same-digit');
    }

    cell.addEventListener('click', () => selectCell(i));
    grid.appendChild(cell);
  }

  applyHintHighlights();
  highlightConflicts();
  updateNumpadDisabled();
  updateUndoButton();
}

function applyHintHighlights() {
  if (!state.activeHint) return;
  const cells = document.querySelectorAll('.cell');
  for (const idx of state.activeHint.highlights) {
    if (cells[idx]) cells[idx].classList.add('hint-highlight');
  }
  if (cells[state.activeHint.cell]) {
    cells[state.activeHint.cell].classList.add('hint-target');
  }
}

function selectCell(index) {
  if (state.solved) return;
  state.selected = index;
  renderBoard();
}

function toggleNote(digit) {
  if (state.solved) return;
  if (state.selected < 0) return;
  if (state.puzzle[state.selected] !== 0) return;
  if (state.board[state.selected] !== 0) return;

  pushHistory();
  const cellNotes = state.notes[state.selected];
  if (cellNotes.has(digit)) {
    cellNotes.delete(digit);
  } else {
    cellNotes.add(digit);
  }
  renderBoard();
}

function placeDigit(digit) {
  if (state.solved) return;
  if (state.selected < 0) return;
  if (state.puzzle[state.selected] !== 0) return;

  if (state.notesMode) {
    toggleNote(digit);
    return;
  }

  // Block placing a digit that already has all 9 valid placements on the board
  // (unless replacing the same digit in this cell)
  if (state.board[state.selected] !== digit && isDigitDone(digit)) {
    return;
  }

  if (state.board[state.selected] === digit && state.notes[state.selected].size === 0) {
    return;
  }

  pushHistory();
  state.board[state.selected] = digit;
  state.notes[state.selected].clear();
  for (const p of PEERS_CACHE[state.selected]) {
    state.notes[p].delete(digit);
  }
  state.revealedMistakes.delete(state.selected);
  state.activeHint = null;
  clearHintMessage();
  renderBoard();
  checkWin();
}

function clearCell() {
  if (state.solved) return;
  if (state.selected < 0) return;
  if (state.puzzle[state.selected] !== 0) return;
  if (state.board[state.selected] === 0 && state.notes[state.selected].size === 0) return;

  pushHistory();
  if (state.board[state.selected] !== 0) {
    state.board[state.selected] = 0;
  } else {
    state.notes[state.selected].clear();
  }
  state.revealedMistakes.delete(state.selected);
  state.activeHint = null;
  clearHintMessage();
  renderBoard();
}

function highlightConflicts() {
  const cells = document.querySelectorAll('.cell');
  for (let i = 0; i < 81; i++) {
    if (state.board[i] === 0) {
      state.revealedMistakes.delete(i);
      continue;
    }
    const conf = conflicts(state.board, i, state.board[i]);
    const mistake = isMistakeCell(i);
    if (!mistake) state.revealedMistakes.delete(i);

    if (
      conf.length > 0
      || (state.mistakeCheck && mistake)
      || state.revealedMistakes.has(i)
    ) {
      cells[i].classList.add('conflict');
    }
  }
}

function checkWin() {
  if (isComplete(state.board)) {
    state.solved = true;
    stopTimer();
    updateUndoButton();
    showOverlay();
    launchConfetti(document.body);
  }
}

function showOverlay() {
  const m = MESSAGES[state.lang];
  $('overlay-message').textContent = m.congratulations;
  $('overlay-time-label').textContent = m.time;
  $('overlay-time-value').textContent = formatTime(state.timer);
  $('overlay-btn').textContent = m.newGame;
  $('overlay').hidden = false;
}

function hideOverlay() {
  $('overlay').hidden = true;
}

function findMistakes() {
  const wrong = [];
  for (let i = 0; i < 81; i++) {
    if (isMistakeCell(i)) wrong.push(i);
  }
  return wrong;
}

function checkMistakes() {
  if (state.solved) return;
  state.activeHint = null;
  clearHintMessage();

  const mistakes = findMistakes();
  const invalid = !validate(state.board);

  if (mistakes.length > 0 || invalid) {
    for (const idx of mistakes) state.revealedMistakes.add(idx);
    renderBoard();
    const m = MESSAGES[state.lang];
    const msg = mistakes.length > 0 ? m.checkMistakes(mistakes.length) : m.invalidBoard;
    showHintMessage(msg, 'error');
    return;
  }

  renderBoard();
  showHintMessage(MESSAGES[state.lang].checkOk, 'hint');
}

function showHint() {
  if (state.solved) return;
  state.activeHint = null;
  clearHintMessage();

  const invalid = !validate(state.board);
  const mistakes = findMistakes();

  if (invalid || mistakes.length > 0) {
    for (const idx of mistakes) state.revealedMistakes.add(idx);
    renderBoard();
    showHintMessage(MESSAGES[state.lang].invalidBoard, 'error');
    return;
  }

  const hint = nextHint(state.board);
  if (!hint) {
    renderBoard();
    showHintMessage(MESSAGES[state.lang].noHint, 'info');
    return;
  }

  state.activeHint = { highlights: hint.highlights, cell: hint.cell };
  renderBoard();
  showHintMessage(hint.message[state.lang], 'hint');
}

function showHintMessage(text, type) {
  const el = $('hint-message');
  el.textContent = text;
  el.className = 'hint-message ' + type;
  el.hidden = false;
}

function clearHintMessage() {
  const el = $('hint-message');
  el.textContent = '';
  el.hidden = true;
}

const numpadDigitBtns = {}; // digit (1-9) → HTMLButtonElement

function buildNumpad() {
  const pad = $('numpad');
  for (let d = 1; d <= 9; d++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'numpad-btn';
    btn.textContent = d;
    btn.addEventListener('click', () => placeDigit(d));
    pad.appendChild(btn);
    numpadDigitBtns[d] = btn;
  }
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'numpad-btn numpad-clear';
  clearBtn.textContent = '×';
  clearBtn.addEventListener('click', clearCell);
  pad.appendChild(clearBtn);
}

/** True when digit appears 9 times with no conflicts (or mistakes when mistakeCheck is on). */
function isDigitDone(digit) {
  let count = 0;
  for (let i = 0; i < 81; i++) {
    if (state.board[i] !== digit) continue;
    if (conflicts(state.board, i, digit).length > 0) return false;
    if (state.mistakeCheck && isMistakeCell(i)) return false;
    count++;
  }
  return count >= 9;
}

/** Gray out numpad buttons for digits that have all 9 placed cleanly. */
function updateNumpadDisabled() {
  for (let d = 1; d <= 9; d++) {
    const btn = numpadDigitBtns[d];
    if (!btn) continue;
    const done = isDigitDone(d);
    btn.disabled = done;
    btn.classList.toggle('done', done);
  }
}

function handleKeydown(e) {
  if (state.solved) return;
  if (e.target && e.target.tagName === 'SELECT') return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.key === 'n' || e.key === 'N') {
    toggleNotesMode();
    return;
  }

  const digit = parseInt(e.key, 10);
  if (digit >= 1 && digit <= 9 && e.key.length === 1) {
    placeDigit(digit);
    return;
  }
  if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
    clearCell();
    return;
  }
  const idx = state.selected;
  if (idx < 0) return;
  const r = Math.floor(idx / 9);
  const c = idx % 9;
  if (e.key === 'ArrowUp' && r > 0) { e.preventDefault(); selectCell(idx - 9); }
  if (e.key === 'ArrowDown' && r < 8) { e.preventDefault(); selectCell(idx + 9); }
  if (e.key === 'ArrowLeft' && c > 0) { e.preventDefault(); selectCell(idx - 1); }
  if (e.key === 'ArrowRight' && c < 8) { e.preventDefault(); selectCell(idx + 1); }
}

function init() {
  readQuery();
  buildNumpad();
  applyLang();

  $('lang-select').addEventListener('change', (e) => {
    state.lang = e.target.value;
    applyLang();
    writeQuery();
    if (state.solved) showOverlay();
  });

  $('diff-select').addEventListener('change', (e) => {
    state.difficulty = e.target.value;
    writeQuery();
    newGame();
  });

  const hlToggle = $('highlight-toggle');
  hlToggle.checked = state.highlightSame;
  hlToggle.addEventListener('change', (e) => {
    state.highlightSame = e.target.checked;
    writeQuery();
    renderBoard();
  });

  const mcToggle = $('mistake-toggle');
  mcToggle.checked = state.mistakeCheck;
  mcToggle.addEventListener('change', (e) => {
    state.mistakeCheck = e.target.checked;
    writeQuery();
    renderBoard();
  });

  $('new-game-btn').addEventListener('click', newGame);
  $('check-btn').addEventListener('click', checkMistakes);
  $('hint-btn').addEventListener('click', showHint);
  $('undo-btn').addEventListener('click', undo);
  $('notes-btn').addEventListener('click', toggleNotesMode);
  $('overlay-btn').addEventListener('click', () => {
    hideOverlay();
    newGame();
  });

  document.addEventListener('keydown', handleKeydown);

  newGame();
  writeQuery();
}

init();
