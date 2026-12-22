/** What the user's diet goals and allergies rule out, for picking a kept recipe or its dietary-safe one. */

import { useMemo } from 'react';
import { useUserStore } from '@/store/useUserStore';
import { useDietGoalsStore } from '@/recipes/diets';
import { avoidedFor } from './rewards';

export function useAvoided(): ReadonlySet<string> {
  const dietType = useUserStore((s) => s.settings?.dietType);
  const allergies = useUserStore((s) => s.settings?.allergies);
  const goals = useDietGoalsStore((s) => s.secondary);
  return useMemo(() => avoidedFor({ dietType, goals, allergies }), [dietType, goals, allergies]);
}
