/**
 * Home's "Fill your fridge in 20 seconds": opens the "What's in your fridge?"
 * tap grid (QuickFridgeScreen). Shown only while the fridge is empty, and only
 * once this account's inventory has actually loaded, so a fridge that is
 * still on its way never flashes the card.
 */

import { HOME_GAP } from '@/theme/spacing';
import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { create } from 'zustand';
import { Card } from '@/components/ui/Card';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useAuthStore } from '@/store/useAuthStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { quickFridgeCardVisible } from '@/onboarding/quickFridge';
import { useOnboardingStore } from '@/onboarding/useOnboardingStore';
import { useFirstWeek } from '@/firstweek/progress';
import { inFirstWeek } from '@/firstweek/quest';
import { useTourStore } from '@/features/tour/useTourStore';
import { onbType, useOnboardingPalette } from './palette';
import { spacing } from '@/theme';

/** The account whose inventory last finished loading without an error. */
const useInventoryLoadedFor = create<{ userId: string | null }>(() => ({ userId: null }));
useInventoryStore.subscribe((s, prev) => {
  if (prev.isLoading && !s.isLoading && !s.error) {
    useInventoryLoadedFor.setState({ userId: useAuthStore.getState().user?.id ?? null });
  }
});

export function useQuickFridgeCardVisible(): boolean {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const loadedFor = useInventoryLoadedFor((s) => s.userId);
  const ownCount = useInventoryStore((s) => s.items.length);
  const familyCount = useFamilyStore((s) => (s.showFamilyItems ? s.familyItems.length : 0));
  return quickFridgeCardVisible({ userId, loadedFor, ownCount, familyCount });
}

/** Seen-set marker: the first-session open of the grid happened for this account. */
export const QUICK_FRIDGE_FIRST_ID = 'quick_fridge.first_open';

/**
 * H2, the first minute (7 Dec 2026): in a new account's first week, the first
 * time Home is in front with an empty fridge that has actually loaded, the
 * "What's in your fridge?" grid opens by itself, once per account (the marker
 * lives in the account's synced seen set). Never during the first run
 * (`wowStage`), which has its own screens, and never over a running tour.
 */
export function useQuickFridgeFirstMoment(focused: boolean): void {
  const navigation = useNavigation<any>();
  const visible = useQuickFridgeCardVisible();
  const { createdAt, ready, seen } = useFirstWeek();
  const tourActive = useTourStore((s) => s.active !== null);
  const inRun = useOnboardingStore((s) => s.wowStage !== null);
  const due = focused && visible && ready && !tourActive && !inRun && inFirstWeek(createdAt) && !seen.includes(QUICK_FRIDGE_FIRST_ID);
  useEffect(() => {
    if (!due) return;
    const id = setTimeout(() => {
      if (useOnboardingStore.getState().wowStage) return;
      if (useTourStore.getState().active) return;
      if (useTourStore.getState().seenStepIds.includes(QUICK_FRIDGE_FIRST_ID)) return;
      useTourStore.getState().markSeen(QUICK_FRIDGE_FIRST_ID);
      navigation.navigate('QuickFridge');
    }, 700);
    return () => clearTimeout(id);
  }, [due, navigation]);
}

const PREVIEW = ['🥚', '🍅', '🧀'];

export const QuickFridgeCard: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const p = useOnboardingPalette();
  const visible = useQuickFridgeCardVisible();
  if (!visible) return null;

  return (
    <TouchableOpacity
      onPress={() => navigation.navigate('QuickFridge')}
      activeOpacity={0.85}
      accessibilityRole="button"
      testID="home-quick-fridge"
      style={styles.wrap}
    >
      <Card padding={spacing.base}>
        <View style={styles.row}>
          <View style={styles.preview}>
            {PREVIEW.map((emoji, idx) => (
              <View
                key={emoji}
                style={[styles.bubble, idx > 0 && styles.bubbleOverlap, { backgroundColor: p.iconTile, borderColor: p.iconTileBorder }]}
              >
                <HoloEmoji emoji={emoji} size={22} />
              </View>
            ))}
          </View>
          <View style={styles.copy}>
            <Text style={[onbType.rowTitle, { color: p.text }]}>{t('onboarding.quickFridge.homeCard.title')}</Text>
            <Text style={[onbType.rowSubtitle, { color: p.muted }]}>{t('onboarding.quickFridge.homeCard.subtitle')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={p.faint} />
        </View>
      </Card>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginBottom: HOME_GAP,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  preview: {
    flexDirection: 'row',
    marginRight: spacing.md,
  },
  bubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleOverlap: {
    marginLeft: -10,
  },
  copy: {
    flex: 1,
    gap: 2,
    marginRight: spacing.sm,
  },
});
