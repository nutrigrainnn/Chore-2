// Turns a player's move into push notifications for the rest of the squad.
// The caller only says what happened ("I finished mission X"); the server
// checks it really happened, writes the words itself and picks who hears it.
import { CONFIG } from '../src/config.js';
import { weeklyTotals } from '../src/core/scores.js';
import { onCeasefire } from '../src/core/rules.js';
import { AuthError, uidFromToken } from './firestore-rest.js';

const FRESH_MS = 15 * 60_000;           // only announce things that just happened
const ID = /^[A-Za-z0-9_-]{1,80}$/;
export const EVENT_TYPES = ['scored', 'favour', 'won'];

export class NotifyError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createNotifier({ reader, send, now = () => Date.now(), timeZone = 'Pacific/Auckland' }) {
  const sentKeys = new Map();             // event key → time, so each event is announced once
  const perDay = new Map();               // `${uid}:${day}` → count, for the daily cap
  const calls = new Map();                // caller uid → recent call times, to stop floods

  const day = () => new Date(now()).toLocaleDateString('en-CA', { timeZone });
  const once = (key) => {
    if (sentKeys.has(key)) return false;
    sentKeys.set(key, now());
    if (sentKeys.size > 5000) for (const [k, t] of sentKeys) if (now() - t > 2 * 86_400_000) sentKeys.delete(k);
    return true;
  };
  const underCap = (uid) => {
    const k = `${uid}:${day()}`;
    const n = perDay.get(k) ?? 0;
    if (n >= CONFIG.notifications.maxPerDay) return false;
    perDay.set(k, n + 1);
    if (perDay.size > 5000) perDay.clear();
    return true;
  };
  const throttled = (uid) => {
    const recent = (calls.get(uid) ?? []).filter(t => now() - t < 60_000);
    recent.push(now());
    calls.set(uid, recent);
    return recent.length > 30;
  };

  /** Work out what to say to whom. Returns [{ to: [uid], body, key }]. */
  async function plan(token, uid, h, hid, type, id) {
    const name = (u) => h.members?.[u]?.name ?? 'Someone';
    const others = h.memberIds.filter(u => u !== uid);
    const fresh = (t) => typeof t === 'number' && now() - t < FRESH_MS;
    const out = [];

    if (type === 'scored') {
      const m = await reader.get(token, `households/${hid}/missions/${id}`);
      if (!m || m.completedBy !== uid || !fresh(m.completedAt)) return out;
      const awake = others.filter(u => !onCeasefire(h.members?.[u], now()));
      if (m.status === 'pending') out.push({ to: awake, key: `pending:${id}`, body: `${name(uid)} finished \u201c${m.title}\u201d. Give it a thumbs-up?` });
      if (h.memberIds.length > 1 && m.doneWeek) {
        const ledger = await reader.where(token, `households/${hid}`, 'ledger', 'weekKey', m.doneWeek);
        const leader = (entries) => {
          const t = weeklyTotals(entries, m.doneWeek, h.memberIds);
          const best = Math.max(...Object.values(t));
          const top = Object.keys(t).filter(u => t[u] === best);
          return best > 0 && top.length === 1 ? top[0] : null;
        };
        const before = leader(ledger.filter(e => !(e.missionId === id && e.uid === uid && e.type === 'mission')));
        if (leader(ledger) === uid && before !== uid) out.push({ to: awake, key: `lead:${id}`, body: `${name(uid)} just took the lead. Your move.` });
      }
    }

    if (type === 'favour') {
      const f = await reader.get(token, `households/${hid}/favours/${id}`);
      if (!f || !fresh(f.updatedAt ?? f.createdAt)) return out;
      if (f.status === 'open' && f.from === uid) out.push({ to: others, key: `favour-open:${id}`, body: `${name(uid)} needs a favour: ${f.title}. Reward: ${f.offer}` });
      if (f.status === 'taken' && f.takenBy === uid) out.push({ to: [f.from], key: `favour-taken:${id}:${uid}`, body: `${name(uid)} is doing your favour: ${f.title}` });
      if (f.status === 'done' && f.takenBy === uid) out.push({ to: [f.from], key: `favour-done:${id}`, body: `${name(uid)} did your favour. Time to pay up: ${f.offer}` });
    }

    if (type === 'won') {
      const p = await reader.get(token, `households/${hid}/passes/${id}`);
      if (!p || !fresh(p.at)) return out;
      const prizes = (p.prizes ?? []).length ? ` Plus: ${p.prizes.join(', ')}.` : '';
      out.push({ to: [p.uid], key: `won:${id}`, body: `You won last week! Your pass is ready: hand one chore back to the squad.${prizes}` });
    }
    return out;
  }

  /** Handle one call to /api/notify. Resolves to the number of notifications sent. */
  return async function notify(token, body) {
    const { hid, type, id } = body ?? {};
    if (!token || !ID.test(hid ?? '') || !EVENT_TYPES.includes(type) || !ID.test(id ?? '')) throw new NotifyError(400, 'bad request');
    const uid = uidFromToken(token);
    if (!uid) throw new NotifyError(401, 'sign in first');
    if (throttled(uid)) throw new NotifyError(429, 'slow down');

    let h;
    try { h = await reader.get(token, `households/${hid}`); } catch (e) {
      if (e instanceof AuthError) throw new NotifyError(403, 'not your squad');
      throw e;
    }
    // Firestore accepted the token, so the uid inside it is real. Check membership too.
    if (!h || !h.memberIds?.includes(uid)) throw new NotifyError(403, 'not your squad');

    const messages = (await plan(token, uid, h, hid, type, id)).filter(m => m.to.length && once(m.key));
    if (!messages.length) return 0;
    const subs = Object.fromEntries((await reader.list(token, `households/${hid}/push`)).map(d => [d.id, Object.values(d.subs ?? {})]));
    let sent = 0;
    for (const m of messages) {
      for (const to of m.to) {
        if (to === uid || !subs[to]?.length || !underCap(to)) continue;
        const results = await Promise.allSettled(subs[to].map(s => send(s, { title: 'Chore Warfare', body: m.body, tag: m.key.split(':')[0], url: '/#hq' })));
        if (results.some(r => r.status === 'fulfilled' && r.value >= 200 && r.value < 300)) sent++;
      }
    }
    return sent;
  };
}
