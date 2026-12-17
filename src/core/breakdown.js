import { CONFIG } from '../config.js';

// Template breakdowns for common chores. Each step becomes one mission.
// effort: S / M / L. dread: 1 (fine) to 3 (ugh).
const T = (keywords, steps) => ({ keywords, steps: steps.map(([title, effort, dread]) => ({ title, effort, dread })) });

export const TEMPLATES = [
  T(['kitchen'], [
    ['Clear the bench', 'S', 1], ['Load the dishwasher', 'M', 2],
    ['Wipe the bench and stovetop', 'S', 1], ['Sweep the floor', 'M', 1],
  ]),
  T(['dishes', 'washing up', 'dishwasher'], [
    ['Stack everything by the sink', 'S', 1], ['Wash or load the dishes', 'M', 2],
    ['Dry and put away', 'S', 1],
  ]),
  T(['bathroom', 'toilet', 'shower'], [
    ['Clear the bench', 'S', 1], ['Clean the toilet', 'M', 3],
    ['Wipe the sink and mirror', 'S', 1], ['Scrub the shower', 'L', 3], ['Swap the towels', 'S', 1],
  ]),
  T(['laundry', 'washing', 'clothes'], [
    ['Gather the washing', 'S', 1], ['Start a load', 'S', 1],
    ['Hang it out or dry it', 'M', 2], ['Fold and put away', 'M', 2],
  ]),
  T(['bedroom', 'my room'], [
    ['Clothes into the basket', 'S', 1], ['Make the bed', 'S', 1],
    ['Clear the floor', 'M', 2], ['Clear the bedside table', 'S', 1],
  ]),
  T(['lounge', 'living room'], [
    ['Put away 10 things', 'S', 1], ['Fluff the cushions and fold blankets', 'S', 1],
    ['Wipe the surfaces', 'S', 1], ['Vacuum the floor', 'M', 2],
  ]),
  T(['vacuum', 'hoover'], [
    ['Clear the floor', 'S', 1], ['Vacuum the main rooms', 'M', 2], ['Empty the vacuum', 'S', 2],
  ]),
  T(['bins', 'rubbish', 'trash', 'recycling'], [
    ['Empty the inside bins', 'S', 2], ['Take the bins to the kerb', 'S', 2], ['Put in new bin liners', 'S', 1],
  ]),
  T(['doom pile', 'clutter', 'declutter', 'tidy'], [
    ['Grab a basket', 'S', 1], ['Bin the obvious rubbish', 'S', 1],
    ['Put away anything that has a home', 'M', 2], ['Make a decision on 5 things', 'M', 3],
  ]),
  T(['fridge'], [
    ['Bin anything expired', 'S', 3], ['Wipe the shelves', 'M', 2], ['Put everything back', 'S', 1],
  ]),
  T(['groceries', 'shopping', 'supermarket'], [
    ['Check the fridge and pantry', 'S', 1], ['Write the list', 'S', 1],
    ['Do the shop', 'L', 2], ['Unpack and put away', 'M', 1],
  ]),
  T(['litter', 'cat tray'], [
    ['Scoop the litter box', 'S', 3], ['Top up the litter', 'S', 2],
  ]),
  T(['dog', 'walk'], [
    ['Find the lead and bags', 'S', 1], ['Walk the dog', 'M', 1],
  ]),
  T(['garden', 'lawn', 'mow', 'weeds'], [
    ['Pick up anything on the lawn', 'S', 1], ['Mow the lawn', 'L', 2],
    ['Pull weeds for 10 minutes', 'M', 2], ['Put the tools away', 'S', 1],
  ]),
  T(['car'], [
    ['Clear rubbish out of the car', 'S', 2], ['Vacuum the seats', 'M', 2], ['Wipe the dashboard', 'S', 1],
  ]),
  T(['desk', 'office'], [
    ['Clear the cups and plates', 'S', 1], ['Sort the paper pile', 'M', 3], ['Wipe the desk', 'S', 1],
  ]),
  T(['bed sheets', 'sheets', 'change the bed'], [
    ['Strip the bed', 'S', 1], ['Wash the sheets', 'S', 1], ['Put clean sheets on', 'M', 3],
  ]),
];

const DREAD_WORDS = { 3: ['toilet', 'litter', 'oven', 'grout', 'gutter', 'mould', 'mold', 'drain', 'tax', 'paperwork'],
  2: ['bins', 'scrub', 'mop', 'iron', 'fold', 'dishes', 'clean'] };

export function guessDread(text) {
  const t = text.toLowerCase();
  if (DREAD_WORDS[3].some(w => t.includes(w))) return 3;
  if (DREAD_WORDS[2].some(w => t.includes(w))) return 2;
  return 1;
}

function tidyTitle(text) {
  const t = text.trim().replace(/\s+/g, ' ').slice(0, CONFIG.missions.titleMaxLength);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * Break a captured chore into missions. Known chores use a template;
 * anything else becomes a single mission the player can split later.
 */
export function breakDown(text) {
  const title = tidyTitle(text);
  if (!title) return null;
  const lower = title.toLowerCase();
  const match = TEMPLATES.find(t => t.keywords.some(k => lower.includes(k)));
  if (match) return { title, steps: match.steps.slice(0, CONFIG.missions.maxStepsPerChore).map(s => ({ ...s })), template: true };
  return { title, steps: [{ title, effort: 'S', dread: guessDread(title) }], template: false };
}
