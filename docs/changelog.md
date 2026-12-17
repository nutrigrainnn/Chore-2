# Changelog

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
