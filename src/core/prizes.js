import { CONFIG } from '../config.js';

// The prize shop: prices come from a few tiers in config, and a player's
// balance is every point they've earned minus what they've spent. The weekly
// score is separate and never goes down when you buy something.

export function tierPrice(key, config = CONFIG) {
  return config.prizes.tiers.find(t => t.key === key)?.price ?? config.prizes.tiers[0].price;
}

export function isPrice(price, config = CONFIG) {
  return config.prizes.tiers.some(t => t.price === price);
}

/** A prize's price. Prizes saved before prices existed get the default tier. */
export function prizePrice(prize, config = CONFIG) {
  return isPrice(prize?.price, config) ? prize.price : tierPrice(config.prizes.defaultTier, config);
}

/** The tier a price belongs to (for its label). */
export function tierOf(price, config = CONFIG) {
  return config.prizes.tiers.find(t => t.price === price) ?? null;
}

/** Points a member can spend: lifetime points earned minus points spent. */
export function balanceOf(member) {
  return (member?.earned ?? 0) - (member?.spent ?? 0);
}

/** Shown when the published security rules don't cover the shop yet. */
export const SHOP_CLOSED = 'The prize shop opens once the latest Firebase rules are published.';
