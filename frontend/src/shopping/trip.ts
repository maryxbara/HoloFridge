/**
 * Board S4 (18 Nov 2026): what one store trip came to, for the summary card
 * back on the list after In-store mode. Pure.
 */
export interface TripSummary {
  bought: number;
  total: number;
  notFound: number;
  /** Minor units in the user's currency; null without prices. */
  spentMinor: number | null;
  at: number;
}

export function tripSummary(args: { total: number; bought: number; notFound: number; spentMinor: number | null; now?: number }): TripSummary {
  return { total: args.total, bought: Math.min(args.bought, args.total), notFound: args.notFound, spentMinor: args.spentMinor, at: args.now ?? Date.now() };
}
