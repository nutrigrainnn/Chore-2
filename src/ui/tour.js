// The intro tour: a few spotlighted stops around the app. Skippable, and
// replayable from the Squad tab.
import { el } from './dom.js';

export const TOUR = [
  { tab: 'hq', target: '[data-tour="mine"]', title: 'Welcome to HQ',
    body: 'This is home base. Your missions live here. Add a chore in the bar at the bottom, then tap Done to bank your first points.' },
  { tab: 'hq', target: '[data-tour="scoreboard"]', title: 'The scoreboard',
    body: 'Every mission earns points. Dreaded jobs are worth more. Most points by Sunday night wins the week.' },
  { tab: 'hq', target: '[data-tour="capture"]', title: 'Add a chore',
    body: 'Type or say anything, like \u201cclean the kitchen\u201d. It becomes a mission anyone can grab. Tap it to change the effort and dread.' },
  { tab: 'hq', target: '[data-tour="prize"]', title: 'The prize shop',
    body: 'Points you earn stay in the bank. Spend them on the squad\u2019s prizes, like \u201cpicks the takeaway\u201d. Win the week and you also get a pass: hand one chore back next week.' },
  { tab: 'chores', target: '[data-tour="repeat-form"]', title: 'Repeating chores',
    body: 'Bins, dishes, laundry: set them up once. They come back on schedule and can take turns around the squad.' },
  { tab: 'favours', target: '[data-tour="favour-form"]', title: 'Favours',
    body: 'Need a hand? Ask the squad and name your own reward. A coffee, a movie pick, your dishes: you decide.' },
  { tab: 'squad', target: '[data-tour="invite"]', title: 'Recruit your squad',
    body: 'Share your code to bring people in. Sick or swamped? Call a ceasefire down here. No penalty, ever.' },
];

/** Overlay for the current step. Positions itself after the page has laid out. */
export function tourOverlay(ctx, step) {
  const s = TOUR[step];
  const last = step === TOUR.length - 1;
  const ring = el('div', { class: 'tour-ring', 'aria-hidden': 'true' });
  const card = el('div', {
    class: 'tour-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title', tabindex: '-1',
    onKeydown: (e) => { if (e.key === 'Escape') ctx.act.endTour(); },
  },
    el('span', { class: 'tour-steps' }, `${step + 1} of ${TOUR.length}`),
    el('h2', { class: 'display', id: 'tour-title' }, s.title),
    el('p', {}, s.body),
    el('div', { class: 'btn-row' },
      el('button', { class: 'btn btn--ghost', type: 'button', onClick: () => ctx.act.endTour() }, last ? 'Close' : 'Skip tour'),
      step > 0 && el('button', { class: 'btn', type: 'button', onClick: () => ctx.act.tourStep(step - 1) }, 'Back'),
      el('button', { class: 'btn btn--go', type: 'button', 'data-tour-next': '', onClick: () => (last ? ctx.act.endTour() : ctx.act.tourStep(step + 1)) }, last ? 'Let\u2019s go' : 'Next')));

  const place = () => {
    const target = s.target && document.querySelector(s.target);
    const vh = window.innerHeight;
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'instant' });
      const r = target.getBoundingClientRect();
      const pad = 6;
      Object.assign(ring.style, {
        display: 'block', left: `${r.left - pad}px`, top: `${r.top - pad}px`,
        width: `${r.width + pad * 2}px`, height: `${Math.min(r.height, vh * 0.6) + pad * 2}px`,
      });
      const below = r.top + r.height / 2 < vh / 2;
      card.style.top = below ? `${Math.min(vh - 260, r.top + Math.min(r.height, vh * 0.6) + 18)}px` : '';
      card.style.bottom = below ? '' : `${Math.max(16, vh - r.top + 18)}px`;
    } else {
      Object.assign(ring.style, { display: 'block', left: '50%', top: '50%', width: '0px', height: '0px' });
      card.style.top = '30%';
      card.style.bottom = '';
    }
  };
  requestAnimationFrame(() => { place(); card.focus({ preventScroll: true }); });
  return [ring, card];
}
