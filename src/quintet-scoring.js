// Scoring rules. Shared by the server (authoritative) and the tests.

export const UPPER = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
export const LOWER = ['three', 'four', 'house', 'small', 'large', 'quintet', 'chance'];
export const CATS = [...UPPER, ...LOWER];

const UPPER_BONUS_AT = 63;
const UPPER_BONUS = 35;
const EXTRA_QUINTET_BONUS = 100;

function counts(dice) {
  const c = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) c[d]++;
  return c;
}

const sum = (dice) => dice.reduce((a, b) => a + b, 0);

function longestRun(c) {
  let best = 0;
  let run = 0;
  for (let face = 1; face <= 6; face++) {
    run = c[face] > 0 ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}

export function isQuintet(dice) {
  return dice.every((d) => d === dice[0]);
}

// What a hand is worth in a box, ignoring the joker rule.
export function baseScore(cat, dice) {
  const c = counts(dice);
  const total = sum(dice);
  const upperIndex = UPPER.indexOf(cat);
  if (upperIndex >= 0) return c[upperIndex + 1] * (upperIndex + 1);
  const most = Math.max(...c);
  switch (cat) {
    case 'three': return most >= 3 ? total : 0;
    case 'four': return most >= 4 ? total : 0;
    case 'house': return c.includes(3) && c.includes(2) ? 25 : 0;
    case 'small': return longestRun(c) >= 4 ? 30 : 0;
    case 'large': return longestRun(c) >= 5 ? 40 : 0;
    case 'quintet': return most === 5 ? 50 : 0;
    case 'chance': return total;
    default: return 0;
  }
}

// Every open box for this hand: what it would score and whether it may be picked.
//
// Joker rule: rolling five of a kind when the Quintet box is already filled.
//   1. If the matching upper box is open, it must be used.
//   2. Otherwise any open lower box, at full value (full house 25, straights 30/40).
//   3. Otherwise any open upper box, which scores zero.
// If the Quintet box holds 50 (not a zero), the hand also earns a 100 point bonus.
export function options(dice, scores) {
  const open = CATS.filter((cat) => !(cat in scores));
  const cells = {};
  const joker = isQuintet(dice) && 'quintet' in scores;

  if (!joker) {
    for (const cat of open) cells[cat] = { score: baseScore(cat, dice), allowed: true };
    return { cells, joker: false, bonus: false };
  }

  const matchingUpper = UPPER[dice[0] - 1];
  const upperOpen = !(matchingUpper in scores);
  const anyLowerOpen = open.some((cat) => LOWER.includes(cat));
  const total = sum(dice);
  const jokerValue = { three: total, four: total, house: 25, small: 30, large: 40, chance: total };

  for (const cat of open) {
    const isLower = LOWER.includes(cat);
    const score = isLower ? jokerValue[cat] : baseScore(cat, dice);
    let allowed;
    if (upperOpen) allowed = cat === matchingUpper;
    else if (anyLowerOpen) allowed = isLower;
    else allowed = true;
    cells[cat] = { score, allowed };
  }
  return { cells, joker: true, bonus: scores.quintet === 50 };
}

export function totals(scores, extraQuintets = 0) {
  const add = (cats) => cats.reduce((n, cat) => n + (scores[cat] ?? 0), 0);
  const upper = add(UPPER);
  const upperBonus = upper >= UPPER_BONUS_AT ? UPPER_BONUS : 0;
  const lower = add(LOWER);
  const quintetBonus = extraQuintets * EXTRA_QUINTET_BONUS;
  return {
    upper,
    upperBonus,
    upperDone: UPPER.every((cat) => cat in scores),
    lower,
    quintetBonus,
    total: upper + upperBonus + lower + quintetBonus,
  };
}
