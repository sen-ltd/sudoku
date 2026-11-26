/**
 * Hint engine — detects human-style solving techniques and returns
 * one step at a time with explanation text in ja/en.
 */

import { candidates, rowOf, colOf, peers, validate, isComplete, solve } from './solver.js?v=2';

const PEERS_CACHE = Array.from({ length: 81 }, (_, i) => peers(i));
const UNITS = buildUnits();

export const TECHNIQUE_TIERS = {
  'naked-single': 1,
  'hidden-single': 2,
  'pointing-pair': 3,
  'box-line-reduction': 3,
  'naked-pair': 4,
  'hidden-pair': 4,
  'naked-triple': 5,
  chain: 5,
  solver: 9,
};

/**
 * Attempt to solve a board using only human techniques up to `maxTier`.
 * Every deduction is sound, so `solved === true` guarantees a unique solution
 * solvable without guessing or advanced solver-only techniques.
 *
 * Tiers:
 *   1: Naked Single
 *   2: Hidden Single
 *   3: Pointing Pair, Box-Line Reduction
 *   4: Naked Pair, Hidden Pair
 *   5: Naked Triple (and chains of tiers 3-5)
 */
export function solveLogically(board, maxTierLimit = 5) {
  if (!validate(board)) {
    return { solved: false, maxTier: 0, techniques: new Set(), nonSingleSteps: 0 };
  }

  const b = board.slice();
  const cands = candidates(b);
  let remaining = 0;
  for (let i = 0; i < 81; i++) {
    if (b[i] === 0) {
      if (!cands[i] || cands[i].size === 0) {
        return { solved: false, maxTier: 0, techniques: new Set(), nonSingleSteps: 0 };
      }
      remaining++;
    }
  }

  let maxTier = 0;
  let nonSingleSteps = 0;
  const techniques = new Set();

  const place = (cell, value, tech, tier) => {
    b[cell] = value;
    cands[cell] = null;
    remaining--;
    if (tier > maxTier) maxTier = tier;
    techniques.add(tech);
    for (const p of PEERS_CACHE[cell]) {
      if (cands[p]) {
        cands[p].delete(value);
        if (cands[p].size === 0) return false;
      }
    }
    return true;
  };

  while (remaining > 0) {
    const ns = findNakedSingleInCands(cands);
    if (ns) {
      if (!place(ns.cell, ns.value, 'naked-single', 1)) {
        return { solved: false, maxTier, techniques, nonSingleSteps };
      }
      continue;
    }

    if (maxTierLimit >= 2) {
      const hs = findHiddenSingleInCands(cands);
      if (hs) {
        if (!place(hs.cell, hs.value, 'hidden-single', 2)) {
          return { solved: false, maxTier, techniques, nonSingleSteps };
        }
        continue;
      }
    }

    if (maxTierLimit >= 3) {
      let step = findPointingPairStep(cands) || findBoxLineReductionStep(cands);
      if (!step && maxTierLimit >= 4) {
        step = findNakedPairStep(cands) || findHiddenPairStep(cands);
      }
      if (!step && maxTierLimit >= 5) {
        step = findNakedTripleStep(cands);
      }
      if (step) {
        const tech = kindToTechnique(step.kind);
        const tier = TECHNIQUE_TIERS[tech];
        if (tier > maxTier) maxTier = tier;
        techniques.add(tech);
        nonSingleSteps++;
        for (const { cell, digit } of step.eliminations) {
          cands[cell].delete(digit);
          if (cands[cell].size === 0) {
            return { solved: false, maxTier, techniques, nonSingleSteps };
          }
        }
        continue;
      }
    }

    return { solved: false, maxTier, techniques, nonSingleSteps };
  }

  return {
    solved: isComplete(b),
    maxTier,
    techniques,
    nonSingleSteps,
  };
}

