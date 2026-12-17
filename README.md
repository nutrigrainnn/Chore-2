# Chore Warfare

Chore battles for ADHD households.

## Run it

Needs Node 22 or later. No dependencies to install.

```
npm start      # http://localhost:3000
npm test
```

## Deploy

Hosted on Railway (project `chore-warfare`, service `web`): https://web-production-4a6852f1.up.railway.app

Railway runs `npm start` and reads the port from `PORT`. Settings are in `railway.json` (health check: `/healthz`). Every push to `main` on GitHub redeploys automatically.

See `CLAUDE.md` for the brief, `docs/plan.md` for the plan and `docs/changelog.md` for what has changed.
