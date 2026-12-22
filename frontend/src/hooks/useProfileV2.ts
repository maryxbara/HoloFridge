/**
 * The Profile v2 gate, shared by the screens Profile opens (Privacy & data,
 * Trainer, Product rules, …) so they restyle together with the Profile and stay
 * untouched when the flag is off. Same conditions as `ProfileScreen`.
 */

import { useAuthStore } from '@/store/useAuthStore';
import { isFeatureEnabled } from '@/services/featureFlags';

export function useProfileV2(): boolean {
  const session = useAuthStore((s) => s.session);
  return isFeatureEnabled('profile_v2') && !!session;
}
