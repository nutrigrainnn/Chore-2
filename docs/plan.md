# Chore Warfare: build plan

## Stack

- **Plain HTML, CSS and vanilla JavaScript** (ES modules, no build step for app code). Installable as a home-screen app (`assets/manifest.webmanifest`).
- **Firebase** for multi-device play: Cloud Firestore and anonymous Auth. The SDK is bundled once into `src/vendor/firebase.js` (`npm run vendor`), so the page loads nothing from Google's CDN.
- **Demo mode:** while `src/firebase-config.js` is `null`, or with `?demo` in the URL, the app runs on one device with data saved in the browser. Handy for trying things out.
- **All tuning constants** in `src/config.js`.
- **Game rules as pure functions** in `src/core/` (time, points, scores, breakdown, rules), tested with `node --test`.
- **One game service** (`src/data/game.js`) talks to a small database interface. Tests run it against an in-memory store and, with the emulator, against real Firestore.
- **Security rules** in `firestore.rules`, tested against the Firestore emulator (`npm run test:rules`).

## Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | Plan and art direction (Toy army) | Done |
| 2 | Tokens and core components | Done |
| 3 | Households and invites (code or link), 8-player cap | Done |
| 4 | Missions board: capture, template breakdown, claim, complete, instant feedback | Done |
| 5 | Weekly scoreboard and the winner's pass | Done |
| 6 | Repeating chores with rotation | Done |
| 7 | Favours | Done |
| 8 | Raids, catch-up, ceasefire, optional verification with proof photos | Done |
| 9 | Notifications, sounds, haptics, intro tour | Done |
| 10 | Credits, accessibility pass, tests | Done |

## How the rewards work now

- **Weekly score.** Points go into an append-only ledger. The scoreboard shows this week's totals and resets every Monday (local time). Points are never spent.
- **The winner's pass.** The top scorer of last week gets a pass for this week (draws share it; nobody wins with 0 points). Using it hands one of your claimed or assigned missions back to the open board; whoever does it gets a small bonus. Solo players win by beating last week's score.
- **Favours.** Ask the squad for a favour and name your own reward. Open → taken → done → settled. Unanswered favours fade after 7 days.

## Proof photos (verification)

- Off by default; a household can turn it on in Squad settings.
- A finished mission waits for a thumbs-up from 2 other players (every other player if there are fewer than 2). Points land straight away.
- The photo is deleted once approved. Each player can challenge one claim a week; the household votes and a tie goes to the player who did the chore. A "redo" verdict takes the points back and reopens the mission.

## Setting up Firebase (one-off, needs you)

1. Create a project at console.firebase.google.com (the free Spark plan is enough).
2. **Build → Authentication → Sign-in method:** enable **Anonymous**.
3. **Build → Firestore Database:** create a database (production mode; any region, `australia-southeast1` is closest).
4. **Firestore → Rules:** paste in `firestore.rules` and publish.
5. **Project settings → Your apps → Web app:** register an app and copy the `firebaseConfig` object.
6. **Authentication → Settings → Authorized domains:** add `web-production-4a6852f1.up.railway.app`.
7. Put the config in `src/firebase-config.js` (these values are public by design; the rules are what protect the data) and push.

## Next steps

1. Connect Firebase (above) and play a real week with your household.
2. Tune numbers in `src/config.js` after that first week.
3. Decide the open questions in `CLAUDE.md`: native apps, real push notifications (Blaze plan), AI breakdown (needs a server), account recovery (Google or email sign-in).
4. Offline support beyond Firestore's cache (a service worker for the app shell).
