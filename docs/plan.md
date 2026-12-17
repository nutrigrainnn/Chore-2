# Chore Warfare: build plan

Fresh build. The earlier task-breakdown app no longer exists, so there is no audit.

## Stack

- **Plain HTML, CSS and vanilla JavaScript** (ES modules, no build step). Opens in any browser and can become an installable PWA later.
- **All tuning constants** in `src/config.js`.
- **Game rules as pure functions** in `src/core/` (ledger, seasons, rewards, debts, plan gating), so they can be tested with Node's built-in test runner (`node --test`) and need no extra dependencies.
- **Storage behind one adapter.** Phase 3 stores data in the browser (localStorage), which is enough to play on one device and to test the game. Real multi-device play needs a shared backend; choosing one is a decision for you before phase 5 (see "Decisions needed").

## Phases

| # | Phase | What you can do at the end |
|---|-------|----------------------------|
| 1 | Art direction | Pick one of three directions (mockups on the design canvas) |
| 2 | Tokens and core components | See MissionCard, Scoreboard, RewardTile, LootCrate and TreatyModal in the chosen look, light and dark |
| 3 | Households, players, ledger | Create a household, add players, enforce the 2-player free limit and 8-player cap |
| 4 | Missions board | Capture a chore, break it into missions, claim and complete them with instant feedback |
| 5 | Seasons | Live scoreboard, weekly rollover, treaty (stakes) and debts |
| 6 | Rewards | Custom rewards, war chest, price helper, wishlist bar, loot history |
| — | **Checkpoint** | Play the core loop with real households before the big extras |
| 7 | Power-ups and competition | Skip, swap, double time, shield, bounties, crates, duels, raids, ceasefire, verification |
| 8 | Squad plan | Paywall at the 3rd player, trial, entitlements, grace period, truce mode |
| 9 | Polish | Notifications, sounds, haptics |
| 10 | Finish | Credits screen, accessibility pass, more tests |

The points ledger and the player-count check are built in phase 3, because scores, wallets, bounties, duels, debts and the Squad plan all depend on them. Phase 8 then only connects billing to rules that are already tested.

## Proof photos (verification)

- Off by default; a household can turn it on.
- A completed mission with a photo is "pending" until **2 other players** approve it. If the household has fewer than 2 other players, every other player must approve. A solo player needs no approval.
- On approval the photo is **deleted**; only the approval record stays.
- Any other player can **challenge** it as not up to spec instead (limit per week in config). A challenged photo is kept until the challenge is resolved, then deleted.

## Decisions needed

1. **Art direction:** pick one of the three on the design canvas.
2. **Backend for multi-device play** (before phase 5). Options include Supabase, Firebase or a small custom server. This is a major dependency, so I won't add one without your OK.
3. **AI breakdown.** A browser page can't keep an AI API key secret, so the breakdown needs a server. Until there is a backend, I'll use built-in templates for common chores ("clean the kitchen" → standard steps) plus manual steps.
4. **Challenged photos:** who resolves a challenge? My default: the household votes, and a tie goes to the player who did the chore (no shame).
5. **Prices:** NZD placeholders in config (NZ$7.99 a month, NZ$59.99 a year, NZ$149 lifetime, 14-day trial).
