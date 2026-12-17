# Changelog

## 2026-12-17: Missions first on HQ

- The mission lists now come straight after the scoreboard. The prize shop sits below them, above Dispatches.

## 2026-12-17: Leave a squad

- **Squad → Leave the squad.** Tap Leave squad, then confirm. You go back to the welcome screen to start or join another squad, and you can rejoin the old one with its code.
- What happens when you leave:
  - Missions you'd claimed go back on the open board.
  - Favours you'd taken go back to the squad, and your open asks are cancelled.
  - Your own missions still waiting for a thumbs-up count as done.
  - Anyone else's waiting mission needs one fewer thumbs-up if your vote is no longer possible.
  - You drop off the scoreboard, but your past points stay in the squad's history.
- Security rules: a player can remove only themselves from a squad.
- Tests: 56 unit and game tests, 21 emulator tests.

**For you to do:** re-publish `firestore.rules` in the Firebase console. Until then, leaving fails with "HQ said no to that".

## 2026-12-17: App keeps working if the rules are out of date

- If the published Firebase rules don't include the prize shop yet, the rest of the app now loads normally. Before, one refused request made the app show "HQ said no to that". The shop shows "The prize shop opens once the latest Firebase rules are published" until they are.

## 2026-12-17: Prize shop

- **Prizes cost points now.** Each prize has a price: small (20), medium (50) or big (100). Pick one when you add a prize in Squad → Prize shop, or change it later.
- **Anyone can buy** with points they've earned. The HQ panel shows your points to spend, each prize's price, and a Buy button (or how many more points you need).
- **Points carry over.** Your bank is everything you've ever earned minus what you've spent, so you can save up across weeks. Spending never lowers the weekly score, so the scoreboard and the winner's pass work exactly as before. A redo after a challenge takes those points back out of the bank too.
- **Bought prizes** show on HQ for the whole squad until the buyer taps "Had it". Changed your mind? "Hand back" refunds the points. The squad gets a heads-up when someone cashes in.
- The week's winner still gets the pass. New passes no longer come with the prize list; old ones keep their "Had it" buttons.
- Existing squads work out each player's bank from their points history the first time the app opens. Prizes added before prices existed cost the medium price.
- Tests: 54 unit and game tests, 20 emulator tests (including the new `buys` rules).

**For you to do:** re-publish `firestore.rules` in the Firebase console (Firestore → Rules). Until then, buying a prize fails with a permissions error. Prices live in `src/config.js` under `prizes.tiers` if 20/50/100 feels off after a week.

## 2026-12-17: Prizes on HQ, no example chore

- **HQ shows this week's prize** right under the scoreboard: the pass plus any custom prizes, as stickers. "Add your own prize" jumps to the prizes card in Squad.
- **No example chore.** New squads start with an empty board and a hint to add a chore in the bar at the bottom. The old "Put one thing back where it lives" mission is cleared from existing squads automatically (unless it was already done, since it counts in the scores).
- The intro tour no longer says chores get broken into steps, and its prize stop now points at the new prize panel.

## 2026-12-17: Google sign-in, notifications when closed, one mission per chore

- **No more breaking chores into steps.** Each chore is one mission. Effort and dread are guessed from the words (tap the mission to change them).
- **Google sign-in (optional).** Still no sign-up to start playing. In Squad → Your account, "Save with Google" keeps your player, squad and points. On a new phone, "Sign in with Google" on the welcome screen gets you back. If that Google account already has a player, you can switch to it. Your email stays on your phone; the squad never sees it.
- **Notifications when the app is closed.** Turn on in Squad → Just for you. You hear when someone takes the lead, asks you a favour, takes or finishes your favour, needs your thumbs-up, or when you won the week. Still capped at 2 a day. On iPhone they need the app added to the Home Screen first (iOS 16.4+).
- How it works: our Railway server sends standard Web Push (no paid Firebase plan). It reads Firestore as the player who made the move, so it can only see what they can. Push keys are Railway variables.
- Tests: 51 unit tests (including the Web Push encryption against the standard's own example) and 19 emulator tests (Google accounts, push subscriptions, the notify pipeline, rules).

**For you to do (Firebase and Google Cloud consoles):** re-publish `firestore.rules` (needed for notifications) and the Google sign-in steps, both in `docs/plan.md`. Until then, "Save with Google" shows "Google sign-in isn't switched on yet."

## 2026-12-17: Firebase connected

- The live site now uses the Firebase project `chore-eb886` (Firestore + anonymous sign-in, rules from `firestore.rules`). Squads sync across phones. `?demo` still gives the single-device demo.

## 2026-12-17: Custom prizes, clearer squad settings, simpler start

- **Custom prizes for the week's winner** (Squad → Winner's prizes): add up to 5, on top of the pass. Anyone can add or remove one, and the squad gets a heads-up when someone adds one. HQ shows what's up for grabs. The list is locked in when the week is won, and the winner ticks each prize off ("Had it").
- **Proof photos are clearly squad-wide.** They now sit under "Squad rules", separate from your own settings ("Just for you"). The setting shows who last changed it, and everyone gets a heads-up when it changes. Switching it off waves through missions still waiting for a thumbs-up; a challenge already under way still gets its vote.
- **Welcome screen:** one main button ("Start a squad") plus a "Got an invite code?" link, instead of a toggle and a second button.
- Idea chips are now full-size touch targets.
- Tests: 48 unit and game tests, and the emulator test now covers prizes and switching proof photos off.

