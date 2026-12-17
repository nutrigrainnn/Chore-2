# Chore Warfare: build plan

## Stack

- **Plain HTML, CSS and vanilla JavaScript** (ES modules, no build step for app code). Installable as a home-screen app (`assets/manifest.webmanifest`).
- **Firebase** for multi-device play: Cloud Firestore and anonymous Auth. The SDK is bundled once into `src/vendor/firebase.js` (`npm run vendor`), so the page loads nothing from Google's CDN.
- **Demo mode:** while `src/firebase-config.js` is `null`, or with `?demo` in the URL, the app runs on one device with data saved in the browser. Handy for trying things out.
- **All tuning constants** in `src/config.js`.
- **Game rules as pure functions** in `src/core/` (time, points, scores, chore guesses, rules), tested with `node --test`.
- **Server** (`server.js`, `server/`): serves the app, passes Google sign-in pages through from Firebase, and sends Web Push notifications. No dependencies.
- **One game service** (`src/data/game.js`) talks to a small database interface. Tests run it against an in-memory store and, with the emulator, against real Firestore.
- **Security rules** in `firestore.rules`, tested against the Firestore emulator (`npm run test:rules`).

## Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | Plan and art direction (Toy army) | Done |
| 2 | Tokens and core components | Done |
| 3 | Households and invites (code or link), 8-player cap | Done |
| 4 | Missions board: capture, claim, complete, instant feedback | Done |
| 5 | Weekly scoreboard and the winner's pass | Done |
| 6 | Repeating chores with rotation | Done |
| 7 | Favours | Done |
| 8 | Raids, catch-up, ceasefire, optional verification with proof photos | Done |
| 9 | Notifications, sounds, haptics, intro tour | Done |
| 10 | Credits, accessibility pass, tests | Done |
| 11 | Google sign-in and push notifications when closed | Done (Google sign-in needs the console steps below) |

## How the rewards work now

- **Weekly score.** Points go into an append-only ledger. The scoreboard shows this week's totals and resets every Monday (local time). Spending never lowers it.
- **The winner's pass.** The top scorer of last week gets a pass for this week (draws share it; nobody wins with 0 points). Using it hands one of your claimed or assigned missions back to the open board; whoever does it gets a small bonus. Solo players win by beating last week's score.
- **Prize shop.** The squad's own prizes, each priced small (20), medium (50) or big (100). Anyone buys with banked points: everything they've ever earned minus what they've spent, carried across weeks. Bought prizes show on HQ until the buyer marks them "Had it" (or hands them back for a refund).
- **Favours.** Ask the squad for a favour and name your own reward. Open → taken → done → settled. Unanswered favours fade after 7 days.

## Proof photos (verification)

- Off by default; a household can turn it on in Squad settings.
- A finished mission waits for a thumbs-up from 2 other players (every other player if there are fewer than 2). Points land straight away.
- The photo is deleted once approved. Each player can challenge one claim a week; the household votes and a tie goes to the player who did the chore. A "redo" verdict takes the points back and reopens the mission.

## Firebase (done)

Project `chore-eb886`: Firestore (Standard, `(default)`), Anonymous sign-in, rules from `firestore.rules`. If the rules change, paste `firestore.rules` into Firestore → Rules again and publish.

## Setting up Google sign-in (one-off, needs you)

0. **Firestore → Rules:** paste in the latest `firestore.rules` and publish (it now allows each player's push subscription). Notifications can't be switched on until this is done.
1. **Firebase console → Authentication → Sign-in method → Add new provider → Google:** enable it, pick a support email, save.
2. **Authentication → Settings → Authorized domains:** make sure `web-production-4a6852f1.up.railway.app` is listed.
3. **Google Cloud console** (console.cloud.google.com, same project) **→ APIs & Services → Credentials → OAuth 2.0 Client IDs → "Web client (auto created by Google Service)"**:
   - Authorized JavaScript origins: add `https://web-production-4a6852f1.up.railway.app`
   - Authorized redirect URIs: add `https://web-production-4a6852f1.up.railway.app/__/auth/handler`
   - Save. It can take a few minutes to apply.

Why step 3: sign-in pages are served through our own address, so it works in home-screen apps and in browsers that block cross-site storage (Safari, Firefox, newer Chrome). If you add a custom domain later, repeat steps 2 and 3 for it.

## Push notifications

- Sent by the Railway server with standard Web Push. Keys: Railway variables `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (already set). Changing the keys makes every device turn notifications on again.
- Events: someone takes the lead, a favour is posted / taken / done, a finished mission needs a thumbs-up, you won the week. At most 2 a day per player (`CONFIG.notifications.maxPerDay`).
- iPhone: only after Add to Home Screen (iOS 16.4+), then turn them on inside the home-screen app.
- The daily cap and "already announced" memory live in the server's memory, so a redeploy resets them.

## Next steps

1. Re-publish `firestore.rules` (the prize shop adds a `buys` section), then play a real week with your household.
2. Tune numbers in `src/config.js` after that first week, including the prize prices (`prizes.tiers`).
3. Decide the open questions in `CLAUDE.md`: native apps, and whether proof-photo changes need the squad's agreement.
4. Offline support beyond Firestore's cache (a service worker for the app shell).
