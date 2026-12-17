import { CONFIG } from '../config.js';

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

function pad(n) { return String(n).padStart(2, '0'); }
function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

/** Local midnight at the start of the week containing `ts`. */
export function weekStart(ts, startDay = CONFIG.week.startDay) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  const back = (d.getDay() - startDay + 7) % 7;
  d.setDate(d.getDate() - back);
  return d.getTime();
}

/** A stable key for the week containing `ts`, e.g. "2026-12-14". */
export function weekKey(ts, startDay = CONFIG.week.startDay) {
  return ymd(new Date(weekStart(ts, startDay)));
}

function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function shiftWeekKey(key, weeks) {
  const d = keyToDate(key);
  d.setDate(d.getDate() + weeks * 7);
  return ymd(d);
}

export function prevWeekKey(key) { return shiftWeekKey(key, -1); }

/** Whole days left in the current week, counting today. */
export function daysLeftInWeek(ts, startDay = CONFIG.week.startDay) {
  const next = new Date(weekStart(ts, startDay));
  next.setDate(next.getDate() + 7);
  return Math.max(1, Math.ceil((next.getTime() - ts) / DAY));
}

/** Add `every` days or weeks to a timestamp, keeping the local time of day. */
export function addPeriod(ts, every, unit) {
  const d = new Date(ts);
  d.setDate(d.getDate() + every * (unit === 'week' ? 7 : 1));
  return d.getTime();
}

/** Local midnight of the day containing `ts`. */
export function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
