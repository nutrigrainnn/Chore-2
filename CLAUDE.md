# CLAUDE.md: Chore Warfare

## What this project is

Chore Warfare is a playful, competitive chore game for people with ADHD and the people they live with: partners, flatmates and families. It is a multiplayer chore battle, built from scratch (the earlier task-breakdown app no longer exists). Household members compete to clear missions, earn points and spend them on rewards they actually want.

**Positioning line:** "Chore battles for ADHD households."

**Why this angle:** Solo "AI breaks your task into steps" apps are crowded. Goblin Tools gives that feature away for free, and Tiimo, Structured, Finch and Habitica already cover planning and gamified habits. Almost nothing is both multiplayer and built for ADHD. Competition plus shared accountability is the gap we're filling.

---

## Before you write any code

1. There is no existing codebase: this is a fresh build. See `docs/plan.md` for the agreed stack and phases.
2. Stack: plain HTML, CSS and vanilla JavaScript (ES modules, no build step). Don't add frameworks, state libraries or backends without asking.
3. Wait for my OK before any large refactor, data migration or new major dependency (including choosing a backend).
4. Work in small, reviewable commits, and keep the app runnable after every phase.

---

## Design for ADHD brains (non-negotiable)

ADHD users drop apps when setup takes too long, the novelty wears off after 2–3 weeks, rewards feel fake, notifications nag, or missing a day makes them feel ashamed. Every feature has to work against those failure points.

- **First win in under 60 seconds.** A new user can create or join a household and complete one mission within a minute. No long onboarding questionnaires. Use sensible defaults for everything and let people customize later.
- **Instant feedback.** Every completed step gets immediate, satisfying feedback: an animation, a sound, a haptic and points ticking up. The tap should respond in under 100 ms.
- **No shame.** Missed days never wipe progress. Use streak shields and a "ceasefire" mode for sick or overwhelmed days. The copy never scolds.
- **Novelty on a schedule.** Weekly seasons, rotating events and random drops keep the game changing before boredom sets in.
- **Fewer, better notifications.** Default to at most 1–2 a day. Make them playful and about rivals' moves ("Sam just took the lead"), never guilt trips. Let users tune them easily.
- **One tap wherever possible.** Capture a chore by voice or a single text field. Use big touch targets.

---

## Core game loop

1. **Capture** a chore ("clean the kitchen") by text or voice.
2. **Break it down.** A breakdown step (template-based first, AI later) turns it into micro-steps ("clear the bench", "load the dishwasher" and so on). Each step is a **mission**.
3. **Score.** Each mission gets points based on effort and dread (see the points economy below).
4. **Claim and complete.** Players claim missions from the shared board and tick them off. Missions left unclaimed too long can be raided by anyone.
5. **Compete.** Points feed a live household scoreboard and the weekly season.
6. **Spend.** Players spend points on rewards: their own custom rewards, household stakes and power-ups.
7. **Season ends** every week. The winner is crowned, the spoils are paid out, scores reset, and a new season starts with a fresh twist.

---

## Rewards (the most important part)

If the rewards aren't genuinely wanted, users quit. **Badges and confetti alone are not rewards.** Every reward must be one of these:

- something the user actually wants in real life, or
- an in-game power that changes their real chores (doing fewer, offloading them, or picking which ones they do).

### 1. Personal loot (custom rewards)

- Each player creates their own rewards with a name, an icon, a point price, an optional photo and an optional cooldown (for example, once a day).
- Offer example suggestions, but never pre-fill them: "1 hour of guilt-free gaming", "order takeaway", "buy the $20 thing in my cart", "sleep in on Saturday", "a new book".
- **Price helper:** Suggest a price based on the player's average weekly earnings. The first reward should be reachable within a day or two and bigger ones within about a week. Show "You can afford this in about 3 missions."
- **Wishlist bar:** A player can pin one reward and see their progress toward it on the home screen.
- Redeeming a reward is a big, satisfying moment (animation plus sound) and is logged in a loot history.

### 2. War spoils (household stakes)

