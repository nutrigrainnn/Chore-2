// A captured chore is one mission. We guess effort and dread from a few
// words so the points feel fair straight away; players can tweak both.

import { CONFIG } from '../config.js';

const DREAD_WORDS = {
  3: ['toilet', 'litter', 'oven', 'grout', 'gutter', 'mould', 'mold', 'drain', 'tax', 'paperwork', 'fridge'],
  2: ['bins', 'scrub', 'mop', 'iron', 'fold', 'dishes', 'clean', 'bathroom', 'vacuum', 'hoover'],
};
const EFFORT_WORDS = {
  L: ['whole house', 'deep clean', 'spring clean', 'garage', 'garden', 'lawn', 'car', 'groceries', 'shopping', 'kitchen', 'bathroom', 'laundry', 'oven', 'gutter'],
  S: ['bins', 'feed', 'water the', 'put away', 'wipe', 'make the bed', 'take out', 'reply', 'text', 'call', 'post'],
};

const has = (t, words) => words.some(w => t.includes(w));

export function guessDread(text) {
  const t = text.toLowerCase();
  if (has(t, DREAD_WORDS[3])) return 3;
  if (has(t, DREAD_WORDS[2])) return 2;
  return 1;
}

export function guessEffort(text) {
  const t = text.toLowerCase();
  if (has(t, EFFORT_WORDS.S)) return 'S';
  if (has(t, EFFORT_WORDS.L)) return 'L';
  return 'M';
}

export function tidyTitle(text) {
  const t = String(text ?? '').trim().replace(/\s+/g, ' ').slice(0, CONFIG.missions.titleMaxLength);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Turn typed or spoken text into a chore: one mission, with guessed effort and dread. */
export function planChore(text) {
  const title = tidyTitle(text);
  if (!title) return null;
  return { title, steps: [{ title, effort: guessEffort(title), dread: guessDread(title) }] };
}
