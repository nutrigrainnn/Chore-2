// Chore Warfare: every tuning constant lives here.
// Change numbers in this file to rebalance the game. Nothing else should hard-code
// point values, limits or timings.

export const CONFIG = Object.freeze({
  household: {
    maxPlayers: 8,
    inviteCodeLength: 6,
    // No 0/O/1/I/L so codes are easy to read out loud.
    inviteAlphabet: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
    nameMaxLength: 24,
  },

  week: {
    startDay: 1,              // 1 = Monday. Scores reset at local midnight on this day.
  },

  points: {
    // Base points = effort × dread. Small, readable numbers.
    effort: { S: 1, M: 2, L: 3 },
    dread:  { min: 1, max: 3 },
    raidAfterHours: 24,       // open this long → anyone can raid it for a bonus
    raidBonus: 2,
    catchUpMultiplier: 1.5,   // whoever is last (and behind) earns ×1.5
    catchUpMinGap: 5,         // only if at least this many points behind the leader
    passBonus: 1,             // extra for doing a chore someone handed back with a pass
  },

  pass: {
    // The week's winner gets passes: hand one of their chores back to the board.
    perWin: 1,
    // A solo player wins by beating last week's score.
    soloNeedsToBeat: true,
  },

  prizes: {
    // The squad's prize shop. Prizes cost points; anyone can buy one with the
    // points they've earned. Spending never lowers the weekly score.
    max: 5,
    textMaxLength: 60,
    // Price tiers, cheapest first. A prize costs one of these.
    tiers: [
      { key: 'small', label: 'Small', price: 20 },
      { key: 'medium', label: 'Medium', price: 50 },
      { key: 'big', label: 'Big', price: 100 },
    ],
    // Tier for new prizes (and for older prizes saved before prices existed).
    defaultTier: 'medium',
  },

  repeat: {
    // How often a repeating chore can come back.
    units: ['day', 'week'],
    maxEvery: 30,
    lookAheadHours: 0,        // create the missions when they're due, not earlier
  },

  favours: {
    titleMaxLength: 60,
    offerMaxLength: 60,
    openForDays: 7,           // unanswered favours fade after this
    points: 0,                // the asker's offer is the reward, not points
  },

  ceasefire: {
    maxDays: 3,
    perFourWeeks: 2,
  },

  verification: {
    enabledByDefault: false,
    approvalsNeeded: 2,       // capped at the number of *other* players
    challengesPerWeek: 1,
    photoMaxBytes: 180_000,   // compressed JPEG, deleted once approved
    photoMaxSide: 900,
  },

  notifications: {
    maxPerDay: 2,
  },

  missions: {
    titleMaxLength: 80,
  },
});