/**
 * @typedef {Object} Hint
 * @property {string} technique - e.g. 'naked-single', 'hidden-single', 'pointing-pair', 'box-line-reduction', 'naked-pair', 'chain'
 * @property {number} cell - index of the cell to fill
 * @property {number} value - the digit to place
 * @property {number[]} highlights - cells to highlight as part of the explanation
 * @property {{ ja: string, en: string }} message - human-readable explanation
 */

export function nextHint(board) {
  const cands = candidates(board);

  const ns = findNakedSingleInCands(cands);
  if (ns) return nakedSingleHint(ns);

  const hs = findHiddenSingleInCands(cands);
  if (hs) return hiddenSingleHint(hs);

  return findChainedHint(cands) || findSolverFallback(board, cands);
}

function findSolverFallback(board, cands) {
  const solution = solve(board);
  if (!solution) return null;

  let target = -1;
  let smallest = 10;
  for (let i = 0; i < 81; i++) {
    if (cands[i] && cands[i].size < smallest) {
      smallest = cands[i].size;
      target = i;
    }
  }
  if (target < 0) return null;

  const value = solution[target];
  const r = rowOf(target) + 1;
  const c = colOf(target) + 1;
  return {
    technique: 'solver',
    cell: target,
    value,
    highlights: [target],
    message: {
      ja: `この局面は Naked Pair / Hidden Pair / ポインティングペア等だけでは詰みません。より高度な技法（X-Wing / XY-Wing など）が必要です。ソルバーによる確定: 行${r}列${c} = ${value}`,
      en: `This state needs techniques beyond the hint engine (X-Wing / XY-Wing etc.). Solver-provided: Row ${r}, Col ${c} = ${value}`,
    },
  };
}

/* ---------- direct singles ---------- */

function nakedSingleHint({ cell, value }) {
  const r = rowOf(cell) + 1;
  const c = colOf(cell) + 1;
  return {
    technique: 'naked-single',
    cell,
    value,
    highlights: [cell],
    message: {
      ja: `行${r}列${c}は候補が ${value} の1つだけです（Naked Single）`,
      en: `Row ${r}, Col ${c} has only one candidate: ${value} (Naked Single)`,
    },
  };
}

function hiddenSingleHint({ cell, value, unit }) {
  const r = rowOf(cell) + 1;
  const c = colOf(cell) + 1;
  return {
    technique: 'hidden-single',
    cell,
    value,
    highlights: unit.cells.slice(),
    message: {
      ja: `${unit.name}で ${value} が入れるのは行${r}列${c}だけです（Hidden Single）`,
      en: `In ${unit.nameEn}, ${value} can only go in Row ${r}, Col ${c} (Hidden Single)`,
    },
  };
}

/* ---------- chain of eliminations ---------- */

function findChainedHint(origCands) {
  const cands = origCands.map(c => c ? new Set(c) : null);
  const chain = [];
  const MAX_STEPS = 60;

  while (chain.length < MAX_STEPS) {
    const ns = findNakedSingleInCands(cands);
    if (ns) return buildChainedHint(chain, ns, 'naked');
    const hs = findHiddenSingleInCands(cands);
    if (hs) return buildChainedHint(chain, hs, 'hidden');

    const step =
      findPointingPairStep(cands)
      || findBoxLineReductionStep(cands)
      || findNakedPairStep(cands)
      || findHiddenPairStep(cands)
      || findNakedTripleStep(cands);
    if (!step) return null;

    for (const { cell, digit } of step.eliminations) cands[cell].delete(digit);
    chain.push(step);
  }
  return null;
}