- At the start of each season, the household agrees on what the winner gets from everyone else. Examples: "Losers cook Friday", "Winner picks the movie", "Last place does the bins next week".
- Any player can propose stakes. Everyone must accept them ("sign the treaty") before the season starts. Offer default stakes so this takes one tap.
- When the season ends, the app creates **debts** (IOUs) from the losers to the winner. Debts stay visible on the board until the winner marks them as paid, with gentle reminders. This is what makes the stakes real.

### 3. Power-ups (in-game rewards with real-world effects)

Players can buy these with points, and they also drop randomly from loot crates.

- **Skip token:** Skip one of your missions with no penalty.
- **Swap token:** Offer one of your missions to another player in exchange for one of theirs. They can accept or make a counter-offer.
- **Double time:** Double points for the next 30 minutes.
- **Shield:** Protects your streak for one missed day.
- **Bounty:** Put your own points on a chore you hate. Whoever completes it collects them.

### 4. Loot crates (variable rewards)

- Finishing a whole chore (all of its steps) has a chance to drop a crate containing bonus points, a power-up or a rare cosmetic.
- Variable rewards drive dopamine, but keep them fair and transparent by showing the odds.
- **No paid loot boxes, ever.** Crates can only be earned by doing chores.

### 5. Recognition (secondary)

Ranks (Private to General), medals for notable feats ("Cleared the doom pile") and season trophies are nice to have. They are never the main motivator.

---

## Competition mechanics

- **Live scoreboard:** Weekly points per player on the home screen, showing who did what. This makes the mental load visible and fair without anyone having to nag.
- **Catch-up mechanics** stop whoever is behind from giving up. Examples: a bonus multiplier for the player in last place, and comeback missions worth extra late in the season.
- **Duels:** Challenge a specific player ("first to finish the bathroom"). Both put points into a pot and the winner takes it.
- **Raids:** Missions left unclaimed for a set number of hours can be raided by anyone for a bonus.
- **Verification** (optional, set per household): Completed missions can require a quick photo or a housemate's "confirmed" tap. Each player can contest one claim per week. Keep it playful, not punitive.
- **Ceasefire:** Any player can call a ceasefire when they're sick, travelling or overwhelmed. Their score freezes and they can't land in last place for the stakes during that time. Limit ceasefires per season to prevent abuse.
- **Solo mode:** A single player can battle their own previous week ("Beat last week's you"), so the app still works for people who live alone.

---

## Points economy

- Base points per mission = effort (S/M/L) × dread (1–3). Dreaded chores are worth more. That's the whole point.
- The household can adjust weights for specific chores ("The litter box is always max dread").
- Keep the numbers small and readable: single digits to low double digits per mission.
- Keep two clearly labelled balances:
  - **Season score:** resets every week and decides the winner.
  - **War chest (wallet):** spendable points that carry over, so saving up for big rewards works.
- Put every tuning constant in one config file so the game can be rebalanced without hunting through the code.

---

## Theme and tone

Playful warfare means toy soldiers, pillow forts and a cheeky drill sergeant. It does not mean real military imagery or violence.

- **Vocabulary:** missions, squad, HQ (home screen), war chest (wallet), loot, bounties, treaty, ceasefire, ranks, medals, raids, debriefs.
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
4. **Build a design token file** (colours, type scale, spacing, radii, shadows) and a small set of custom components (MissionCard, Scoreboard, RewardTile, LootCrate, TreatyModal) so the look stays consistent.
5. **Keep it accessible:**
   - Contrast meets at least WCAG AA.
   - Touch targets are at least 44 pt.
   - Body text is readable.
   - No information is conveyed by colour alone.
   - Dark mode is supported.

---

## Monetization

### Plans

- **Free:** Households of up to 2 players (couples, or one person playing solo), with the full core game.
- **Premium "Squad" plan:** Required for households of **3 or more players** (flats and families).
  - One subscription covers the whole household, so only one person pays.
  - Suggested cap: 8 players per household (configurable).

### Pricing

Make all pricing config-driven, never hard-coded. Starting placeholders:

- about US$4–6 a month
- about US$30–40 a year
- a one-time lifetime option, because subscription fatigue is a common complaint in this market

