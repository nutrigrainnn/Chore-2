import { CONFIG } from '../config.js';
import { HOUR } from './time.js';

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

/** An open mission nobody has touched for a while can be raided for a bonus. */
export function isRaidable(mission, now, config = CONFIG) {
  if (mission.status !== 'open') return false;
  const since = mission.openedAt ?? mission.createdAt ?? now;
  return now - since >= config.points.raidAfterHours * HOUR;
}

/**
 * Points for completing a mission, with each bonus listed so the ledger can
 * show exactly where they came from.
 */
export function earnedPoints({ mission, raided = false, catchUp = false }, config = CONFIG) {
  const base = missionPoints(mission.effort, mission.dread, config);
  const parts = [{ type: 'base', points: base }];
  if (catchUp) {
    const extra = Math.ceil(base * config.points.catchUpMultiplier) - base;
    if (extra > 0) parts.push({ type: 'catch-up', points: extra });
  }
  if (raided) parts.push({ type: 'raid', points: config.points.raidBonus });
  if (mission.passedBy) parts.push({ type: 'pass', points: config.points.passBonus });
  return { total: parts.reduce((s, p) => s + p.points, 0), parts };
}

/** Points a mission is worth right now, as shown on its token. */
export function displayPoints(mission, now, config = CONFIG) {
  const raided = isRaidable(mission, now, config);
  return earnedPoints({ mission, raided }, config).total;
}
