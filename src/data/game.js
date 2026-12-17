// The game: every action a player can take, written against the small db
// interface (memory-db.js or firebase-db.js). Points only ever go into the
// append-only ledger; scores are worked out from it.
import { CONFIG } from '../config.js';
import { weekKey, prevWeekKey, addPeriod, DAY } from '../core/time.js';
import { earnedPoints, isRaidable } from '../core/points.js';
import { weeklyTotals, ranking, hasCatchUp, weekWinners } from '../core/scores.js';
import { planChore } from '../core/chore.js';
import { tierPrice, isPrice, prizePrice, balanceOf, SHOP_CLOSED } from '../core/prizes.js';
import {
  validRepeat, nextDueAfter, nextAssignee, favourAction,
  onCeasefire, canCallCeasefire, approvalsNeeded, challengeResult,
} from '../core/rules.js';

export const COLOURS = ['sky', 'tomato', 'grass', 'sun', 'teal', 'pink', 'orange', 'lilac'];

export class GameError extends Error {
  constructor(code, message) { super(message ?? code); this.code = code; }
}

const ACTIVE = ['open', 'claimed', 'pending', 'disputed'];

// A short, Firestore-safe key for a push endpoint (no dots or slashes).
function pushKey(endpoint) {
  let h = 0;
  for (const c of String(endpoint)) h = (Math.imul(h, 31) + c.codePointAt(0)) >>> 0;
  return `d${h.toString(36)}${String(endpoint).length.toString(36)}`;
}

function cleanText(s, max) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Keep a member's lifetime points in step with a ledger entry (inside the same
 * transaction). Players whose bank isn't open yet are left for openBank().
 */
function bank(tx, ref, h, uid, points) {
  const earned = h.members?.[uid]?.earned;
  if (typeof earned === 'number') tx.update(ref, { [`members.${uid}.earned`]: earned + points });
}

export class Game {
  constructor(db, { now = () => Date.now(), random = Math.random } = {}) {
    this.db = db;
    this.now = now;
    this.random = random;
    this.hid = null;
  }

  get uid() { return this.db.uid; }
  H(sub = '') { return `households/${this.hid}${sub ? '/' + sub : ''}`; }

  /* ---------------- set-up ---------------- */

  async init() {
    await this.db.signIn();
    const me = await this.db.get(`users/${this.uid}`);
    this.hid = me?.householdId ?? null;
    if (this.hid) {
      const h = await this.db.get(this.H()).catch(() => null);
      if (!h || !h.memberIds?.includes(this.uid)) this.hid = null;
    }
    return this.hid;
  }

  /**
   * Leave the squad. Your claimed missions go back on the open board, favours
   * you'd taken go back to the squad, and your open asks are cancelled. Your
   * past points stay in the squad's history. You can rejoin with the code.
   */
  async leaveHousehold() {
    const uid = this.uid, hid = this.hid, now = this.now();
    if (!hid) return false;
    // Tidy up first, while still a member (the rules only let members write these).
    const active = await this.db.query(this.H('missions'), [['active', '==', true]]);
    const favours = await this.db.query(this.H('favours'), [['status', 'in', ['open', 'taken', 'done']]]);
    const h0 = await this.db.get(this.H());
    const others = h0.memberIds.filter(u => u !== uid);
    const needs = approvalsNeeded(others.length);
    await this.db.transaction(async (tx) => {
      for (const m of active) {
        if (m.status === 'claimed' && m.claimedBy === uid) {
          tx.update(this.H(`missions/${m.id}`), { status: 'open', claimedBy: null, assigned: false, openedAt: now, raided: false });
        } else if (m.status === 'pending' && m.completedBy === uid) {
          // Nobody's left to wave it through for you: it counts as done.
          tx.update(this.H(`missions/${m.id}`), { status: 'done', active: false, 'proof.photo': false });
          tx.delete(this.H(`proofs/${m.id}`));
        } else if (m.status === 'pending') {
          // One fewer player: a thumbs-up you'd have given may no longer be possible.
          const approvals = m.proof.approvals.filter(u => u !== uid);
          const need = Math.min(m.proof.needs, needs);
          if (approvals.length >= need) {
            tx.update(this.H(`missions/${m.id}`), { status: 'done', active: false, 'proof.approvals': approvals, 'proof.needs': need, 'proof.photo': false });
            tx.delete(this.H(`proofs/${m.id}`));
          } else {
            tx.update(this.H(`missions/${m.id}`), { 'proof.approvals': approvals, 'proof.needs': need });
          }
        }
      }
      for (const f of favours) {
        if (f.from === uid && f.status === 'open') tx.update(this.H(`favours/${f.id}`), { status: 'cancelled', updatedAt: now });
        else if (f.takenBy === uid && f.status === 'taken') tx.update(this.H(`favours/${f.id}`), { status: 'open', takenBy: null, updatedAt: now });
      }
    });
    // Then step out of the squad.
    await this.db.transaction(async (tx) => {
      const h = await tx.get(this.H());
      if (!h.memberIds.includes(uid)) return;
      const { [uid]: _gone, ...members } = h.members;
      tx.update(this.H(), { memberIds: h.memberIds.filter(u => u !== uid), members });
      tx.delete(this.H(`push/${uid}`));
      tx.delete(`users/${uid}`);
    });
    this.hid = null;
    return true;
  }

