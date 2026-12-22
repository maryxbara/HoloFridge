/**
 * Permission timing (A7, B5.8): never at onboarding. From the Activity widget,
 * the guide card or Profile → Connected health:
 *   our ConsentHealth (GDPR Art. 9, unticked) → HealthRationale → OS prompt.
 * Already connected → Profile, where the connection can be reviewed or revoked.
 * Connected but the OS took the permission back → straight to the rationale,
 * which re-opens the OS sheet (our consent still stands).
 */

import { useHealthConsentStore } from '@/store/useHealthConsentStore';
import { useActivityCache } from '@/health';

type Nav = { navigate: (screen: string, params?: Record<string, unknown>) => void; popTo: (...args: any[]) => void };

export function openHealthConnection(nav: Nav): void {
  const { accepted, connected } = useHealthConsentStore.getState();
  if (accepted && connected && useActivityCache.getState().permissionLost) {
    nav.navigate('HealthRationale');
    return;
  }
  if (accepted && connected) {
    nav.popTo('Main', { screen: 'Profile' });
    return;
  }
  if (accepted) {
    nav.navigate('HealthRationale');
    return;
  }
  nav.navigate('ConsentHealth', { onGranted: () => nav.navigate('HealthRationale') });
}
