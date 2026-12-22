/**
 * May the app ask the server about the Academy at all? Only when the
 * fetched flags say academy_v1 is on, or this account is a tester. A
 * missing flag counts as off here, so a fresh install or an offline launch
 * sends nothing. The server still decides (GET /api/academy/access).
 *
 * Testers: EXPO_PUBLIC_ACADEMY_TESTER_IDS, comma-separated user ids, the
 * same ids the backend reads from ACADEMY_TESTER_IDS.
 */

import { getFeatureFlags } from '@/services/featureFlags';
import { useAuthStore } from '@/store/useAuthStore';

export function appTesterIds(): string[] {
  return (process.env.EXPO_PUBLIC_ACADEMY_TESTER_IDS ?? '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);
}

export function isAcademyTester(): boolean {
  const uid = useAuthStore.getState().session?.user?.id;
  return Boolean(uid && appTesterIds().includes(uid));
}

function flagOn(): boolean {
  try {
    return getFeatureFlags().academy_v1 === true;
  } catch {
    return false;
  }
}

export function academyAllowed(): boolean {
  return flagOn() || isAcademyTester();
}
