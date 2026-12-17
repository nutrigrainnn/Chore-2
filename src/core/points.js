import { CONFIG } from '../config.js';

/** Base points for one mission: effort weight × dread (1–3). */
export function missionPoints(effort, dread, config = CONFIG) {
  const e = config.points.effort[effort];
  if (e === undefined) throw new Error(`Unknown effort: ${effort}`);
  const { min, max } = config.points.dread;
  if (!Number.isInteger(dread) || dread < min || dread > max) {
    throw new Error(`Dread must be a whole number from ${min} to ${max}`);
  }
  return e * dread;
}

/** How many average missions until a player can afford something. */
export function missionsAway(balance, price, avgPointsPerMission) {
  const short = price - balance;
  if (short <= 0) return 0;
  return Math.ceil(short / Math.max(1, avgPointsPerMission));
}
