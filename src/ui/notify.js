// Few, playful notifications: rival moves and favours, never guilt trips.
// Capped per day. Without a push server these only fire while the app is
// open in a tab (hidden tabs included).
import { CONFIG } from '../config.js';
import { toast } from './feedback.js';

export function createNotifier({ pushOn = () => false } = {}) {
  const key = () => `cw.notified.${new Date().toDateString()}`;
  const api = {
    get enabled() {
      return localStorage.getItem('cw.notify') === 'on' && 'Notification' in window && Notification.permission === 'granted';
    },
    async setEnabled(on) {
      if (!on) { localStorage.setItem('cw.notify', 'off'); return false; }
      if (!('Notification' in window)) { toast('This browser can\u2019t do notifications.'); return false; }
      const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      localStorage.setItem('cw.notify', p === 'granted' ? 'on' : 'off');
      if (p !== 'granted') toast('Notifications are blocked in your browser settings.');
      return p === 'granted';
    },
    send(text) {
      if (!document.hidden) return;
      if (pushOn()) return;   // the server's push covers this, even when the app is closed
      if (!api.enabled) return;
      const sent = Number(localStorage.getItem(key()) ?? 0);
      if (sent >= CONFIG.notifications.maxPerDay) return;
      localStorage.setItem(key(), String(sent + 1));
      try { new Notification('Chore Warfare', { body: text, tag: 'cw', icon: '/assets/icon.svg' }); } catch { /* some browsers need a service worker */ }
    },
    /** Compare two snapshots and announce what changed. */
    check(prev, next) {
      if (!prev?.ready || !next?.ready || !prev.household || !next.household) return;
      const name = (uid) => next.members.find(m => m.uid === uid)?.name ?? 'Someone';
      const top = (s) => { const t = s.ranking.filter(r => r.rank === 1 && r.points > 0); return t.length === 1 ? t[0].uid : null; };
      const was = top(prev), now = top(next);
      if (now && now !== was && now !== next.uid && next.members.length > 1) api.send(`${name(now)} just took the lead.`);

      const before = new Map(prev.favours.map(f => [f.id, f]));
      for (const f of next.favours) {
        const p = before.get(f.id);
        if (f.from !== next.uid || !p) continue;
        if (p.status === 'open' && f.status === 'taken') { const t = `${name(f.takenBy)} is doing your favour: ${f.title}`; toast(t); api.send(t); }
        if (p.status === 'taken' && f.status === 'done') { const t = `${name(f.takenBy)} did your favour. Time to pay up!`; toast(t); api.send(t); }
      }
      // Squad-wide rule changes: tell everyone, so nobody's surprised.
      if (prev.verification !== next.verification && next.verificationBy && next.verificationBy !== next.uid) {
        toast(`${name(next.verificationBy)} turned proof photos ${next.verification ? 'on' : 'off'} for the squad.`);
      }
      const prizeTexts = (s) => s.prizes.map(p => p.text).join('|');
      if (prizeTexts(prev) !== prizeTexts(next)) {
        const added = next.prizes.find(p => !prev.prizes.some(q => q.id === p.id));
        if (added && added.by !== next.uid) toast(`New in the prize shop: ${added.text} (${added.price})`);
      }
      for (const b of next.buys ?? []) {
        if (b.uid !== next.uid && !(prev.buys ?? []).some(q => q.id === b.id)) toast(`${name(b.uid)} cashed in ${b.price} points: ${b.text}`);
      }
      const needs = (s) => s.missions.filter(m => m.status === 'pending' && m.completedBy !== s.uid && !m.proof.approvals.includes(s.uid)).length;
      if (needs(next) > needs(prev)) api.send('A finished mission needs your thumbs-up.');
    },
  };
  return api;
}
