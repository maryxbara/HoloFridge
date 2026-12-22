/**
 * The setup steps (docs/mockups/introduction/setup-01..04):
 * Who's in your kitchen · How do you eat · What matters most · Your kitchen is ready.
 * Presentational; answers come in and taps go out.
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { spacing } from '@/theme';
import {
  AVOID_OPTIONS,
  DIET_OPTIONS,
  GOAL_OPTIONS,
  HOUSEHOLD_OPTIONS,
  summaryChipKey,
  summaryChips,
  type AvoidId,
  type DietId,
  type GoalId,
  type HouseholdId,
  type SetupAnswers,
} from '@/onboarding/setup';
import { HoloOrb } from './HoloOrb';
import { kitchenProductName, quickFridgeProducts } from '@/onboarding/kitchenProducts';
import { KitchenChip, KitchenTitle, kitchenStyles } from '@/components/lux/KitchenPicker';

const KITCHEN_HOLO = require('@/assets/holo/holo.png');
import { OnboardingCta } from './OnboardingCta';
import { GoalTile, HoloNote, OnboardingChip, OptionCard, SectionLabel } from './OnboardingPrimitives';
import { onbType, useOnboardingPalette } from './palette';

/** Household, diet, goals and what is in the kitchen. */
export const SETUP_TOTAL = 4;

/* ------------------------------------------------------------ step header */

const SetupHeader: React.FC<{ step: number; total: number; title: string; subtitle: string }> = ({ step, total, title, subtitle }) => {
  const { t } = useTranslation();
  const p = useOnboardingPalette();
  return (
    <View style={styles.header}>
      <Text style={[onbType.kicker, styles.kicker, { color: p.kicker }]} testID="onb-step-kicker">
        {t('onboarding.setup.step', { current: step, total }).toUpperCase()}
      </Text>
      <Text style={[onbType.setupTitle, { color: p.text }]} testID="onb-title">
        {title}
      </Text>
      <Text style={[onbType.subtitle, styles.subtitle, { color: p.muted }]}>{subtitle}</Text>
    </View>
  );
};

/* ------------------------------------------------------- 1 · Household */

const HOUSEHOLD_ICONS: Record<HouseholdId, 'person-outline' | 'people-outline'> = {
  one: 'person-outline',
  two: 'people-outline',
  family: 'people-outline',
  many: 'people-outline',
};

export const SetupHousehold: React.FC<{ value: HouseholdId | null; onChange: (id: HouseholdId) => void }> = ({ value, onChange }) => {
  const { t } = useTranslation();
  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} testID="onb-step-household">
      <SetupHeader step={1} total={SETUP_TOTAL} title={t('onboarding.setup.household.title')} subtitle={t('onboarding.setup.household.subtitle')} />
      {HOUSEHOLD_OPTIONS.map((id) => (
        <OptionCard
          key={id}
          icon={HOUSEHOLD_ICONS[id]}
          title={t(`onboarding.setup.household.${id}.title`)}
          subtitle={t(`onboarding.setup.household.${id}.subtitle`)}
          selected={value === id}
          onPress={() => onChange(id)}
          testID={`onb-household-${id}`}
        />
      ))}
    </ScrollView>
  );
};

/* ------------------------------------------------------------ 2 · Diet */

interface DietProps {
  diet: DietId | null;
  avoid: AvoidId[];
  onDiet: (id: DietId) => void;
  onToggleAvoid: (id: AvoidId) => void;
}

export const SetupDiet: React.FC<DietProps> = ({ diet, avoid, onDiet, onToggleAvoid }) => {
  const { t } = useTranslation();
  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} testID="onb-step-diet">
      <SetupHeader step={2} total={SETUP_TOTAL} title={t('onboarding.setup.diet.title')} subtitle={t('onboarding.setup.diet.subtitle')} />
      <View style={styles.chips}>
        {DIET_OPTIONS.map((id) => (
          <OnboardingChip
            key={id}
            label={t(`onboarding.setup.diet.options.${id}`)}
            selected={diet === id}
            onPress={() => onDiet(id)}
            testID={`onb-diet-${id}`}
          />
        ))}
      </View>
      <SectionLabel style={styles.avoidLabel}>{t('onboarding.setup.diet.avoidLabel')}</SectionLabel>
      <View style={styles.chips}>
        {AVOID_OPTIONS.map((id) => (
          <OnboardingChip
            key={id}
            label={t(`onboarding.setup.diet.avoid.${id}`)}
            selected={avoid.includes(id)}
            onPress={() => onToggleAvoid(id)}
            testID={`onb-avoid-${id}`}
          />
        ))}
      </View>
      {avoid.length > 0 ? <HoloNote text={t('onboarding.setup.diet.holoNote')} testID="onb-avoid-note" /> : null}
    </ScrollView>
  );
};

/* ----------------------------------------------------------- 3 · Goals */

const GOAL_ICONS: Record<GoalId, 'leaf-outline' | 'logo-euro' | 'heart-outline' | 'time-outline' | 'people-outline' | 'calendar-outline' | 'barbell-outline'> = {
  waste_less: 'leaf-outline',
  save_money: 'logo-euro',
  eat_healthier: 'heart-outline',
  save_time: 'time-outline',
  plan_family: 'people-outline',
  plan_week: 'calendar-outline',
  have_coach: 'barbell-outline',
};

