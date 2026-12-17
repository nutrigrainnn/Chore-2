# CLAUDE.md: Chore Warfare

## What this project is

Chore Warfare is a playful, competitive chore game for people with ADHD and the people they live with: partners, flatmates and families. It is a multiplayer chore battle, built from scratch (the earlier task-breakdown app no longer exists). Household members compete to clear missions, earn points, and win real rewards: a pass to skip a chore next week, and favours that pay in whatever the asker offers.

**Positioning line:** "Chore battles for ADHD households."

**Why this angle:** Solo "AI breaks your task into steps" apps are crowded. Goblin Tools gives that feature away for free, and Tiimo, Structured, Finch and Habitica already cover planning and gamified habits. Almost nothing is both multiplayer and built for ADHD. Competition plus shared accountability is the gap we're filling.

---

## Before you write any code

1. The app is built. See `docs/plan.md` for the stack, what's done and what's next, and `docs/changelog.md` for history.
2. Stack: plain HTML, CSS and vanilla JavaScript (ES modules, no build step). Firebase is the backend (its SDK is vendored once into `src/vendor/firebase.js`). Don't add frameworks, state libraries or other backends without asking.
3. Wait for my OK before any large refactor, data migration or new major dependency (including choosing a backend).
4. Work in small, reviewable commits, and keep the app runnable after every phase.

---

## Design for ADHD brains (non-negotiable)

ADHD users drop apps when setup takes too long, the novelty wears off after 2–3 weeks, rewards feel fake, notifications nag, or missing a day makes them feel ashamed. Every feature has to work against those failure points.

- **First win in under 60 seconds.** A new user can create or join a household and complete one mission within a minute. No long onboarding questionnaires. Use sensible defaults for everything and let people customize later.
- **Instant feedback.** Every completed mission gets immediate, satisfying feedback: an animation, a sound, a haptic and points ticking up. The tap should respond in under 100 ms.
- **No shame.** Missed days never wipe progress. Use streak shields and a "ceasefire" mode for sick or overwhelmed days. The copy never scolds.
- **Novelty on a schedule.** A fresh scoreboard every Monday, a new pass to win, raids and favours keep the game changing before boredom sets in.
- **Fewer, better notifications.** Default to at most 1–2 a day. Make them playful and about rivals' moves ("Sam just took the lead"), never guilt trips. Let users tune them easily. They arrive even when the app is closed (web push; on iPhone, after Add to Home Screen).
- **One tap wherever possible.** Capture a chore by voice or a single text field. Use big touch targets.

---

## Core game loop

1. **Capture** a chore ("clean the kitchen") by text or voice. Each chore is one **mission** (no breaking into steps).
2. **Score.** Effort and dread are guessed from the words and can be tweaked; points come from them (see the points economy below).
3. **Claim and complete.** Players tap Done on any open mission (claim and finish in one tap), or claim it for later. Missions left open too long can be raided for a bonus.
4. **Compete.** Points feed a live weekly scoreboard. Scores reset every Monday.
5. **Win the week, skip a chore.** The week's winner gets a **pass**: next week they can hand one of their own chores back to the open board.
6. **Repeat.** Repeating chores come back on schedule and can rotate through the squad.

---

## Rewards (the most important part)

If the rewards aren't genuinely wanted, users quit. **Badges and confetti alone are not rewards.** The rewards are real-world ones:

### 1. The winner's pass

- Whoever scores the most points in a week wins a pass for the following week. Draws share the win. Nobody wins a week with no points.
- A pass hands one of your claimed or assigned chores back to the open board. Whoever does it gets a small bonus.
- Passes are only valid the week after they're won. The number of passes per win is in config.
- **Solo players** win a pass by beating last week's score ("beat last week's you").

### 2. The prize shop

- The squad stocks a shop with up to 5 of its own prizes ("Picks the takeaway"). Each costs points from a price tier (small 20, medium 50, big 100; tiers in config). Anyone can add, re-price or remove one.
- Anyone can buy a prize with points they've earned. Unspent points carry over from week to week, so players can save up for the big ones.
- Spending never lowers the weekly score, so the scoreboard and the winner's pass are unaffected.
- A bought prize shows on HQ until the buyer marks it "Had it". Until then they can hand it back for a full refund.

### 3. Favours

- Any player can ask the squad for a favour ("Pick up my parcel") and **must name their own reward** ("I'll make you a coffee").
- Another player takes it, does it, and the asker marks the reward as given. Flow: open → taken → done → settled. The taker can drop it; the asker can cancel while it's open.
- Favours pay in the asker's reward, not points. Unanswered favours fade after a week.

