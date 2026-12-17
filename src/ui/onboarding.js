// First run: a name and one tap. Start a squad or join with a code.
import { CONFIG } from '../config.js';
import { el, icon } from './dom.js';

export function onboardingScreen(ctx) {
  const o = ctx.ui.onboarding;
  const joining = o.mode === 'join';
  return el('main', { id: 'main', class: 'app app--bare', tabindex: '-1' },
    el('div', { class: 'hero' },
      el('div', { class: 'hero-art', 'aria-hidden': 'true' },
        el('span', { class: 'token', style: 'background:var(--c-sky)' }, '2'),
        el('span', { class: 'token', style: 'background:var(--c-sun)' }, '4'),
        el('span', { class: 'token', style: 'background:var(--c-tomato)' }, '9')),
      el('h1', { class: 'display' }, 'Chore Warfare'),
      el('p', { style: 'margin:0;font-size:var(--fs-lg)' }, 'Chore battles for your household. Small missions, real points, and the week\u2019s winner gets out of a chore.')),
    el('form', { class: 'card', onSubmit: (e) => { e.preventDefault(); ctx.act.onboard(); } },
      el('div', { class: 'field' },
        el('label', { for: 'ob-name' }, 'What should the squad call you?'),
        el('input', { id: 'ob-name', class: 'input', value: o.name, maxlength: String(CONFIG.household.nameMaxLength), autocomplete: 'nickname', placeholder: 'Your name', required: true, onInput: (e) => { o.name = e.target.value; } })),
      joining && el('div', { class: 'field' },
        el('label', { for: 'ob-code' }, 'Invite code'),
        el('input', { id: 'ob-code', class: 'input input--code', value: o.code, maxlength: String(CONFIG.household.inviteCodeLength), autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', inputmode: 'text', required: true, onInput: (e) => { o.code = e.target.value.toUpperCase(); } })),
      o.error && el('p', { class: 'form-error', role: 'alert' }, o.error),
      el('button', { class: 'btn btn--go btn--wide', type: 'submit', disabled: o.busy }, icon(joining ? 'squad' : 'hq', 22), o.busy ? 'One sec\u2026' : joining ? 'Join the squad' : 'Start a squad'),
      // One main action at a time; this just swaps between starting and joining.
      el('button', { class: 'linkish', style: 'align-self:center', type: 'button', onClick: () => { o.mode = joining ? 'start' : 'join'; o.error = null; ctx.rerender(); } },
        joining ? 'No code? Start a new squad instead' : 'Got an invite code? Join a squad')),
    googleBit(ctx),
    el('p', { class: 'section-note' }, 'Free. No email needed. Playing alone? Start a squad and battle last week\u2019s you.'),
    ctx.demoNote);
}

// Returning players get back in with Google. New players never need it.
function googleBit(ctx) {
  const a = ctx.account;
  if (!a) return null;
  if (a.google) {
    return el('p', { class: 'section-note' }, 'Signed in with Google', a.email ? ` as ${a.email}` : '', '. ',
      el('button', { class: 'linkish', type: 'button', onClick: () => ctx.act.signOut() }, ctx.ui.confirmSignOut ? 'Tap again to sign out' : 'Not you?'));
  }
  return el('div', { class: 'card', style: 'align-items:center' },
    el('p', {}, 'Played before on another phone?'),
    el('button', { class: 'btn btn--wide', type: 'button', onClick: () => ctx.act.googleSignIn() }, 'Sign in with Google'));
}