export const SetupGoals: React.FC<{ goals: GoalId[]; onToggle: (id: GoalId) => void }> = ({ goals, onToggle }) => {
  const { t } = useTranslation();
  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} testID="onb-step-goals">
      <SetupHeader step={3} total={SETUP_TOTAL} title={t('onboarding.setup.goals.title')} subtitle={t('onboarding.setup.goals.subtitle')} />
      <View style={styles.grid}>
        {GOAL_OPTIONS.filter((id) => id !== 'have_coach').map((id) => (
          <GoalTile
            key={id}
            icon={GOAL_ICONS[id]}
            title={t(`onboarding.setup.goals.options.${id}`)}
            selected={goals.includes(id)}
            onPress={() => onToggle(id)}
            testID={`onb-goal-${id}`}
          />
        ))}
      </View>
      <OptionCard
        icon={GOAL_ICONS.have_coach}
        title={t('onboarding.setup.goals.options.have_coach')}
        subtitle={t('onboarding.setup.goals.coachHint')}
        selected={goals.includes('have_coach')}
        onPress={() => onToggle('have_coach')}
        testID="onb-goal-have_coach"
      />
    </ScrollView>
  );
};

/* ------------------------------------------------- 4 · Your kitchen */

/**
 * "What's in your kitchen?": the everyday products, tapped before there is an
 * account. They are kept in the onboarding store and put in the fridge once
 * the person has signed in (useOnboardingHandoff), so Holo plans with them
 * from the first Home.
 */
export const SetupKitchen: React.FC<{ picked: string[]; onToggle: (id: string) => void }> = ({ picked, onToggle }) => {
  const { t } = useTranslation();
  const p = useOnboardingPalette();
  const products = React.useMemo(() => quickFridgeProducts(), []);
  // 27 Nov 2026 (Mariia approved mockup A): Holo product icons, lux chips, two-line title with a gold accent.
  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} testID="onb-step-kitchen">
      <Text style={[onbType.kicker, styles.kicker, { color: p.kicker }]} testID="onb-step-kicker">
        {t('onboarding.setup.step', { current: 4, total: SETUP_TOTAL }).toUpperCase()}
      </Text>
      <KitchenTitle
        eyebrow={t('onboarding.setup.kitchen.eyebrow')}
        top={t('onboarding.setup.kitchen.title_top')}
        accent={t('onboarding.setup.kitchen.title_accent')}
        subtitle={t('onboarding.setup.kitchen.subtitle')}
        holo={KITCHEN_HOLO}
        testID="onb-title"
      />
      <View style={[kitchenStyles.cloud, { marginTop: 22 }]}>
        {products.map((product) => (
          <KitchenChip
            key={product.id}
            label={kitchenProductName(product, (k, f) => t(k, f) as string)}
            emoji={product.emoji}
            name={product.defaultName}
            selected={picked.includes(product.id)}
            onPress={() => onToggle(product.id)}
            testID={`onb-kitchen-${product.id}`}
          />
        ))}
      </View>
      <Text style={[onbType.subtitle, styles.kitchenCount, { color: p.muted }]} testID="onb-kitchen-count">
        {picked.length ? t('onboarding.setup.kitchen.picked', { count: picked.length }) : t('onboarding.setup.kitchen.none')}
      </Text>
    </ScrollView>
  );
};

/* ----------------------------------------------------------- 4 · Ready */


interface ReadyProps {
  answers: SetupAnswers;
  /** Products tapped on "What's in your kitchen?" a step earlier. */
  picked: number;
  onOpen: () => void;
}

/**
 * 27 Nov 2026 (Mariia): the kitchen was already filled a step earlier, so the ready page no longer
 * asks again ("Add what's in your fridge in a minute" and its four scan rows are gone): one line and Open Holo.
 */
export const SetupReady: React.FC<ReadyProps> = ({ answers, picked, onOpen }) => {
  const { t } = useTranslation();
  const p = useOnboardingPalette();
  const chips = summaryChips(answers);
  return (
    <ScrollView contentContainerStyle={[styles.scroll, styles.readyScroll]} showsVerticalScrollIndicator={false} testID="onb-step-ready">
      <HoloOrb size={156} testID="onb-orb" />
      <Text style={[onbType.setupTitle, styles.readyTitle, { color: p.text }]} testID="onb-title">
        {t('onboarding.setup.ready.title')}
      </Text>
      {chips.length > 0 ? (
        <View style={[styles.chips, styles.summaryChips]} testID="onb-summary">
          {chips.map((chip) => (
            <OnboardingChip key={`${chip.kind}-${chip.id}`} label={t(summaryChipKey(chip))} compact testID={`onb-summary-${chip.kind}-${chip.id}`} />
          ))}
        </View>
      ) : null}
      <Text style={[onbType.subtitle, styles.readyLine, { color: p.muted }]} testID="onb-ready-line">
        {picked > 0 ? t('onboarding.setup.ready.known') : t('onboarding.setup.ready.addLater')}
      </Text>
      <OnboardingCta title={t('onboarding.setup.ready.open')} onPress={onOpen} style={styles.readyCta} testID="onb-open" />
    </ScrollView>
  );
};

/* ------------------------------------------------------------------ styles */

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  header: {
    marginBottom: spacing.xl,
  },
  kicker: {
    marginBottom: spacing.sm,
  },
  subtitle: {
    marginTop: spacing.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  kitchenCount: {
    marginTop: spacing.xl,
    textAlign: 'center',
  },
  avoidLabel: {
    marginTop: spacing['2xl'],
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  readyScroll: {
    // 44 (the header row the other steps have) + 12: the orb sits where it did,
    // but inside the scroll content, so its glow is not clipped at the top edge.
    paddingTop: 44 + spacing.md,
  },
  readyTitle: {
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  summaryChips: {
    justifyContent: 'center',
    marginTop: spacing.base,
  },
  readyLine: { textAlign: 'center', marginTop: spacing.xl },
  readyCta: { marginTop: spacing.xl, alignSelf: 'stretch' },
  fillLabel: {
    marginTop: spacing.xl,
  },
});