  makeCode() {
    const { inviteAlphabet: a, inviteCodeLength: n } = CONFIG.household;
    let s = '';
    for (let i = 0; i < n; i++) s += a[Math.floor(this.random() * a.length)];
    return s;
  }

  newMember(name, colour) {
    return { name, colour, joinedAt: this.now(), ceasefireUntil: 0, ceasefires: [], challenges: [], earned: 0, spent: 0 };
  }

  /**
   * Squads made before the example chore was dropped still have it. Clear it
   * away unless it was already done (done ones stay: they're in the scores).
   */
  async removeExampleMission() {
    const left = await this.db.query(this.H('missions'), [['choreTitle', '==', 'Quick win'], ['active', '==', true]]);
    let removed = 0;
    for (const m of left) {
      if (m.choreId !== null || !['open', 'claimed'].includes(m.status)) continue;
      await this.db.delete(this.H(`missions/${m.id}`));
      removed++;
    }
    return removed;
  }

  async createHousehold({ householdName, playerName }) {
    const name = cleanText(playerName, CONFIG.household.nameMaxLength);
    if (!name) throw new GameError('name-required', 'Pick a name first.');
    const hname = cleanText(householdName, CONFIG.household.nameMaxLength) || `${name}'s squad`;
    const uid = this.uid;
    const hid = this.db.newId();
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = this.makeCode();
      const ok = await this.db.transaction(async (tx) => {
        if (await tx.get(`codes/${code}`)) return false;
        tx.set(`households/${hid}`, {
          name: hname, code, createdBy: uid, createdAt: this.now(),
          memberIds: [uid], members: { [uid]: this.newMember(name, COLOURS[0]) },
          settings: { verification: CONFIG.verification.enabledByDefault },
          tourDone: {},
        });
        tx.set(`codes/${code}`, { householdId: hid });
        tx.set(`users/${uid}`, { householdId: hid });
        return true;
      });
      if (ok) { this.hid = hid; return { hid, code }; }
    }
    throw new GameError('code-clash', 'Could not make an invite code. Try again.');
  }

  async joinHousehold({ code, playerName }) {
    const name = cleanText(playerName, CONFIG.household.nameMaxLength);
    if (!name) throw new GameError('name-required', 'Pick a name first.');
    const clean = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const entry = await this.db.get(`codes/${clean}`);
    if (!entry) throw new GameError('bad-code', 'No squad with that code. Check the letters?');
    const hid = entry.householdId;
    const uid = this.uid;
    await this.db.transaction(async (tx) => {
      const h = await tx.get(`households/${hid}`);
      if (!h) throw new GameError('bad-code', 'That squad no longer exists.');
      if (h.memberIds.includes(uid)) { tx.set(`users/${uid}`, { householdId: hid }); return; }
      if (h.memberIds.length >= CONFIG.household.maxPlayers) {
        throw new GameError('full', `That squad is full (${CONFIG.household.maxPlayers} players max).`);
      }
      const used = new Set(Object.values(h.members).map(m => m.colour));
      const colour = COLOURS.find(c => !used.has(c)) ?? COLOURS[h.memberIds.length % COLOURS.length];
      tx.update(`households/${hid}`, {
        memberIds: [...h.memberIds, uid],
        [`members.${uid}`]: this.newMember(name, colour),
      });
      tx.set(`users/${uid}`, { householdId: hid });
    });
    this.hid = hid;
    return { hid };
  }

  /* ---------------- reading ---------------- */

  /** Subscribe to everything the screens need. Calls cb(state) on any change. */
  watch(cb, onError) {
    const wk = weekKey(this.now());
    const keys = [wk, prevWeekKey(wk), prevWeekKey(prevWeekKey(wk))];
    const state = { household: null, active: [], doneThisWeek: [], ledger: [], chores: [], favours: [], passes: [], buys: [] };
    const ready = new Set();
    const parts = ['household', 'active', 'doneThisWeek', 'ledger', 'chores', 'favours', 'passes', 'buys'];
    const emit = (part) => (value) => {
      state[part] = value;
      ready.add(part);
      if (ready.size === parts.length) cb(this.snapshot(state));
    };
    const unsubs = [
      this.db.watchDoc(this.H(), emit('household'), onError),
      this.db.watchQuery(this.H('missions'), [['active', '==', true]], emit('active'), onError),
      this.db.watchQuery(this.H('missions'), [['doneWeek', '==', wk]], emit('doneThisWeek'), onError),
      this.db.watchQuery(this.H('ledger'), [['weekKey', 'in', keys]], emit('ledger'), onError),
      this.db.watchQuery(this.H('chores'), [['repeating', '==', true]], emit('chores'), onError),
      this.db.watchQuery(this.H('favours'), [['status', 'in', ['open', 'taken', 'done']]], emit('favours'), onError),
      this.db.watchQuery(this.H('passes'), [['validWeek', '==', wk]], emit('passes'), onError),
      // The prize shop is newer than the rest: if the published rules don't
      // cover it yet, keep the rest of the game working and close the shop.
      this.db.watchQuery(this.H('buys'), [['status', '==', 'owed']], emit('buys'), (e) => {
        if (e?.code !== 'permission-denied') return onError?.(e);
        state.shopClosed = true;
        emit('buys')([]);
      }),
    ];
    return () => unsubs.forEach(u => u());
  }

  /** Turn raw documents into what the screens show. Pure, so it's easy to test. */
  snapshot(raw) {
    const now = this.now();
    const wk = weekKey(now);
    const h = raw.household;
    if (!h) return { ready: true, household: null };
    const memberIds = h.memberIds;
    const members = memberIds.map(uid => ({ uid, ...h.members[uid], onCeasefire: onCeasefire(h.members[uid], now) }));
    const totals = weeklyTotals(raw.ledger, wk, memberIds);
    const missions = new Map();
    for (const m of [...raw.doneThisWeek, ...raw.active]) missions.set(m.id, m);
    const favourCutoff = now - CONFIG.favours.openForDays * DAY;
    const lastKey = prevWeekKey(wk);
    const lastTotals = weeklyTotals(raw.ledger, lastKey, memberIds);
    const beforeTotals = weeklyTotals(raw.ledger, prevWeekKey(lastKey), memberIds);
    return {
      ready: true,
      now, weekKey: wk, uid: this.uid, hid: this.hid,
      household: h, members, memberIds,
      totals, ranking: ranking(totals),
      catchUp: hasCatchUp(this.uid, totals),
      missions: [...missions.values()],
      ledger: raw.ledger.filter(e => e.weekKey === wk).sort((a, b) => b.at - a.at),
      chores: raw.chores.sort((a, b) => a.nextDue - b.nextDue),
      favours: raw.favours.filter(f => f.status !== 'open' || f.createdAt >= favourCutoff).sort((a, b) => b.createdAt - a.createdAt),
      myPasses: raw.passes.filter(p => p.uid === this.uid && !p.usedOn),
      passes: raw.passes,
      verification: Boolean(h.settings?.verification),
      verificationBy: h.settings?.verificationBy ?? null,
      verificationAt: h.settings?.verificationAt ?? null,
      prizes: (h.settings?.prizes ?? []).map(p => ({ ...p, price: prizePrice(p) })).sort((a, b) => a.price - b.price),
      balance: Math.max(0, balanceOf(h.members[this.uid])),
      buys: (raw.buys ?? []).sort((a, b) => b.at - a.at),
      shopClosed: Boolean(raw.shopClosed),
      approvalsNeeded: approvalsNeeded(memberIds.length),
      lastWeek: { key: lastKey, totals: lastTotals, winners: weekWinners(lastTotals, beforeTotals) },
      tourDone: Boolean(h.tourDone?.[this.uid]),
    };
  }

  /* ---------------- chores and missions ---------------- */

  missionDoc(step, i, chore, extra = {}) {
    return {
      choreId: chore.id, choreTitle: chore.title, title: step.title, order: i,
      effort: step.effort, dread: step.dread, status: 'open', claimedBy: null, assigned: false,
      raided: false, createdAt: this.now(), openedAt: this.now(), active: true, doneWeek: null, passedBy: null,
      ...extra,
    };
  }

  /**
   * Capture a chore: break it into missions. With `repeat` ({every, unit}) it
   * comes back on schedule; with `rotate` it's assigned to players in turn.
   */
  async captureChore(text, { repeat = null, rotate = false, firstUp = null } = {}) {
    const plan = planChore(text);
    if (!plan) throw new GameError('empty', 'Type a chore first.');
    if (!validRepeat(repeat)) throw new GameError('bad-repeat', 'That repeat schedule doesn\u2019t work.');
    const h = await this.db.get(this.H());
    const now = this.now();
    const choreId = this.db.newId();
    const assignee = rotate
      ? (firstUp && h.memberIds.includes(firstUp) ? firstUp : nextAssignee(h.memberIds, null, this.available(h)))
      : null;
    const chore = {
      title: plan.title, steps: plan.steps, repeating: Boolean(repeat), repeat: repeat ?? null,
      rotate: Boolean(rotate && repeat), lastAssignee: assignee, nextDue: repeat ? addPeriod(now, repeat.every, repeat.unit) : null,
      createdBy: this.uid, createdAt: now, paused: false,
    };
    const ids = [];
    await this.db.transaction(async (tx) => {
      tx.set(this.H(`chores/${choreId}`), chore);
      plan.steps.forEach((s, i) => {
        const id = this.db.newId();
        ids.push(id);
        tx.set(this.H(`missions/${id}`), this.missionDoc(s, i, { id: choreId, title: plan.title },
          assignee ? { status: 'claimed', claimedBy: assignee, assigned: true } : {}));
      });
    });
    return { choreId, missionIds: ids };
  }

  available(h) {
    const now = this.now();
    return h.memberIds.filter(uid => !onCeasefire(h.members[uid], now));
  }

  /** Create missions for repeating chores that have come due. Safe to call from every device. */
  async ensureRepeats() {
    const now = this.now();
    const due = (await this.db.query(this.H('chores'), [['repeating', '==', true]]))
      .filter(c => !c.paused && c.nextDue <= now);
    let created = 0;
    for (const c of due) {
      const leftovers = await this.db.query(this.H('missions'), [['choreId', '==', c.id], ['active', '==', true]]);
      await this.db.transaction(async (tx) => {
        const chore = await tx.get(this.H(`chores/${c.id}`));
        if (!chore || chore.paused || !chore.repeating || chore.nextDue > now) return;
        const h = await tx.get(this.H());
        const assignee = chore.rotate ? nextAssignee(h.memberIds, chore.lastAssignee, this.available(h)) : null;
        // Last round's unfinished mission quietly retires: no backlog, no guilt.
        for (const m of leftovers) {
          if (m.status === 'open' || m.status === 'claimed') tx.update(this.H(`missions/${m.id}`), { status: 'retired', active: false });
        }
        chore.steps.forEach((s, i) => {
          tx.set(this.H(`missions/${this.db.newId()}`), this.missionDoc(s, i, { id: c.id, title: chore.title },
            assignee ? { status: 'claimed', claimedBy: assignee, assigned: true } : {}));
        });
        tx.update(this.H(`chores/${c.id}`), {
          nextDue: nextDueAfter(chore.nextDue, chore.repeat, now),
          lastAssignee: assignee ?? chore.lastAssignee,
        });
        created += chore.steps.length;
      });
    }
    return created;
  }

  async setChorePaused(choreId, paused) {
    const patch = { paused };
    if (!paused) {
      const c = await this.db.get(this.H(`chores/${choreId}`));
      if (c && c.nextDue < this.now()) patch.nextDue = this.now();
    }
    await this.db.update(this.H(`chores/${choreId}`), patch);
  }

  async deleteChore(choreId) {
    const open = await this.db.query(this.H('missions'), [['choreId', '==', choreId], ['active', '==', true]]);
    await this.db.transaction(async (tx) => {
      tx.delete(this.H(`chores/${choreId}`));
      for (const m of open) if (m.status === 'open' || m.status === 'claimed') tx.delete(this.H(`missions/${m.id}`));
    });
  }

  async updateChore(choreId, { repeat, rotate }) {
    if (!validRepeat(repeat)) throw new GameError('bad-repeat', 'That repeat schedule doesn\u2019t work.');
    await this.db.update(this.H(`chores/${choreId}`), { repeat, rotate: Boolean(rotate) });
  }

  async claim(mid) {
    const uid = this.uid, now = this.now();
    await this.db.transaction(async (tx) => {
      const m = await tx.get(this.H(`missions/${mid}`));
      if (!m || m.status !== 'open') throw new GameError('taken', 'Someone beat you to it.');
      tx.update(this.H(`missions/${mid}`), { status: 'claimed', claimedBy: uid, raided: isRaidable(m, now), claimedAt: now });
    });
  }

  async unclaim(mid) {
    await this.db.transaction(async (tx) => {
      const m = await tx.get(this.H(`missions/${mid}`));
      if (!m || m.status !== 'claimed' || m.claimedBy !== this.uid) return;
      tx.update(this.H(`missions/${mid}`), { status: 'open', claimedBy: null, assigned: false, raided: false });
    });
  }

  async editMission(mid, { effort, dread, title }) {
    const patch = {};
    if (effort !== undefined) {
      if (!(effort in CONFIG.points.effort)) throw new GameError('bad-effort');
      patch.effort = effort;
    }
    if (dread !== undefined) {
      if (!Number.isInteger(dread) || dread < CONFIG.points.dread.min || dread > CONFIG.points.dread.max) throw new GameError('bad-dread');
      patch.dread = dread;
    }
    if (title !== undefined) {
      const t = cleanText(title, CONFIG.missions.titleMaxLength);
      if (!t) throw new GameError('empty');
      patch.title = t;
    }
    await this.db.transaction(async (tx) => {
      const m = await tx.get(this.H(`missions/${mid}`));
      if (!m || !['open', 'claimed'].includes(m.status)) throw new GameError('locked', 'Finished missions can\u2019t be changed.');
      tx.update(this.H(`missions/${mid}`), patch);
    });
  }

  async deleteMission(mid) {
    await this.db.transaction(async (tx) => {
      const m = await tx.get(this.H(`missions/${mid}`));
      if (!m || !['open', 'claimed'].includes(m.status)) throw new GameError('locked', 'Finished missions stay on the record.');
      tx.delete(this.H(`missions/${mid}`));
    });
  }

  /**
   * Complete a mission. Open missions can be completed in one tap (claim and
   * finish together). Returns what was earned and whether the whole chore is done.
   */
  async complete(mid, { photo = null } = {}) {
    const uid = this.uid, now = this.now(), wk = weekKey(now);
    const ledger = await this.db.query(this.H('ledger'), [['weekKey', '==', wk]]);
    const h0 = await this.db.get(this.H());
    const catchUp = hasCatchUp(uid, weeklyTotals(ledger, wk, h0.memberIds));
    if (photo && photo.length > CONFIG.verification.photoMaxBytes * 1.4) throw new GameError('photo-too-big', 'That photo is too big.');
    let result;
    await this.db.transaction(async (tx) => {
      const m = await tx.get(this.H(`missions/${mid}`));
      const h = await tx.get(this.H());
      if (!m) throw new GameError('gone', 'That mission has gone.');
      const mine = m.status === 'claimed' && m.claimedBy === uid;
      if (!mine && m.status !== 'open') throw new GameError('taken', 'That one\u2019s someone else\u2019s.');
      const raided = mine ? Boolean(m.raided) : isRaidable(m, now);
      const earned = earnedPoints({ mission: m, raided, catchUp });
      const needs = h.settings?.verification ? approvalsNeeded(h.memberIds.length) : 0;
      tx.update(this.H(`missions/${mid}`), {
        status: needs > 0 ? 'pending' : 'done', active: needs > 0, doneWeek: wk,
        claimedBy: uid, completedBy: uid, completedAt: now, earned: earned.total,
        proof: needs > 0 ? { needs, approvals: [], photo: Boolean(photo) } : null, challenge: null,
      });
      if (photo && needs > 0) tx.set(this.H(`proofs/${mid}`), { data: photo, by: uid, at: now });
      tx.set(this.H(`ledger/${this.db.newId()}`), {
        uid, points: earned.total, parts: earned.parts, type: 'mission', missionId: mid,
        title: m.title, weekKey: wk, at: now, by: uid,
      });
      bank(tx, this.H(), h, uid, earned.total);
      result = { earned, choreId: m.choreId, pending: needs > 0 };
    });
    if (result.choreId) {
      const left = await this.db.query(this.H('missions'), [['choreId', '==', result.choreId], ['active', '==', true]]);
      result.choreCleared = left.every(m => m.id === mid || !['open', 'claimed'].includes(m.status));
    } else {
      result.choreCleared = false;
    }
    return result;
  }

  /* ---------------- the winner's pass ---------------- */

  /**
   * Hand out passes for last week's winner(s). Safe to call from every device.
   * Returns the winners and any passes this call created (for the push).
   */
  async settleWeek() {
    const now = this.now(), wk = weekKey(now), last = prevWeekKey(wk), before = prevWeekKey(last);
    const h = await this.db.get(this.H());
    const ledger = await this.db.query(this.H('ledger'), [['weekKey', 'in', [last, before]]]);
    const winners = weekWinners(weeklyTotals(ledger, last, h.memberIds), weeklyTotals(ledger, before, h.memberIds));
    const newPasses = [];
    for (const uid of winners) {
      const pid = `${last}_${uid}`;
      await this.db.transaction(async (tx) => {
        if (await tx.get(this.H(`passes/${pid}`))) return;
        newPasses.push(pid);
        tx.set(this.H(`passes/${pid}`), { uid, wonWeek: last, validWeek: wk, usedOn: null, usedAt: null, count: CONFIG.pass.perWin, at: now });
      });
    }
    return { winners, newPasses: [...new Set(newPasses)] };
  }

  /** Use a pass: one of your chores goes back on the open board. */
  async usePass(mid) {
    const uid = this.uid, now = this.now(), wk = weekKey(now);
    const passes = (await this.db.query(this.H('passes'), [['uid', '==', uid], ['validWeek', '==', wk]])).filter(p => !p.usedOn);
    if (!passes.length) throw new GameError('no-pass', 'No pass left this week.');
    const pid = passes[0].id;
    await this.db.transaction(async (tx) => {
      const p = await tx.get(this.H(`passes/${pid}`));
      const m = await tx.get(this.H(`missions/${mid}`));
      if (!p || p.usedOn) throw new GameError('no-pass', 'No pass left this week.');
      if (!m || m.status !== 'claimed' || m.claimedBy !== uid) throw new GameError('not-yours', 'You can only pass on your own chores.');
      tx.update(this.H(`passes/${pid}`), { usedOn: mid, usedAt: now });
      tx.update(this.H(`missions/${mid}`), { status: 'open', claimedBy: null, assigned: false, passedBy: uid, openedAt: now, raided: false });
    });
    return true;
  }

  /* ---------------- push subscriptions ---------------- */

  /** Remember this device's push subscription so the server can reach it. */
  async savePushSubscription(sub) {
    const key = pushKey(sub.endpoint);
    await this.db.transaction(async (tx) => {
      const cur = (await tx.get(this.H(`push/${this.uid}`)))?.subs ?? {};
      const subs = { ...cur, [key]: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } } };
      // Keep the newest few devices.
      const keep = Object.fromEntries(Object.entries(subs).slice(-5));
      tx.set(this.H(`push/${this.uid}`), { subs: keep, at: this.now() });
    });
    return true;
  }

  async removePushSubscription(endpoint) {
    await this.db.transaction(async (tx) => {
      const cur = (await tx.get(this.H(`push/${this.uid}`)))?.subs ?? {};
      const { [pushKey(endpoint)]: _gone, ...rest } = cur;
      tx.set(this.H(`push/${this.uid}`), { subs: rest, at: this.now() });
    });
    return true;
  }

  /* ---------------- the prize shop ---------------- */

  /** Add a prize to the shop. Anyone in the squad can. */
  async addPrize(text, price = tierPrice(CONFIG.prizes.defaultTier)) {
    const t = cleanText(text, CONFIG.prizes.textMaxLength);
    if (!t) throw new GameError('empty', 'Name the prize first.');
    if (!isPrice(price)) throw new GameError('price', 'Pick a price.');
    await this.db.transaction(async (tx) => {
      const h = await tx.get(this.H());
      const prizes = h.settings?.prizes ?? [];
      if (prizes.length >= CONFIG.prizes.max) throw new GameError('limit', `That\u2019s the most prizes (${CONFIG.prizes.max}). Remove one first.`);
      if (prizes.some(p => p.text.toLowerCase() === t.toLowerCase())) throw new GameError('dupe', 'That prize is already on the list.');
      tx.update(this.H(), { 'settings.prizes': [...prizes, { id: this.db.newId(), text: t, price, by: this.uid, at: this.now() }] });
    });
    return true;
  }

  async setPrizePrice(id, price) {
    if (!isPrice(price)) throw new GameError('price', 'Pick a price.');
    await this.db.transaction(async (tx) => {
      const h = await tx.get(this.H());
      tx.update(this.H(), { 'settings.prizes': (h.settings?.prizes ?? []).map(p => (p.id === id ? { ...p, price } : p)) });
    });
    return true;
  }

  async removePrize(id) {
    await this.db.transaction(async (tx) => {
      const h = await tx.get(this.H());
      tx.update(this.H(), { 'settings.prizes': (h.settings?.prizes ?? []).filter(p => p.id !== id) });
    });
    return true;
  }

  /**
   * Older households were made before points could be spent. Work out this
   * player's lifetime points from the ledger once, then keep a running total.
   */
  async openBank() {
    const uid = this.uid;
    const h0 = await this.db.get(this.H());
    if (!h0 || typeof h0.members?.[uid]?.earned === 'number') return false;
    const mine = await this.db.query(this.H('ledger'), [['uid', '==', uid]]);
    const earned = mine.reduce((sum, e) => sum + e.points, 0);
    let opened = false;
    await this.db.transaction(async (tx) => {
      const h = await tx.get(this.H());
      const me = h.members[uid];
      if (typeof me.earned === 'number') return;
      opened = true;
      tx.update(this.H(), { [`members.${uid}.earned`]: earned, [`members.${uid}.spent`]: me.spent ?? 0 });
    });
    return opened;
  }

  /** Buy a prize from the shop with points you've earned. Your weekly score stays the same. */
  async buyPrize(prizeId) {
    const uid = this.uid, now = this.now();
    let bought;
    await this.db.transaction(async (tx) => {
      const h = await tx.get(this.H());
      const prize = (h.settings?.prizes ?? []).find(p => p.id === prizeId);
      if (!prize) throw new GameError('gone', 'That prize isn\u2019t in the shop any more.');
      const price = prizePrice(prize);
      const me = h.members[uid];
      const left = balanceOf(me);
      if (left < price) throw new GameError('short', `You need ${price - left} more points for that.`);
      const id = this.db.newId();
      tx.update(this.H(), { [`members.${uid}.spent`]: (me.spent ?? 0) + price });
      tx.set(this.H(`buys/${id}`), { uid, prizeId, text: prize.text, price, status: 'owed', at: now, hadAt: null });
      bought = { id, text: prize.text, price, left: left - price };
    }).catch((e) => {
      if (e?.code === 'permission-denied') throw new GameError('shop-closed', SHOP_CLOSED);
      throw e;
    });
    return bought;
  }

  /** The buyer ticks a prize off once they've had it. */
  async hadPrize(buyId) {
    await this.db.transaction(async (tx) => {
      const b = await tx.get(this.H(`buys/${buyId}`));
      if (!b || b.uid !== this.uid) throw new GameError('not-yours', 'That prize isn\u2019t yours.');
      if (b.status !== 'owed') return;
      tx.update(this.H(`buys/${buyId}`), { status: 'had', hadAt: this.now() });
    });
    return true;
  }

  /** Changed your mind? Hand a prize back before you've had it and get the points back. */
  async refundPrize(buyId) {
    await this.db.transaction(async (tx) => {
      const b = await tx.get(this.H(`buys/${buyId}`));
      const h = await tx.get(this.H());
      if (!b || b.uid !== this.uid) throw new GameError('not-yours', 'That prize isn\u2019t yours.');
      if (b.status !== 'owed') throw new GameError('had', 'You\u2019ve already had that one.');
      tx.update(this.H(`buys/${buyId}`), { status: 'refunded', hadAt: this.now() });
      tx.update(this.H(), { [`members.${b.uid}.spent`]: Math.max(0, (h.members[b.uid].spent ?? 0) - b.price) });
    });
    return true;
  }

  /** Legacy: winners from before the shop tick off prizes that came with their pass. */
  async collectPrize(pid, index) {
    await this.db.transaction(async (tx) => {
      const p = await tx.get(this.H(`passes/${pid}`));
      if (!p || p.uid !== this.uid) throw new GameError('not-yours', 'That prize isn\u2019t yours.');
      if (!p.prizes?.[index] || p.collected?.includes(index)) return;
      tx.update(this.H(`passes/${pid}`), { collected: [...(p.collected ?? []), index] });
    });
    return true;
  }

  /* ---------------- favours ---------------- */

  async askFavour({ title, offer }) {
    const t = cleanText(title, CONFIG.favours.titleMaxLength);
    const o = cleanText(offer, CONFIG.favours.offerMaxLength);
    if (!t) throw new GameError('empty', 'What\u2019s the favour?');
    if (!o) throw new GameError('no-offer', 'Offer something in return.');
    const now = this.now();
    return this.db.add(this.H('favours'), { from: this.uid, title: t, offer: o, status: 'open', takenBy: null, createdAt: now, updatedAt: now });
  }

  async favour(fid, action) {
    await this.db.transaction(async (tx) => {
      const f = await tx.get(this.H(`favours/${fid}`));
      if (!f) throw new GameError('gone', 'That favour has gone.');
      const patch = favourAction(f, action, this.uid);
      if (!patch) throw new GameError('not-allowed', 'You can\u2019t do that with this favour.');
      tx.update(this.H(`favours/${fid}`), { ...patch, updatedAt: this.now() });
    });
  }

  /* ---------------- ceasefire ---------------- */

  async callCeasefire(days) {
    const uid = this.uid, now = this.now();
    if (!Number.isInteger(days) || days < 1 || days > CONFIG.ceasefire.maxDays) throw new GameError('bad-days');
    const mine = await this.db.query(this.H('missions'), [['claimedBy', '==', uid], ['active', '==', true]]);
    await this.db.transaction(async (tx) => {
      const h = await tx.get(this.H());
      const me = h.members[uid];
      const can = canCallCeasefire(me, now);
      if (!can.ok) throw new GameError(can.reason, can.reason === 'limit' ? 'You\u2019ve used your ceasefires for now.' : 'You\u2019re already on ceasefire.');
      tx.update(this.H(), {
        [`members.${uid}.ceasefireUntil`]: now + days * DAY,
        [`members.${uid}.ceasefires`]: [...(me.ceasefires ?? []).filter(t => now - t < 28 * DAY), now],
      });
      // Your assigned chores go back to the squad. No penalty.
      for (const m of mine) if (m.status === 'claimed') tx.update(this.H(`missions/${m.id}`), { status: 'open', claimedBy: null, assigned: false, raided: false });
    });
    return true;
  }

  async endCeasefire() {
    await this.db.update(this.H(), { [`members.${this.uid}.ceasefireUntil`]: 0 });
  }

  /* ---------------- verification ---------------- */

  /**
   * Proof photos are one setting for the whole squad. Whoever changes it is
   * recorded so everyone can see. Turning it off waves through anything still
   * waiting for a thumbs-up (challenges already under way still get their vote).
   */
  async setVerification(on) {
    const now = this.now();
    await this.db.update(this.H(), { 'settings.verification': Boolean(on), 'settings.verificationBy': this.uid, 'settings.verificationAt': now });
    if (on) return true;
    const pending = await this.db.query(this.H('missions'), [['status', '==', 'pending']]);
    for (const { id } of pending) {
      await this.db.transaction(async (tx) => {
        const m = await tx.get(this.H(`missions/${id}`));
        if (!m || m.status !== 'pending') return;
        tx.update(this.H(`missions/${id}`), { status: 'done', active: false, 'proof.photo': false });
        tx.delete(this.H(`proofs/${id}`));
      });
    }
    return true;
  }

  async approve(mid) {
    const uid = this.uid;
    let finished = false;
    await this.db.transaction(async (tx) => {
      const m = await tx.get(this.H(`missions/${mid}`));
      if (!m || m.status !== 'pending') throw new GameError('not-pending', 'Nothing to approve.');
      if (m.completedBy === uid) throw new GameError('own', 'You can\u2019t approve your own.');
      if (m.proof.approvals.includes(uid)) return;
      const approvals = [...m.proof.approvals, uid];
      finished = approvals.length >= m.proof.needs;
      tx.update(this.H(`missions/${mid}`), finished
        ? { status: 'done', active: false, 'proof.approvals': approvals, 'proof.photo': false }
        : { 'proof.approvals': approvals });
      if (finished) tx.delete(this.H(`proofs/${mid}`));
    });
    return finished;
  }

  async challenge(mid) {
    const uid = this.uid, wk = weekKey(this.now());
    await this.db.transaction(async (tx) => {
      const m = await tx.get(this.H(`missions/${mid}`));
      const h = await tx.get(this.H());
      if (!m || m.status !== 'pending') throw new GameError('not-pending', 'Only missions waiting for a thumbs-up can be challenged.');
      if (m.completedBy === uid) throw new GameError('own', 'You can\u2019t challenge your own.');
      const used = (h.members[uid].challenges ?? []).filter(k => k === wk).length;
      if (used >= CONFIG.verification.challengesPerWeek) throw new GameError('limit', 'You\u2019ve used your challenge this week.');
      tx.update(this.H(), { [`members.${uid}.challenges`]: [...(h.members[uid].challenges ?? []).filter(k => k === wk), wk] });
      tx.update(this.H(`missions/${mid}`), { status: 'disputed', challenge: { by: uid, votes: { [uid]: 'redo' } } });
    });
    return this.resolveIfDecided(mid);
  }

  async vote(mid, choice) {
    if (!['fair', 'redo'].includes(choice)) throw new GameError('bad-vote');
    const uid = this.uid;
    await this.db.transaction(async (tx) => {
      const m = await tx.get(this.H(`missions/${mid}`));
      if (!m || m.status !== 'disputed') throw new GameError('not-disputed', 'That vote is over.');
      if (m.completedBy === uid) throw new GameError('own', 'You can\u2019t vote on your own.');
      tx.update(this.H(`missions/${mid}`), { [`challenge.votes.${uid}`]: choice });
    });
    return this.resolveIfDecided(mid);
  }

  async resolveIfDecided(mid) {
    const now = this.now();
    let outcome = 'open';
    await this.db.transaction(async (tx) => {
      const m = await tx.get(this.H(`missions/${mid}`));
      const h = await tx.get(this.H());
      if (!m || m.status !== 'disputed') return;
      const eligible = h.memberIds.filter(u => u !== m.completedBy);
      outcome = challengeResult(m.challenge.votes, eligible);
      if (outcome === 'open') return;
      tx.delete(this.H(`proofs/${mid}`));
      if (outcome === 'fair') {
        tx.update(this.H(`missions/${mid}`), { status: 'done', active: false, 'challenge.result': 'fair', 'proof.photo': false });
      } else {
        tx.set(this.H(`ledger/${this.db.newId()}`), {
          uid: m.completedBy, points: -m.earned, parts: [{ type: 'redo', points: -m.earned }], type: 'redo',
          missionId: mid, title: m.title, weekKey: m.doneWeek, at: now, by: this.uid,
        });
        bank(tx, this.H(), h, m.completedBy, -m.earned);
        tx.update(this.H(`missions/${mid}`), {
          status: 'open', active: true, claimedBy: null, completedBy: null, completedAt: null, doneWeek: null,
          earned: null, assigned: false, raided: false, openedAt: now, proof: null, 'challenge.result': 'redo',
        });
      }
    });
    return outcome;
  }

  async photo(mid) {
    return (await this.db.get(this.H(`proofs/${mid}`)))?.data ?? null;
  }

  /* ---------------- player ---------------- */

  async rename(name) {
    const n = cleanText(name, CONFIG.household.nameMaxLength);
    if (!n) throw new GameError('name-required', 'Names can\u2019t be blank.');
    await this.db.update(this.H(), { [`members.${this.uid}.name`]: n });
  }

  async markTourDone() {
    await this.db.update(this.H(), { [`tourDone.${this.uid}`]: true });
  }
}
