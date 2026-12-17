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

## Test against the emulators

Needs Java 21 (for the emulator) and the dev dependencies (`npm install`).

```
npm run test:rules
```

This starts the Firestore and Auth emulators and tests `firestore.rules`, a two-player game through the real SDK, Google accounts (link, sign in on a new phone, switch) and the push pipeline.

To click around against the emulators, run `npx firebase emulators:start --only firestore,auth --project demo-chore-warfare`, start the server with `CW_DEV=1 npm start` (lets the page reach the local emulators) and open `http://localhost:3000/?emulator`. Google sign-in there uses the emulator's fake Google page.

## Server settings (environment variables)

| Variable | What it does |
|----------|--------------|
| `PORT` | Port to listen on (Railway sets it) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push keys. Without them, notifications are off. Generate with `node -e "import('./server/webpush.js').then(m=>console.log(m.generateVapidKeys()))"` and keep the private key out of the repo |
| `CW_DEV=1` | Lets the page talk to local emulators (local only) |
| `CW_FIRESTORE_REST`, `CW_PUSH_LOG=1`, `CW_PUSH_LOG_KEY` | Local testing: read the emulator, and log pushes instead of sending them |

## Deploy

Hosted on Railway (project `chore-warfare`, service `web`): https://web-production-4a6852f1.up.railway.app

Railway runs `npm start` and reads the port from `PORT`. Settings are in `railway.json` (health check: `/healthz`). Every push to `main` on GitHub redeploys automatically.

## Where things live

- `src/config.js`: every tuning constant
- `src/core/`: pure game rules (points, scores, chore guesses, repeats, favours, verification)
- `server.js`, `server/`: the server, Google sign-in pass-through, Web Push and the notification rules
- `sw.js`: the service worker that shows notifications
- `src/data/`: the game service and the Firebase and in-memory databases
- `src/ui/`: screens, sheets, tour, feedback and notifications
- `src/styles/`: design tokens and the app styles

See `CLAUDE.md` for the brief, `docs/plan.md` for the plan and `docs/changelog.md` for what has changed.