**For you to decide:** should changing proof photos need agreement from the squad (for example, a vote) rather than any one player?

## 2026-12-17: The full game, on Firebase

**Changed the reward system.** Seasons, treaties, debts, wallets, the shop, power-ups and loot crates are gone. Pricing and the paywall are parked (everything is free; the 8-player cap stays).

- **Weekly scoreboard** that resets every Monday. **The winner's pass:** last week's top scorer can hand one of their chores back to the open board this week. Draws share it. Solo players win by beating last week's score.
- **Repeating chores** (every N days or weeks), optionally taking turns through the squad and skipping anyone on ceasefire. Missed rounds don't pile up.
- **Favours:** ask the squad for something and name your own reward. Open → taken → done → settled.
- **Raids** (missions open 24h+ earn a bonus), **catch-up** (×1.5 for whoever is well behind), **ceasefire** (1–3 days, twice per four weeks).
- **Optional verification** with proof photos: 2 thumbs-up, one challenge per player per week, household vote, tie to the doer. Photos are deleted once approved.
- **Households** with invite codes and links (`?join=CODE`), up to 8 players.
- **Instant feedback:** points float up, sounds (synthesised, mutable), vibration, confetti when a chore is cleared, drill sergeant lines.
- **Voice capture** where the browser supports it, and template breakdowns for 17 common chores.
- **Intro tour** (7 steps, replayable from Squad), **notifications** while the app is open (max 2 a day: lead changes, favours, thumbs-ups).
- **Firebase backend** (Firestore + anonymous Auth) with security rules. Without a config the app runs in single-device demo mode.
- **Accessibility:** axe-core checks clean on every screen in light and dark mode; 44px+ touch targets; reduced motion respected.
- **Tests:** 45 unit and game tests (`npm test`) and 15 emulator tests of the security rules and a two-player game (`npm run test:rules`).

**For you to decide / do:**
- Create the Firebase project and send me its web config (steps in `docs/plan.md`). Until then the live site runs in demo mode.
- Notifications only arrive while the app is open. Real push needs Firebase's paid Blaze plan.
- Players are anonymous, so clearing browser data loses the account. Add Google or email sign-in?

## 2026-12-17: GitHub and auto-deploy

- Code is on GitHub at https://github.com/nutrigrainnn/Chore-2 (public).
- Railway's `web` service now deploys from that repo's `main` branch, so every push to `main` goes live.

## 2026-12-17: Toy army look and first deployable build

- Picked the Toy army direction. Added design tokens (`src/styles/tokens.css`) with light and dark mode, and self-hosted Bungee and Lexend fonts (licences in `assets/fonts/`, listed in `CREDITS.md`).
- First HQ screen (`index.html`): scoreboard, wishlist bar, missions you can claim and complete with instant points, treaty strip and a capture bar. Sample data only; nothing is saved yet.
- `server.js`: dependency-free static server for Railway. It only serves `index.html`, `src/` and `assets/`, with security headers and a `/healthz` check.
- Tests for points and for the server's file rules (`npm test`, 8 passing).

- Deployed to Railway (project `chore-warfare`, service `web`): https://web-production-4a6852f1.up.railway.app. Settings in `railway.json`.

**For you to decide:** the backend for multi-device play (before phase 5).

## 2026-12-17: Project start

- Fresh build in plain HTML, CSS and JavaScript (the old app no longer exists).
- Added `src/config.js` with every tuning constant: 8-player cap, 2-player free limit, placeholder NZD prices, points, seasons, verification, power-ups, crates and rewards.
- Recorded decisions in `CLAUDE.md` and the phased plan in `docs/plan.md`.
- Three art directions are mocked up on the design canvas.

**For you to decide:** the art direction, the backend for multi-device play (before phase 5), and who resolves a challenged proof photo. See `docs/plan.md`.
