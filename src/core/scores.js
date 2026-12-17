import { CONFIG } from '../config.js';

/** Total points per member for one week, from the append-only ledger. */
export function weeklyTotals(ledger, key, memberIds) {
  const totals = Object.fromEntries(memberIds.map(id => [id, 0]));
  for (const e of ledger) {
    if (e.weekKey !== key || !(e.uid in totals)) continue;
    totals[e.uid] += e.points;
  }
  return totals;
}

/** Members sorted by points. Ties share a rank. */
export function ranking(totals) {
  const rows = Object.entries(totals)
    .map(([uid, points]) => ({ uid, points }))
    .sort((a, b) => b.points - a.points || a.uid.localeCompare(b.uid));
  let rank = 0, prev = null;
  rows.forEach((r, i) => {
    if (r.points !== prev) { rank = i + 1; prev = r.points; }
    r.rank = rank;
  });
  return rows;
}

/** Does this member get the catch-up multiplier right now? */
export function hasCatchUp(uid, totals, config = CONFIG) {
  const values = Object.values(totals);
  if (values.length < 2 || !(uid in totals)) return false;
  const max = Math.max(...values);
  const min = Math.min(...values);
  return totals[uid] === min && max - min >= config.points.catchUpMinGap;
}

/**
 * Who won the week. Everyone tied at the top wins (no shame in a draw).
 * Nobody wins a week with no points. A solo player wins by beating the week before.
 */
export function weekWinners(totals, prevTotals = {}, config = CONFIG) {
  const entries = Object.entries(totals);
  if (entries.length === 0) return [];
  if (entries.length === 1) {
    const [uid, pts] = entries[0];
    if (pts <= 0) return [];
    if (config.pass.soloNeedsToBeat && pts <= (prevTotals[uid] ?? 0)) return [];
    return [uid];
  }
  const max = Math.max(...entries.map(([, p]) => p));
  if (max <= 0) return [];
  return entries.filter(([, p]) => p === max).map(([uid]) => uid).sort();
}
