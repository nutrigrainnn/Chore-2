// Small rule helpers: repeating chores, rotation, favours, ceasefire, verification.
import { CONFIG } from '../config.js';
import { addPeriod, DAY } from './time.js';

/* ---------- repeating chores ---------- */

export function validRepeat(repeat, config = CONFIG) {
  if (!repeat) return true;
  return config.repeat.units.includes(repeat.unit)
    && Number.isInteger(repeat.every) && repeat.every >= 1 && repeat.every <= config.repeat.maxEvery;
}

/**
 * The next due time strictly after `now`. If the app wasn't opened for a while,
 * missed occurrences are skipped instead of piling up (no guilt backlog).
 */
export function nextDueAfter(due, repeat, now) {
  let next = addPeriod(due, repeat.every, repeat.unit);
  let guard = 0;
  while (next <= now && guard++ < 1000) next = addPeriod(next, repeat.every, repeat.unit);
  return next;
}

/**
 * Whose turn is it? Rotates through `rotation` after `last`, skipping anyone
 * on ceasefire or no longer in the household. Returns null when nobody is
 * available (the missions then go on the open board).
 */
export function nextAssignee(rotation, last, available) {
  const list = (rotation ?? []).filter(uid => available.includes(uid));
  if (list.length === 0) return null;
  const fullIdx = (rotation ?? []).indexOf(last);
  if (fullIdx === -1) return list[0];
  for (let i = 1; i <= rotation.length; i++) {
    const cand = rotation[(fullIdx + i) % rotation.length];
    if (list.includes(cand)) return cand;
  }
  return list[0];
}

/* ---------- favours ---------- */
// open → taken → done → settled, or open → cancelled, or taken → (released) → open

export function favourAction(favour, action, uid) {
  const asker = favour.from === uid;
  const taker = favour.takenBy === uid;
  switch (action) {
    case 'take':    return favour.status === 'open' && !asker ? { status: 'taken', takenBy: uid } : null;
    case 'release': return favour.status === 'taken' && taker ? { status: 'open', takenBy: null } : null;
    case 'done':    return favour.status === 'taken' && taker ? { status: 'done' } : null;
    case 'settle':  return favour.status === 'done' && asker ? { status: 'settled' } : null;
    case 'cancel':  return favour.status === 'open' && asker ? { status: 'cancelled' } : null;
    default: return null;
  }
}

/* ---------- ceasefire ---------- */

export function onCeasefire(member, now) {
  return Boolean(member?.ceasefireUntil && member.ceasefireUntil > now);
}

export function canCallCeasefire(member, now, config = CONFIG) {
  if (onCeasefire(member, now)) return { ok: false, reason: 'already' };
  const recent = (member?.ceasefires ?? []).filter(t => now - t < 28 * DAY);
  if (recent.length >= config.ceasefire.perFourWeeks) return { ok: false, reason: 'limit' };
  return { ok: true };
}

/* ---------- verification ---------- */

export function approvalsNeeded(memberCount, config = CONFIG) {
  return Math.max(0, Math.min(config.verification.approvalsNeeded, memberCount - 1));
}

/**
 * A challenge is settled by the household. Everyone except the player who did
 * the chore can vote; the challenger counts as "redo". A tie goes to the doer.
 * Returns 'open' until the result can't change.
 */
export function challengeResult(votes, eligible) {
  const redo = eligible.filter(uid => votes[uid] === 'redo').length;
  const fair = eligible.filter(uid => votes[uid] === 'fair').length;
  const left = eligible.length - redo - fair;
  if (redo > fair + left) return 'redo';   // even if everyone left says fair, redo wins
  if (redo + left <= fair) return 'fair';  // even if everyone left says redo, it's a tie or less
  return 'open';
}
