// Tiny DOM helpers. Text is always set as text, never parsed as HTML.

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style') node.style.cssText = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') node.value = v;
    else if (k === 'checked') node.checked = Boolean(v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === true) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

const NS = 'http://www.w3.org/2000/svg';

/** Icons drawn for Chore Warfare: chunky strokes to match the toy-army look. */
const PATHS = {
  hq: ['M3 21V10l3-2v-3h3v1l3-2 3 2V5h3v3l3 2v11z', 'M10 21v-5h4v5'],
  repeat: ['M4 12a8 8 0 0 1 14-5.3', 'M18 3v4h-4', 'M20 12a8 8 0 0 1-14 5.3', 'M6 21v-4h4'],
  favour: ['M3 12l4-4 4 3 3-2 7 5', 'M7 8l-4 4 6 6 2-1', 'M11 18l2 1 2-1 2-2-3-3', 'M14 9l3-1 4 4'],
  squad: ['M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M2 20c0-3 3-5 6-5s6 2 6 5', 'M14 15.5c.6-.3 1.3-.5 2-.5 3 0 6 2 6 5'],
  mic: ['M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v3'],
  send: ['M4 12h14', 'M13 6l6 6-6 6'],
  pass: ['M4 8h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z', 'M10 9v6', 'M14 9v6'],
  crown: ['M3 18l2-10 5 5 2-7 2 7 5-5 2 10z', 'M3 21h18'],
  flag: ['M5 21V4', 'M5 4h12l-2 4 2 4H5'],
  camera: ['M4 8h4l2-3h4l2 3h4v11H4z', 'M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
  thumb: ['M7 11v9H4v-9z', 'M7 11l4-7c2 0 3 1 2.5 3L13 10h6a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.8 20H7'],
  copy: ['M8 8h12v12H8z', 'M4 16V4h12'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  sound: ['M4 10v4h4l5 4V6L8 10z', 'M16 9a4 4 0 0 1 0 6', 'M19 6a8 8 0 0 1 0 12'],
  mute: ['M4 10v4h4l5 4V6L8 10z', 'M17 10l4 4', 'M21 10l-4 4'],
  bag: ['M4 9h16l-2 11H6z', 'M9 9V6a3 3 0 0 1 6 0v3'],
  plus: ['M12 5v14', 'M5 12h14'],
};

export function icon(name, size = 24, label = null) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2.4');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  if (label) { s.setAttribute('role', 'img'); s.setAttribute('aria-label', label); } else s.setAttribute('aria-hidden', 'true');
  for (const d of PATHS[name] ?? []) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    s.append(p);
  }
  return s;
}

export const COLOUR_VAR = {
  sky: 'var(--c-sky)', tomato: 'var(--c-tomato)', grass: 'var(--c-grass)', sun: 'var(--c-sun)',
  teal: 'var(--c-teal)', pink: 'var(--c-pink)', orange: 'var(--c-orange)', lilac: 'var(--c-lilac)',
};
export const DREAD_COLOUR = { 1: 'var(--c-sky)', 2: 'var(--c-sun)', 3: 'var(--c-tomato)' };
export const EFFORT_NAME = { S: 'Small', M: 'Medium', L: 'Large' };

export function plural(n, word, many = `${word}s`) { return `${n} ${n === 1 ? word : many}`; }

export function timeAgo(ts, now) {
  const m = Math.round((now - ts) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

export function whenDue(ts, now) {
  const d = new Date(ts);
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - today.getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