function buildChainedHint(chain, single, singleKind) {
  if (chain.length === 0) return null;

  const r = rowOf(single.cell) + 1;
  const c = colOf(single.cell) + 1;
  const value = single.value;

  const highlights = new Set();
  for (const step of chain) {
    for (const p of step.places) highlights.add(p);
    for (const e of step.eliminations) highlights.add(e.cell);
  }
  highlights.add(single.cell);

  const technique = chain.length === 1
    ? kindToTechnique(chain[0].kind)
    : 'chain';

  const conclusionJa = singleKind === 'naked'
    ? `行${r}列${c} は ${value} に確定`
    : `${single.unit.name}で ${value} が入るのは 行${r}列${c} のみ（${value} に確定）`;
  const conclusionEn = singleKind === 'naked'
    ? `Row ${r}, Col ${c} = ${value}`
    : `In ${single.unit.nameEn}, ${value} goes only in Row ${r}, Col ${c}`;

  let ja, en;
  if (chain.length === 1) {
    ja = `${chain[0].labelJa} ⇒ ${conclusionJa}（${kindLabel(chain[0].kind)}）`;
    en = `${chain[0].labelEn} ⇒ ${conclusionEn} (${kindLabel(chain[0].kind)})`;
  } else {
    const tally = tallyChain(chain);
    ja = `${chain.length}手の連鎖消去（${tally}）⇒ ${conclusionJa}`;
    en = `${chain.length}-step chain (${tally}) ⇒ ${conclusionEn}`;
  }

  return {
    technique,
    cell: single.cell,
    value,
    highlights: [...highlights],
    message: { ja, en },
  };
}

const KIND_TECHNIQUE = {
  pp: 'pointing-pair',
  blr: 'box-line-reduction',
  np: 'naked-pair',
  hp: 'hidden-pair',
  nt: 'naked-triple',
};

const KIND_LABEL = {
  pp: 'Pointing Pair',
  blr: 'Box-Line Reduction',
  np: 'Naked Pair',
  hp: 'Hidden Pair',
  nt: 'Naked Triple',
};

function kindToTechnique(kind) { return KIND_TECHNIQUE[kind]; }
function kindLabel(kind) { return KIND_LABEL[kind]; }

function tallyChain(chain) {
  const counts = {};
  for (const s of chain) counts[s.kind] = (counts[s.kind] || 0) + 1;
  const parts = [];
  for (const [k, n] of Object.entries(counts)) parts.push(`${KIND_LABEL[k]}×${n}`);
  return parts.join(' + ');
}

/* ---------- step finders (operate on cands) ---------- */

function findNakedSingleInCands(cands) {
  for (let i = 0; i < 81; i++) {
    if (cands[i] && cands[i].size === 1) {
      return { cell: i, value: [...cands[i]][0] };
    }
  }
  return null;
}

function findHiddenSingleInCands(cands) {
  for (const unit of UNITS) {
    for (let d = 1; d <= 9; d++) {
      const places = unit.cells.filter(i => cands[i] && cands[i].has(d));
      if (places.length === 1) {
        return { cell: places[0], value: d, unit };
      }
    }
  }
  return null;
}

function findPointingPairStep(cands) {
  for (let box = 0; box < 9; box++) {
    const br = (box / 3 | 0) * 3;
    const bc = (box % 3) * 3;
    const boxCells = [];
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        boxCells.push((br + dr) * 9 + (bc + dc));
      }
    }
    for (let d = 1; d <= 9; d++) {
      const places = boxCells.filter(i => cands[i] && cands[i].has(d));
      if (places.length < 2 || places.length > 3) continue;

      const rows = new Set(places.map(rowOf));
      if (rows.size === 1) {
        const row = [...rows][0];
        const rowCells = Array.from({ length: 9 }, (_, c) => row * 9 + c);
        const elim = rowCells.filter(i => !places.includes(i) && cands[i] && cands[i].has(d));
        if (elim.length > 0) {
          return {
            kind: 'pp',
            places,
            eliminations: elim.map(cell => ({ cell, digit: d })),
            labelJa: `ボックス${box + 1}内で ${d} の候補は行${row + 1}に揃い、行${row + 1}の他ボックスから ${d} を除外`,
            labelEn: `In Box ${box + 1}, ${d} fits only on Row ${row + 1}; eliminate ${d} from Row ${row + 1} outside the box`,
          };
        }
      }

      const cols = new Set(places.map(colOf));
      if (cols.size === 1) {
        const col = [...cols][0];
        const colCells = Array.from({ length: 9 }, (_, r) => r * 9 + col);
        const elim = colCells.filter(i => !places.includes(i) && cands[i] && cands[i].has(d));
        if (elim.length > 0) {
          return {
            kind: 'pp',
            places,
            eliminations: elim.map(cell => ({ cell, digit: d })),
            labelJa: `ボックス${box + 1}内で ${d} の候補は列${col + 1}に揃い、列${col + 1}の他ボックスから ${d} を除外`,
            labelEn: `In Box ${box + 1}, ${d} fits only on Col ${col + 1}; eliminate ${d} from Col ${col + 1} outside the box`,
          };
        }
      }
    }
  }
  return null;
}

