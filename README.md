# Chore Warfare

Chore battles for ADHD households.

## Run it

Needs Node 22 or later. The app itself has no runtime dependencies.

```
npm start      # http://localhost:3000
npm test       # unit and game tests
```

Without a Firebase config the app runs in **demo mode**: one device, data saved in the browser. Add `?demo` to the URL to force demo mode even when Firebase is set up.

## Firebase

1. Follow "Setting up Firebase" in `docs/plan.md` (Anonymous Auth, a Firestore database, rules from `firestore.rules`).
2. Paste the web app config into `src/firebase-config.js`.

The SDK is bundled into `src/vendor/firebase.js`. To update it, bump `firebase` in `package.json`, then:

```
npm install
npm run vendor
```

## Test the security rules

Needs Java 21 (for the emulator) and the dev dependencies (`npm install`).

```
npm run test:rules
```

This starts the Firestore and Auth emulators, tests `firestore.rules` and plays a two-player game through the real SDK.

To click around against the emulators, run `npx firebase emulators:start --only firestore,auth --project demo-chore-warfare`, start the server with `CW_DEV=1 npm start` (lets the page reach the local emulators) and open `http://localhost:3000/?emulator`.

## Deploy

Hosted on Railway (project `chore-warfare`, service `web`): https://web-production-4a6852f1.up.railway.app

Railway runs `npm start` and reads the port from `PORT`. Settings are in `railway.json` (health check: `/healthz`). Every push to `main` on GitHub redeploys automatically.

## Where things live

- `src/config.js`: every tuning constant
- `src/core/`: pure game rules (points, scores, breakdown, repeats, favours, verification)
- `src/data/`: the game service and the Firebase and in-memory databases
- `src/ui/`: screens, sheets, tour, feedback and notifications
- `src/styles/`: design tokens and the app styles

See `CLAUDE.md` for the brief, `docs/plan.md` for the plan and `docs/changelog.md` for what has changed.
