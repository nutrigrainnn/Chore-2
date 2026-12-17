// Chore Warfare: every tuning constant lives here.
// Change numbers in this file to rebalance the game. Nothing else should hard-code
// prices, point values or limits.

export const CONFIG = Object.freeze({
  household: {
    maxPlayers: 8,            // hard cap per household
    freePlanMaxPlayers: 2,    // free plan covers 1–2 players; 3+ needs Squad
    inviteCodeLength: 6,
  },

  // Placeholder prices in NZD. Not final.
  pricing: {
    currency: 'NZD',
    monthly:  { amount: 7.99,   label: 'NZ$7.99 / month' },
    yearly:   { amount: 59.99,  label: 'NZ$59.99 / year' },
    lifetime: { amount: 149.00, label: 'NZ$149 once' },
    trialDays: 14,
    graceDays: 7,             // after a lapse, before truce mode starts
  },

  points: {
    // Base points = effort × dread. Small, readable numbers.
    effort: { S: 1, M: 2, L: 3 },
    dread:  { min: 1, max: 3 },
    raidAfterHours: 24,       // unclaimed this long → anyone can raid
    raidBonus: 2,
    lastPlaceMultiplier: 1.5, // catch-up for whoever is behind
    comebackWindowHours: 48,  // comeback missions in the last N hours of a season
    comebackBonus: 2,
  },

  season: {
    lengthDays: 7,
    startDay: 1,              // 1 = Monday
    ceasefiresPerSeason: 2,
    ceasefireMaxDays: 3,
  },

  verification: {
    // Off by default; each household can switch it on.
    enabledByDefault: false,
    approvalsNeeded: 2,       // capped at the number of *other* players
    contestsPerWeek: 1,
    deletePhotoOnApproval: true,
  },

  powerUps: {
    skip:       { price: 15 },
    swap:       { price: 10 },
    doubleTime: { price: 20, minutes: 30 },
    shield:     { price: 12 },
  },

  crates: {
    dropChance: 0.35,         // per fully finished chore
    // Odds are shown to players. Must sum to 1.
    table: [
      { kind: 'points',   weight: 0.60, min: 3, max: 8 },
      { kind: 'powerUp',  weight: 0.30 },
      { kind: 'cosmetic', weight: 0.10 },
    ],
  },

  rewards: {
    // Price helper: first reward reachable in ~1–2 days, big ones in ~a week.
    smallRewardDays: 1.5,
    bigRewardDays: 7,
    defaultWeeklyEarnings: 60, // used until a player has real history
  },

  notifications: {
    maxPerDay: 2,
  },
});