function findBoxLineReductionStep(cands) {
  const lines = [];
  for (let r = 0; r < 9; r++) {
    lines.push({
      kind: 'row', idx: r,
      cells: Array.from({ length: 9 }, (_, c) => r * 9 + c),
      nameJa: `行${r + 1}`, nameEn: `Row ${r + 1}`,
    });
  }
  for (let c = 0; c < 9; c++) {
    lines.push({
      kind: 'col', idx: c,
      cells: Array.from({ length: 9 }, (_, r) => r * 9 + c),
      nameJa: `列${c + 1}`, nameEn: `Col ${c + 1}`,
    });
  }

  for (const line of lines) {
    for (let d = 1; d <= 9; d++) {
      const places = line.cells.filter(i => cands[i] && cands[i].has(d));
      if (places.length < 2 || places.length > 3) continue;
      const boxes = new Set(places.map(i => (rowOf(i) / 3 | 0) * 3 + (colOf(i) / 3 | 0)));
      if (boxes.size !== 1) continue;

      const box = [...boxes][0];
      const br = (box / 3 | 0) * 3;
      const bc = (box % 3) * 3;
      const boxCells = [];
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 3; dc++) {
          boxCells.push((br + dr) * 9 + (bc + dc));
        }
      }
      const elim = boxCells.filter(i => !places.includes(i) && cands[i] && cands[i].has(d));
      if (elim.length > 0) {
        return {
          kind: 'blr',
          places,
          eliminations: elim.map(cell => ({ cell, digit: d })),
          labelJa: `${line.nameJa}で ${d} の候補はボックス${box + 1}にしかなく、ボックス${box + 1}の他セルから ${d} を除外`,
          labelEn: `In ${line.nameEn}, ${d} only appears in Box ${box + 1}; eliminate ${d} from the rest of Box ${box + 1}`,
        };
      }
    }
  }
  return null;
}

function findNakedPairStep(cands) {
  for (const unit of UNITS) {
    const empties = unit.cells.filter(i => cands[i]);
    for (let i = 0; i < empties.length; i++) {
      const ci = cands[empties[i]];
      if (ci.size !== 2) continue;
      for (let j = i + 1; j < empties.length; j++) {
        const cj = cands[empties[j]];
        if (cj.size !== 2) continue;
        const a = [...ci][0], b = [...ci][1];
        if (!cj.has(a) || !cj.has(b)) continue;

        const eliminations = [];
        for (const k of empties) {
          if (k === empties[i] || k === empties[j]) continue;
          if (cands[k].has(a)) eliminations.push({ cell: k, digit: a });
          if (cands[k].has(b)) eliminations.push({ cell: k, digit: b });
        }
        if (eliminations.length === 0) continue;

        const r1 = rowOf(empties[i]) + 1, c1 = colOf(empties[i]) + 1;
        const r2 = rowOf(empties[j]) + 1, c2 = colOf(empties[j]) + 1;
        return {
          kind: 'np',
          places: [empties[i], empties[j]],
          eliminations,
          labelJa: `${unit.name}の行${r1}列${c1}と行${r2}列${c2}の候補が共に {${a},${b}} に限られ（ネイキッドペア）、${unit.name}の他セルから ${a} と ${b} を除外`,
          labelEn: `In ${unit.nameEn}, R${r1}C${c1} and R${r2}C${c2} both have exactly {${a},${b}} (Naked Pair); eliminate ${a} and ${b} from the rest of ${unit.nameEn}`,
        };
      }
    }
  }
  return null;
}