### Paywall

- Show the paywall when someone tries to invite or accept a 3rd player.
- Explain the value on one screen and offer a free trial (7–14 days, configurable).
- Never show a paywall mid-mission.

### Lapsed or cancelled subscriptions

ADHD users forget renewals, so plan for it.

- Never delete data or remove anyone from the household.
- Give a grace period (7 days, configurable) with a friendly heads-up.
- After the grace period, put the household into **truce mode**:
  - The scoreboard and season pause.
  - Everyone can still view and complete missions.
  - Truce mode ends when someone renews or the household drops to 2 players.

### Payments

- Use whatever fits the stack.
- Digital subscriptions in mobile apps normally go through Apple and Google in-app purchase. Consider RevenueCat to handle both stores and entitlements.
- For a web app, use Stripe.
- Check entitlement on the server against the household, not the device.

### Later

These are possible later premium extras: theme skins, extra season modes and advanced stats. Don't build them without asking.

---

## Data model (adapt to what already exists)

- **Household:** id, name, plan (free or squad), subscription status, season settings, chore weights
- **Player:** id, household id, display name, avatar, rank, settings (notifications, sounds)
- **Chore:** id, household id, title, effort, dread, recurrence, created by
- **Mission** (one step): id, chore id, title, order, points, claimed by, completed by, completed at, optional proof, status
- **Season:** id, household id, start and end, stakes (treaty), status, winner
- **PointsLedger:** Append-only entries (earn, spend, bounty, duel, bonus). This is the single source of truth for scores and wallet balances, so disputes can be audited.
- **Reward:** id, owner player, title, icon, price, cooldown, optional photo
- **Redemption:** id, reward id, player, timestamp
- **Debt:** id, season id, from player, to player, description, status (owed or paid)
- **Also:** power-up inventory, Duel, Bounty, Ceasefire

---

## Build order

1. Plan (see `docs/plan.md`), then wait for approval.
2. Design direction: present 2–3 options. After I pick one, build the tokens and core components.
3. Households and invites (join by link or code), with the 2-player free limit enforced.
4. A missions board with the chore breakdown: claim, complete, points and instant feedback.
5. Scoreboard, weekly seasons, the treaty (stakes) and debts.
6. Custom rewards, wallet, price helper and wishlist bar.
7. Power-ups, loot crates, bounties, duels, raids and ceasefire.
8. The Squad plan: paywall, entitlements, unlocking 3+ players, and lapse handling.
9. Notifications (sparse and playful), sounds, haptics and polish.
10. Credits screen, an accessibility pass and tests.

---

## Definition of done (every phase)

- It works on a real device or browser, not just in theory.
- Tests cover the points ledger, season rollover, reward redemption, debts and plan gating (2 vs 3+ players, lapse, renewal).
- No prices, point values or limits are hard-coded. They all live in config.
- Every new asset is recorded in `CREDITS.md` with its licence.
- Add a short note to `docs/changelog.md` saying what changed and anything I need to decide.

---

## Decisions made

- **Platform:** web (HTML/CSS/JS) for now. Native platforms undecided.
- **Household size cap:** 8 players (in config).
- **Prices:** placeholder prices in NZD, in config (see `src/config.js`).
- **Art direction:** Toy army / tabletop (chunky shapes, thick outlines, bold flat colours, tokens). Fonts: Bungee (headings) and Lexend (body). Tokens in `src/styles/tokens.css`.
- **Hosting:** Railway, deployed from GitHub. `npm start` runs `server.js`, a dependency-free static server.
- **Challenged proof photos:** the household votes; a tie goes to the player who did the chore.
- **Proof photos:** a photo is stored only until it is approved by 2 other players (or by every other player, if fewer than 2), then deleted. Any other player can challenge it as not up to spec instead; a challenged photo is kept until the challenge is resolved.

## Open questions (ask me, don't assume)

- Target native platforms and release order (iOS, Android), if any
- Final prices, trial length and lifetime price (NZD placeholders for now)
- Which backend to use for real multi-device play
