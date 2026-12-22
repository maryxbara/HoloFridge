/**
 * What Holo films opened this month, per feature — a plain registry with no imports, so the
 * pure entitlement helpers can read it without pulling the network or storage modules.
 * Written by filmState (the store that talks to /api/films).
 */

let bonus: Readonly<Record<string, number>> = {};
let version = 0;
const listeners = new Set<() => void>();

export function setFilmBonus(next: Record<string, number>): void {
  bonus = { ...next };
  version++;
  listeners.forEach((l) => l());
}

let passes: Readonly<Record<string, string>> = {};

/** Locked features a film opened, with when each pass ends (ISO). */
export function setFilmPasses(next: Record<string, string>): void {
  passes = { ...next };
  version++;
  listeners.forEach((l) => l());
}

/** Whether a film has this locked feature open right now (the end time is checked on every call). */
export function filmPass(featureKey: string, now: number = Date.now()): boolean {
  const ends = passes[featureKey];
  return Boolean(ends && Date.parse(ends) > now);
}

export function filmBonus(featureKey: string): number {
  return bonus[featureKey] ?? 0;
}

export function filmBonusVersion(): number {
  return version;
}

export function subscribeFilmBonus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
