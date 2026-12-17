// Push notifications that arrive even when the app is closed. Only with
// Firebase (the server reads the squad to decide who to tell). On iPhone,
// web push works once the app has been added to the Home Screen.

export class PushError extends Error {}

const b64uToBytes = (s) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
};
const sameKey = (sub, key) => {
  const k = sub.options?.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k), b = b64uToBytes(key);
  return a.length === b.length && a.every((x, i) => x === b[i]);
};

export function createPush() {
  let game = null;
  const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  async function subscribe() {
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    const res = await fetch('/api/push/key');
    if (!res.ok) throw new PushError('Notifications aren\u2019t switched on at HQ yet.');
    const { key } = await res.json();
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) });
    await game.savePushSubscription(sub.toJSON());
  }

  return {
    attach(g) { game = g; },
    /** Push works here (Firebase mode, a browser that supports it). */
    get available() { return game?.db.kind === 'firebase' && supported(); },
    /** iPhone in a normal Safari tab: needs Add to Home Screen first. */
    get needsHomeScreen() { return game?.db.kind === 'firebase' && isIOS && !standalone() && !supported(); },
    get enabled() { return supported() && localStorage.getItem('cw.push') === 'on' && Notification.permission === 'granted'; },

    /** Call straight from a tap: the permission prompt needs it. */
    async enable() {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { localStorage.setItem('cw.push', 'off'); throw new PushError('Notifications are blocked. Allow them in your browser or phone settings.'); }
      await subscribe();
      localStorage.setItem('cw.push', 'on');
      return true;
    },
    async disable() {
      localStorage.setItem('cw.push', 'off');
      const reg = await navigator.serviceWorker?.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await game.removePushSubscription(sub.endpoint).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
      return true;
    },
    /** On start-up: keep this device's subscription fresh, or notice it was revoked. */
    async refresh() {
      if (localStorage.getItem('cw.push') !== 'on' || !supported() || !game?.hid) return;
      if (Notification.permission !== 'granted') { localStorage.setItem('cw.push', 'off'); return; }
      await subscribe().catch(e => console.warn('push refresh', e));
    },
    /** Tell the server something happened, so it can let the squad know. Fire and forget. */
    async event(type, id) {
      if (game?.db.kind !== 'firebase' || !game.hid || !id) return;
      try {
        const token = await game.db.idToken();
        await fetch('/api/notify', {
          method: 'POST', keepalive: true,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ hid: game.hid, type, id }),
        });
      } catch { /* notifications are a nice-to-have; never block the game */ }
    },
  };
}
