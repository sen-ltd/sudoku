import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextHint, solveLogically } from '../src/hints.js';
import { solve, emptyBoard } from '../src/solver.js';

// Board with a naked single at a known position
// Almost solved — only one empty cell
function boardWithOneEmpty() {
  const solution = [
    5,3,4, 6,7,8, 9,1,2,
    6,7,2, 1,9,5, 3,4,8,
    1,9,8, 3,4,2, 5,6,7,
    8,5,9, 7,6,1, 4,2,3,
    4,2,6, 8,5,3, 7,9,1,
    7,1,3, 9,2,4, 8,5,6,
    9,6,1, 5,3,7, 2,8,4,
    2,8,7, 4,1,9, 6,3,5,
    3,4,5, 2,8,6, 1,7,9,
  ];
  solution[0] = 0; // remove cell 0 (should be 5)
  return solution;
}

// Board with multiple empty cells forcing naked singles
function boardWithNakedSingles() {
  const board = [
    0,3,4, 6,7,8, 9,1,2,
    6,7,2, 1,9,5, 3,4,8,
    1,9,8, 3,4,2, 5,6,7,
    8,5,9, 7,6,1, 4,2,3,
    4,2,6, 8,5,3, 7,9,1,
    7,1,3, 9,2,4, 8,5,6,
    9,6,1, 5,3,7, 2,8,4,
    2,8,7, 4,1,9, 6,3,5,
    3,4,5, 2,8,6, 1,7,9,
  ];
  return board;
}

test('nextHint finds naked single in almost-complete board', () => {
  const board = boardWithOneEmpty();
  const hint = nextHint(board);
  assert.ok(hint !== null);
  assert.equal(hint.technique, 'naked-single');
  assert.equal(hint.cell, 0);
  assert.equal(hint.value, 5);
});

test('nextHint returns message in ja and en', () => {
  const board = boardWithOneEmpty();
  const hint = nextHint(board);
  assert.ok(hint.message.ja.length > 0);
  assert.ok(hint.message.en.length > 0);
});

test('nextHint highlights include target cell', () => {
  const board = boardWithOneEmpty();
  const hint = nextHint(board);
  assert.ok(hint.highlights.includes(hint.cell));
});

test('nextHint returns null for complete board', () => {
  const board = [
    5,3,4, 6,7,8, 9,1,2,
    6,7,2, 1,9,5, 3,4,8,
    1,9,8, 3,4,2, 5,6,7,
    8,5,9, 7,6,1, 4,2,3,
    4,2,6, 8,5,3, 7,9,1,
    7,1,3, 9,2,4, 8,5,6,
    9,6,1, 5,3,7, 2,8,4,
    2,8,7, 4,1,9, 6,3,5,
    3,4,5, 2,8,6, 1,7,9,
  ];
  assert.equal(nextHint(board), null);
});

test('naked single hint identifies correct technique', () => {
  const board = boardWithNakedSingles();
  const hint = nextHint(board);
  assert.equal(hint.technique, 'naked-single');
});

// Board designed for hidden single detection
function boardForHiddenSingle() {
  // Row 0 missing several values; digit 5 can only go in one place in row 0
  const board = [
    0,0,4, 6,7,8, 9,1,2,
    6,7,2, 1,9,5, 3,4,8,
    1,9,8, 3,4,2, 5,6,7,
    8,5,9, 7,6,1, 4,2,3,
    4,2,6, 8,5,3, 7,9,1,
    7,1,3, 9,2,4, 8,5,6,
    9,6,1, 5,3,7, 2,8,4,
    2,8,7, 4,1,9, 6,3,5,
    3,4,5, 2,8,6, 1,7,9,
  ];
  return board;
}

test('nextHint finds hidden single or naked single in multi-empty board', () => {
  const board = boardForHiddenSingle();
  const hint = nextHint(board);
  assert.ok(hint !== null);
  assert.ok(['naked-single', 'hidden-single'].includes(hint.technique));
  assert.ok(hint.value >= 1 && hint.value <= 9);
});

test('hint value is valid for the cell', () => {
  const board = boardForHiddenSingle();
  const hint = nextHint(board);
  assert.ok(board[hint.cell] === 0, 'hint cell should be empty');
});

// Verify hint is correct by checking solution
test('hint value matches solution', () => {
  const board = boardForHiddenSingle();
  const solution = solve(board);
  const hint = nextHint(board);
  assert.equal(hint.value, solution[hint.cell]);
});

test('naked single message mentions technique name', () => {
  const board = boardWithOneEmpty();
  const hint = nextHint(board);
  assert.ok(hint.message.en.includes('Naked Single'));
  assert.ok(hint.message.ja.includes('Naked Single'));
});

// Real puzzle that requires Pointing Pair + Box-Line Reduction chain
// to produce the first placeable cell. Regression test for the
// "engine looks stuck on hard puzzles" bug.
test('nextHint chains Pointing Pair and Box-Line Reduction to a placement', () => {
  const board = [
    1,0,4, 0,9,0, 5,0,0,
    0,6,8, 3,0,1, 0,0,2,
    0,0,0, 0,0,0, 0,0,0,
    0,0,0, 0,6,0, 3,5,0,
    9,0,0, 0,0,2, 6,0,7,
    0,0,6, 0,0,0, 0,0,0,
    6,0,5, 0,0,9, 0,3,1,
    0,0,0, 0,2,0, 0,0,8,
    8,0,0, 1,7,0, 0,0,5,
  ];
  const hint = nextHint(board);
  const solution = solve(board);

  assert.ok(hint, 'hint should not be null');
  assert.equal(board[hint.cell], 0, 'hint cell should be empty');
  assert.equal(hint.value, solution[hint.cell], 'hint value must match unique solution');
  assert.ok(
    ['pointing-pair', 'box-line-reduction', 'chain'].includes(hint.technique),
    `technique must be a chain technique, got: ${hint.technique}`,
  );
  assert.ok(hint.highlights.includes(hint.cell), 'highlights must include target cell');
  assert.ok(hint.message.ja.length > 0 && hint.message.en.length > 0);
});

test('solveLogically solves Pointing Pair + Box-Line Reduction puzzle and reports tier >= 3', () => {
  const board = [
    1,0,4, 0,9,0, 5,0,0,
    0,6,8, 3,0,1, 0,0,2,
    0,0,0, 0,0,0, 0,0,0,
    0,0,0, 0,6,0, 3,5,0,
    9,0,0, 0,0,2, 6,0,7,
    0,0,6, 0,0,0, 0,0,0,
    6,0,5, 0,0,9, 0,3,1,
    0,0,0, 0,2,0, 0,0,8,
    8,0,0, 1,7,0, 0,0,5,
  ];
  const res = solveLogically(board, 5);
  assert.equal(res.solved, true);
  assert.ok(res.maxTier >= 3, `expected maxTier >= 3, got ${res.maxTier}`);
  assert.equal(solveLogically(board, 2).solved, false);
});

test('solveLogically rejects invalid board', () => {
  const board = emptyBoard();
  board[0] = 5;
  board[1] = 5;
  const res = solveLogically(board, 5);
  assert.equal(res.solved, false);
});