### 4. Recognition (secondary)

Confetti, sounds and the sergeant's lines are feedback, never the main motivator.

---

## Competition mechanics

- **Live scoreboard:** weekly points per player on HQ, plus a dispatches feed of who did what. This makes the mental load visible without anyone having to nag.
- **Catch-up:** whoever is last (and far enough behind) earns ×1.5 points.
- **Raids:** missions left open for a set number of hours can be raided by anyone for a bonus.
- **Repeating chores:** come back every N days or weeks. With "take turns" on, they're assigned in rotation, skipping anyone on ceasefire. Missed rounds never pile up: an unfinished mission quietly retires when the next round arrives.
- **Verification** (optional, one setting for the whole household; anyone can change it and the squad is told who did; switching it off waves through anything still waiting): finished missions wait for a thumbs-up from 2 other players (or everyone else, in a smaller household). Points land straight away. A photo can be attached and is deleted once approved. Each player can challenge one claim per week; the household votes and a tie goes to the player who did the chore.
- **Ceasefire:** any player can call a ceasefire (1–3 days) when they're sick, travelling or overwhelmed. Their assigned chores go back to the squad and rotation skips them. Limited per four weeks.
- **Solo mode:** a single player battles their own previous week.

---

## Points economy

- Base points per mission = effort (S/M/L) × dread (1–3). Dreaded chores are worth more. That's the whole point.
- The household can adjust weights for specific chores ("The litter box is always max dread").
- Keep the numbers small and readable: single digits to low double digits per mission.
- There are two numbers per player:
  - The **weekly score** resets every Monday and decides who wins the pass. Spending never touches it.
  - The **bank** is every point ever earned minus what's been spent in the prize shop. It carries over between weeks.
- Put every tuning constant in one config file so the game can be rebalanced without hunting through the code.

---

## Theme and tone

Playful warfare means toy soldiers, pillow forts and a cheeky drill sergeant. It does not mean real military imagery or violence.

- **Vocabulary:** missions, squad, HQ (home screen), pass, favours, ceasefire, raids, dispatches.
- **Copy** is short, funny and warm. The drill sergeant teases but never shames ("Bins are down. Respect.").
- **Avoid** guns, blood, real-world military insignia and national flags.

---

## UI direction: no generic "AI app" look

The app must not look like a default template.

### Avoid

- Component-library styling used as-is (the stock shadcn, Material or Tailwind UI look)
- Purple-to-blue gradients, glassmorphism cards, glowing blobs, and soft drop shadows on everything
- Inter, Roboto or the system font everywhere
- Generic outline icon sets used unmodified, and emoji as the main iconography
- Centred hero plus three feature cards layouts

### Do instead

1. **Pick one clear art direction.** Before building, propose 2–3 options, each with a short moodboard description, and let me choose. Directions that suit the theme:
   - **Field manual:** paper texture, stencil headings, stamped badges, mission dossiers, typewriter accents.
   - **Toy army / tabletop:** chunky shapes, thick outlines, bold flat colours, tokens and dice.
   - **Risograph sticker:** a limited 2–3 ink palette, slight print misregistration, sticker-bomb badges.
2. **Source distinctive, properly licensed assets** instead of defaulting to generic ones.
   - **Icons:** Game-styled sets such as game-icons.net (CC BY 3.0, which requires attribution) or Kenney.nl UI packs (CC0). Restyle them to match the palette.
   - **Fonts:** A characterful display font for headings (for example, stencil or chunky display faces from Google Fonts or Fontshare, such as Black Ops One or Bungee), paired with a highly readable body font. Confirm the licence allows embedding in an app.
   - **Sound:** Short, punchy UI sounds (for example, Kenney audio packs, CC0). Every key action gets a sound, and all sounds can be muted.
   - **Motion:** Purposeful micro-animations, such as a stamp landing, a points counter rolling up and a crate opening. Respect the system's reduced-motion setting.
3. **Verify every asset's licence** before adding it. Record each one in `CREDITS.md` with the asset, source URL, licence and attribution text. Show attributions on an in-app credits screen where the licence requires it. Don't use anything with unclear licensing, and don't use assets that imitate a known game's or brand's style.
4. **Build a design token file** (colours, type scale, spacing, radii, shadows) and a small set of custom components (mission card, scoreboard, favour card, sheets) so the look stays consistent.
5. **Keep it accessible:**
   - Contrast meets at least WCAG AA.
   - Touch targets are at least 44 pt.
   - Body text is readable.
   - No information is conveyed by colour alone.
   - Dark mode is supported.

---

## Monetization