function findHiddenPairStep(cands) {
  for (const unit of UNITS) {
    const empties = unit.cells.filter(i => cands[i]);
    const placesByDigit = {};
    for (let d = 1; d <= 9; d++) {
      const p = empties.filter(i => cands[i].has(d));
      if (p.length === 2) placesByDigit[d] = p;
    }
    const digits = Object.keys(placesByDigit).map(Number);
    for (let i = 0; i < digits.length; i++) {
      for (let j = i + 1; j < digits.length; j++) {
        const a = digits[i], b = digits[j];
        const pa = placesByDigit[a], pb = placesByDigit[b];
        if (pa[0] !== pb[0] || pa[1] !== pb[1]) continue;

        const eliminations = [];
        for (const cell of pa) {
          for (const d of cands[cell]) {
            if (d !== a && d !== b) eliminations.push({ cell, digit: d });
          }
        }
        if (eliminations.length === 0) continue;

        const r1 = rowOf(pa[0]) + 1, c1 = colOf(pa[0]) + 1;
        const r2 = rowOf(pa[1]) + 1, c2 = colOf(pa[1]) + 1;
        return {
          kind: 'hp',
          places: pa.slice(),
          eliminations,
          labelJa: `${unit.name}で ${a} と ${b} の候補は行${r1}列${c1}と行${r2}列${c2}の2マスだけ（ヒドゥンペア）、その2マスから他の候補を除外`,
          labelEn: `In ${unit.nameEn}, ${a} and ${b} only fit in R${r1}C${c1} and R${r2}C${c2} (Hidden Pair); eliminate other candidates from those cells`,
        };
      }
    }
  }
  return null;
}

function findNakedTripleStep(cands) {
  for (const unit of UNITS) {
    const empties = unit.cells.filter(i => cands[i] && cands[i].size >= 2 && cands[i].size <= 3);
    for (let i = 0; i < empties.length; i++) {
      for (let j = i + 1; j < empties.length; j++) {
        for (let k = j + 1; k < empties.length; k++) {
          const union = new Set([...cands[empties[i]], ...cands[empties[j]], ...cands[empties[k]]]);
          if (union.size !== 3) continue;
          const triple = [...union];

          const eliminations = [];
          for (const cell of unit.cells) {
            if (cell === empties[i] || cell === empties[j] || cell === empties[k]) continue;
            if (!cands[cell]) continue;
            for (const d of triple) {
              if (cands[cell].has(d)) eliminations.push({ cell, digit: d });
            }
          }
          if (eliminations.length === 0) continue;

          return {
            kind: 'nt',
            places: [empties[i], empties[j], empties[k]],
            eliminations,
            labelJa: `${unit.name}の3マスの候補が合わせて {${triple.join(',')}} の3つに限られ（ネイキッドトリプル）、${unit.name}の他セルからその3つを除外`,
            labelEn: `In ${unit.nameEn}, three cells share candidates from {${triple.join(',')}} (Naked Triple); eliminate those digits from other cells of ${unit.nameEn}`,
          };
        }
      }
    }
  }
  return null;
}

function buildUnits() {
  const units = [];
  for (let r = 0; r < 9; r++) {
    const cells = Array.from({ length: 9 }, (_, c) => r * 9 + c);
    units.push({ cells, name: `行${r + 1}`, nameEn: `Row ${r + 1}` });
  }
  for (let c = 0; c < 9; c++) {
    const cells = Array.from({ length: 9 }, (_, r) => r * 9 + c);
    units.push({ cells, name: `列${c + 1}`, nameEn: `Col ${c + 1}` });
  }
  for (let b = 0; b < 9; b++) {
    const br = (b / 3 | 0) * 3;
    const bc = (b % 3) * 3;
    const cells = [];
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        cells.push((br + dr) * 9 + (bc + dc));
      }
    }
    units.push({ cells, name: `ボックス${b + 1}`, nameEn: `Box ${b + 1}` });
  }
  return units;
}
