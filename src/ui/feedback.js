// Instant feedback: sounds (synthesised, no audio files), haptics, toasts,
// floating points and confetti. Respects mute and reduced-motion settings.
import { el } from './dom.js';

const prefs = {
  get sound() { return localStorage.getItem('cw.sound') !== 'off'; },
  set sound(on) { localStorage.setItem('cw.sound', on ? 'on' : 'off'); },
  get haptics() { return localStorage.getItem('cw.haptics') !== 'off'; },
  set haptics(on) { localStorage.setItem('cw.haptics', on ? 'on' : 'off'); },
};
export { prefs };

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let ctx = null;
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(a, { freq, to = freq, start = 0, dur = 0.12, type = 'square', vol = 0.12 }) {
  const t = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

const SOUNDS = {
  tap:    [{ freq: 520, to: 660, dur: 0.06, type: 'triangle', vol: 0.08 }],
  claim:  [{ freq: 330, to: 440, dur: 0.08 }, { freq: 440, to: 520, start: 0.07, dur: 0.08 }],
  done:   [{ freq: 523, dur: 0.08 }, { freq: 659, start: 0.07, dur: 0.08 }, { freq: 784, start: 0.14, dur: 0.16 }],
  cleared:[{ freq: 523, dur: 0.1 }, { freq: 659, start: 0.1, dur: 0.1 }, { freq: 784, start: 0.2, dur: 0.1 }, { freq: 1046, start: 0.3, dur: 0.3, type: 'triangle', vol: 0.15 }],
  pass:   [{ freq: 880, to: 330, dur: 0.22, type: 'sawtooth', vol: 0.06 }],
  oops:   [{ freq: 220, to: 160, dur: 0.18, type: 'sawtooth', vol: 0.06 }],
  favour: [{ freq: 392, dur: 0.1, type: 'triangle' }, { freq: 523, start: 0.1, dur: 0.18, type: 'triangle' }],
};

const BUZZ = { tap: 8, claim: 15, done: 30, cleared: [30, 40, 60], pass: 20, oops: [20, 30, 20], favour: 20 };

/** Sound + haptic for an action. Called before any network round trip. */
export function feel(kind) {
  if (prefs.sound) {
    const a = audio();
    if (a) for (const t of SOUNDS[kind] ?? []) tone(a, t);
  }
  if (prefs.haptics && navigator.vibrate) navigator.vibrate(BUZZ[kind] ?? 10);
}

let toastHost;
export function toast(text, ms = 2600) {
  if (!toastHost) {
    toastHost = el('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastHost);
  }
  const t = el('div', { class: 'toast' }, text);
  toastHost.replaceChildren(t); // one at a time, newest wins
  setTimeout(() => t.remove(), ms);
}

/** "+4" rises from where you tapped. */
export function floatPoints(points, from) {
  if (reduceMotion() || !from) return;
  const r = from.getBoundingClientRect();
  const n = el('div', { class: 'float-pts', style: `left:${r.left + r.width / 2}px;top:${r.top - 8}px`, 'aria-hidden': 'true' }, `+${points}`);
  document.body.append(n);
  setTimeout(() => n.remove(), 950);
}

export function confetti() {
  if (reduceMotion()) return;
  const colours = ['var(--c-sun)', 'var(--c-sky)', 'var(--c-tomato)', 'var(--c-grass)', 'var(--c-pink)'];
  const box = el('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < 36; i++) {
    const round = i % 3 === 0;
    box.append(el('i', {
      style: `left:${Math.random() * 100}%;background:${colours[i % colours.length]};`
        + `animation-delay:${Math.random() * 250}ms;animation-duration:${900 + Math.random() * 700}ms;`
        + (round ? 'border-radius:50%;' : ''),
    }));
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 1900);
}
