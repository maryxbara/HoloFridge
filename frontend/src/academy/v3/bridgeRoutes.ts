/**
 * The pages a V3 bridge (question 5) may open, the server's BRIDGE_ROUTES in
 * backend/src/academy/content/v3/schema.ts; a backend test keeps the two lists equal.
 */

export const BRIDGE_ROUTES = [
  'home.inventory',
  'home.inventory.add',
  'home.inventory.sortExpiry',
  'recipes.today',
  'recipes.mealPlan',
  'shopping.list',
  'shopping.add',
  'scan',
  'coach.workout',
  'coach.space',
  'coach.progress',
  'messages',
] as const;
export type BridgeRoute = (typeof BRIDGE_ROUTES)[number];
export const isBridgeRoute = (v: unknown): v is BridgeRoute => typeof v === 'string' && (BRIDGE_ROUTES as readonly string[]).includes(v);
