/**
 * Sudoku puzzle generator.
 * Generates a complete board, then removes cells while ensuring a unique,
 * human-solvable puzzle matched to the requested difficulty tier.
 */

import { countSolutions, emptyBoard, candidates, validate } from './solver.js?v=2';
import { solveLogically } from './hints.js?v=2';

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function generateCompleteBoard() {
  const board = emptyBoard();
  fillBoard(board);
  return board;
}

function fillBoard(board) {
  const cands = candidates(board);

  let minIdx = -1;
  let minSize = 10;
  for (let i = 0; i < 81; i++) {
    if (cands[i] && cands[i].size < minSize) {
      minSize = cands[i].size;
      minIdx = i;
    }
  }

  if (minIdx === -1) return true;
  if (minSize === 0) return false;

  const digits = shuffle([...cands[minIdx]]);
  for (const d of digits) {
    board[minIdx] = d;
    if (fillBoard(board)) return true;
    board[minIdx] = 0;
  }
  return false;
}

const DIFFICULTY_SPECS = {
  // Singles only (Naked / Hidden Single) — never gets stuck on advanced patterns
  easy: { min: 36, max: 42, maxTier: 2, minTier: 1 },
  // Singles + Pointing Pair / Box-Line Reduction / Naked & Hidden Pair — no guessing
  medium: { min: 28, max: 35, maxTier: 4, minTier: 2 },
  // Full human hint-engine techniques (up to Naked Triple & chains) — no X-Wing / guessing
  hard: { min: 22, max: 27, maxTier: 5, minTier: 2 },
};

function digPuzzle(solution, targetClues, maxTier) {
  const puzzle = solution.slice();
  const indices = shuffle(Array.from({ length: 81 }, (_, i) => i));

  let clues = 81;
  for (const idx of indices) {
    if (clues <= targetClues) break;

    const backup = puzzle[idx];
    puzzle[idx] = 0;

    // Sound logical solvability guarantees BOTH uniqueness and human solvability
    // within the target difficulty tier.
    if (!solveLogically(puzzle, maxTier).solved) {
      puzzle[idx] = backup;
    } else {
      clues--;
    }
  }

  return { puzzle, clues };
}

export function generatePuzzle(difficulty = 'medium') {
  const spec = DIFFICULTY_SPECS[difficulty] || DIFFICULTY_SPECS.medium;
  let best = null;

  for (let attempt = 0; attempt < 25; attempt++) {
    const solution = generateCompleteBoard();
    const targetClues = spec.min + Math.floor(Math.random() * (spec.max - spec.min + 1));
    const { puzzle, clues } = digPuzzle(solution, targetClues, spec.maxTier);

    if (clues < spec.min || clues > spec.max) {
      if (!best || Math.abs(clues - spec.max) < Math.abs(best.clues - spec.max)) {
        best = { puzzle, solution, clues };
      }
      continue;
    }

    const analysis = solveLogically(puzzle, spec.maxTier);
    if (analysis.solved && analysis.maxTier >= spec.minTier) {
      return { puzzle, solution };
    }
    best = { puzzle, solution, clues };
  }

  return { puzzle: best.puzzle, solution: best.solution };
}

export function rateDifficulty(board) {
  const clues = board.filter(v => v !== 0).length;
  if (validate(board) && clues > 0 && clues < 81) {
    const analysis = solveLogically(board, 5);
    if (analysis.solved) {
      if (clues >= 36 && analysis.maxTier <= 2) return 'easy';
      if (clues >= 28 && analysis.maxTier <= 4) return 'medium';
      return 'hard';
    }
    if (countSolutions(board, 2) === 1) return 'hard';
  }
  if (clues >= 36) return 'easy';
  if (clues >= 28) return 'medium';
  return 'hard';
}