**Parked.** Everything is free for now: no plans, paywall or prices. The household cap (8 players) stays. Revisit later; don't build anything paid without asking.

---

## Data model (Cloud Firestore)

- **users/{uid}:** householdId
- **codes/{code}:** householdId (invite codes)
- **households/{id}:** name, code, createdBy, memberIds, members (name, colour, ceasefireUntil, ceasefires, challenges, earned, spent), settings (verification, verificationBy, verificationAt, prizes: id, text, price, by, at), tourDone
- **…/chores/{id}:** title, steps (always one now), repeating, repeat (every, unit), rotate, lastAssignee, nextDue, paused, createdBy
- **…/missions/{id}:** choreId, choreTitle, title, order, effort, dread, status (open, claimed, pending, disputed, done, retired), claimedBy, assigned, raided, passedBy, completedBy, completedAt, earned, doneWeek, active, proof, challenge
- **…/ledger/{id}:** append-only points entries (uid, points, parts, type, missionId, weekKey, at, by). The single source of truth for scores. `members.earned` is a running total of each player's entries, kept in step in the same transaction.
- **…/passes/{wonWeek_uid}:** uid, wonWeek, validWeek, usedOn, at (older passes also carry prizes, collected)
- **…/buys/{id}:** uid, prizeId, text, price, status (owed, had, refunded), at, hadAt
- **…/push/{uid}:** subs (each device's push subscription: endpoint and keys)
- **…/favours/{id}:** from, title, offer, status, takenBy
- **…/proofs/{missionId}:** compressed photo, deleted once approved

Security rules live in `firestore.rules` and are tested against the emulator (`npm run test:rules`).

---

## Build order

All phases below are built (see `docs/changelog.md`). Next steps are in `docs/plan.md`.

1. Plan and art direction (Toy army)
2. Tokens and core components
3. Households and invites (join by code or link, leave any time), 8-player cap
4. Missions board: capture, claim, complete, points and instant feedback (the template breakdown was later removed)
5. Weekly scoreboard and the winner's pass
6. Repeating chores with rotation
7. Favours
8. Raids, catch-up, ceasefire and optional verification
9. Notifications, sounds, haptics and the intro tour
10. Credits, accessibility pass and tests
11. Google sign-in (optional) and push notifications when the app is closed

---

## Definition of done (every phase)

- It works on a real device or browser, not just in theory.
- Tests cover the points ledger, weekly winners and passes, the prize shop, repeating chores, favours, verification, Google accounts, push notifications and the security rules.
- No point values, limits or timings are hard-coded. They all live in `src/config.js` (and the player cap is mirrored in `firestore.rules`).
- Every new asset is recorded in `CREDITS.md` with its licence.
- Add a short note to `docs/changelog.md` saying what changed and anything I need to decide.

---

## Decisions made

- **Platform:** web (HTML/CSS/JS), installable as a home-screen app. Native platforms undecided.
- **Backend:** Firebase (Cloud Firestore and Auth, free Spark plan), project `chore-eb886`. Config in `src/firebase-config.js`; `?demo` runs a single-device demo.
- **Accounts:** anonymous by default, so the first win needs no sign-up. Players can save to Google (Squad screen) or sign in with Google on a new phone. Sign-in uses the redirect flow through our own server (`/__/auth/` is passed through to Firebase), so it works in home-screen apps.
- **Push notifications:** standard Web Push sent by our Railway server (`server/`), not Firebase Cloud Functions, so no paid plan. The server reads Firestore with the calling player's own token, so the security rules still apply. VAPID keys are Railway variables (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`), never in the repo.
- **Chore breakdown:** removed. A chore is one mission.
- **Money:** parked. Everything is free.
- **Seasons, treaty, debts, wallet, power-ups and loot crates:** removed. Replaced by the weekly winner's pass, favours and the prize shop.
- **Prize shop:** prizes cost points (spend points you've earned; leftovers carry over; spending never lowers the weekly score).
- **Household size cap:** 8 players (in config).
- **Art direction:** Toy army / tabletop. Fonts: Bungee (headings) and Lexend (body). Tokens in `src/styles/tokens.css`.
- **Hosting:** Railway, deployed from GitHub (`nutrigrainnn/Chore-2`, `main` branch).
- **Proof photos:** stored only until approved by 2 other players (or every other player, if fewer than 2), then deleted. A challenged photo is kept until the vote ends.
- **Challenges:** the household votes; a tie goes to the player who did the chore.

## Open questions (ask me, don't assume)

- Target native platforms and release order (iOS, Android), if any
- Whether changing proof photos should need the squad's agreement rather than any one player
