/**
 * Coach space testers: user ids in COACH_TESTER_IDS (comma-separated) see the
 * Coach space while the coach_space flag is off for everyone else. The app
 * reads the same ids from EXPO_PUBLIC_COACH_TESTER_IDS.
 */

export function coachTesterIds(): string[] {
  return (process.env.COACH_TESTER_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isCoachTester(userId: string | null | undefined): boolean {
  return Boolean(userId && coachTesterIds().includes(userId));
}
