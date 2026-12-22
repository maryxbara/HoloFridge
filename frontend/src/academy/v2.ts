/**
 * Academy v2 (task types, poses, the level exam, certificates, V3) shows only
 * when GET /api/academy/access said `v2: true`, or for an Academy tester
 * (EXPO_PUBLIC_ACADEMY_TESTER_IDS; the server lets the same ids through).
 * The server's answer follows the academy_v2 flag and arrives with the access
 * call the store already makes, so the gate sends nothing of its own.
 */

import { academyAllowed, isAcademyTester } from './gate';
import { useAcademyStore } from './useAcademyStore';

type Access = { academy: boolean; gift: boolean; v2?: boolean } | null;

const v2Of = (access: Access) => access?.v2 === true;

export function academyV2On(): boolean {
  return academyAllowed() && (isAcademyTester() || v2Of(useAcademyStore.getState().access as Access));
}

export function useAcademyV2(): boolean {
  const on = useAcademyStore((s) => v2Of(s.access as Access));
  return academyAllowed() && (on || isAcademyTester());
}
