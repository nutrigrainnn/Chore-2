// The drill sergeant. Teases, never shames.

const pick = (list, seed) => list[Math.abs(seed) % list.length];

export function standingLine(state) {
  const { ranking, uid, members, now } = state;
  const name = (id) => members.find(m => m.uid === id)?.name ?? 'Someone';
  const seed = Math.floor(now / 3_600_000);
  if (members.length === 1) {
    return pick(['Sarge: It\u2019s you versus last week\u2019s you. Make it close.', 'Sarge: Beat your own score. I\u2019m watching.'], seed);
  }
  const total = ranking.reduce((s, r) => s + r.points, 0);
  if (total === 0) return pick(['Sarge: Fresh week. Nobody\u2019s scored. First blood is yours.', 'Sarge: Scoreboard\u2019s empty. Somebody impress me.'], seed);
  const top = ranking.filter(r => r.rank === 1);
  if (top.length > 1) return 'Sarge: Dead heat at the top. Interesting.';
  if (top[0].uid === uid) return pick(['Sarge: You hold the lead. Don\u2019t get comfy.', 'Sarge: Top of the board. Respect.'], seed);
  return pick([`Sarge: ${name(top[0].uid)} has the lead. Your move, soldier.`, `Sarge: ${name(top[0].uid)} is out in front. Fancy that?`], seed);
}

export const DONE_LINES = [
  'Done. Respect.', 'Mission complete.', 'Smashed it.', 'Another one down.', 'Look at you go.', 'Tidy work, soldier.',
];

export const CLEARED_LINES = [
  'Whole chore cleared! The squad salutes you.', 'Chore cleared. That\u2019s how it\u2019s done.', 'Every step done. Legend.',
];

export function doneLine(seed) { return pick(DONE_LINES, seed); }
export function clearedLine(seed) { return pick(CLEARED_LINES, seed); }
