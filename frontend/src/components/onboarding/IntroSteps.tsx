/**
 * The three intro slides (docs/mockups/introduction/intro-01..03):
 * Meet Holo · Holo knows your kitchen · What Holo does.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { spacing } from '@/theme';
import { HoloOrb } from './HoloOrb';
import { IconTile, OnboardingHeader } from './OnboardingPrimitives';
import { ONB_ON_TURQUOISE, ONB_ORB_FILL, ONB_ORB_RING, ONB_TURQUOISE, onbType, useOnboardingPalette } from './palette';

/**
 * The Holo emoji PNGs carry different transparent margins (the leafy green
 * fills 84% of its box, the plate 62%, the cart 65% and sits high), so drawn
 * at one size they look unequal and off-centre. Each is scaled so its visible
 * part is `EMOJI_CONTENT` wide and shifted so that part sits in the middle.
 */
const EMOJI_CONTENT = 28;
const EMOJI_FIT: Record<string, { frac: number; cy: number }> = {
  '🥬': { frac: 0.84, cy: 0.5 },
  '🍽️': { frac: 0.62, cy: 0.5 },
  '🛒': { frac: 0.65, cy: 0.38 },
};

const FittedEmoji: React.FC<{ emoji: string }> = ({ emoji }) => {
  const fit = EMOJI_FIT[emoji] ?? { frac: 0.7, cy: 0.5 };
  const size = Math.round(EMOJI_CONTENT / fit.frac);
  const translateY = Math.round((0.5 - fit.cy) * size);
  return <HoloEmoji emoji={emoji} size={size} style={{ transform: [{ translateY }] }} />;
};

/* ----------------------------------------------------------- 1 · Meet Holo */

export const IntroMeetHolo: React.FC = () => {
  const { t } = useTranslation();
  return (
    <View style={styles.fill} testID="onb-step-meet">
      <View style={styles.heroRegion}>
        <HoloOrb size={206} testID="onb-orb" />
      </View>
      <View style={styles.copyRegion}>
        <OnboardingHeader
          kicker={t('onboarding.intro.meet.kicker')}
          title={t('onboarding.intro.meet.title')}
          subtitle={t('onboarding.intro.meet.subtitle')}
        />
      </View>
    </View>
  );
};

/* ------------------------------------------------- 2 · Holo knows your kitchen */

interface PreviewCardProps {
  emoji: string;
  title: string;
  subtitle: string;
  rotate: string;
  accent?: boolean;
  trailing: React.ReactNode;
}

const PreviewCard: React.FC<PreviewCardProps> = ({ emoji, title, subtitle, rotate, accent, trailing }) => {
  const p = useOnboardingPalette();
  return (
    <View
      style={[
        styles.previewCard,
        {
          backgroundColor: accent ? p.selectedCard : p.card,
          borderColor: accent ? 'rgba(46, 197, 182, 0.6)' : p.cardBorder,
          transform: [{ rotate }],
        },
      ]}
    >
      <View style={[styles.previewEmoji, { backgroundColor: p.iconTile, borderColor: p.iconTileBorder }]}>
        <FittedEmoji emoji={emoji} />
      </View>
      <View style={styles.previewCopy}>
        <FitText style={[onbType.rowTitle, { color: p.text }]} numberOfLines={2}>
          {title}
        </FitText>
        <Text style={[onbType.rowSubtitle, { color: p.muted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {trailing}
      {accent ? (
        <View style={styles.holoBadge} pointerEvents="none">
          <View style={styles.holoBadgeRing} />
          <View style={styles.holoBadgeDisc}>
            <HoloHologram size={24} interactive={false} intensity={0.5} />
          </View>
        </View>
      ) : null}
    </View>
  );
};

export const IntroKnowsKitchen: React.FC = () => {
  const { t } = useTranslation();
  const p = useOnboardingPalette();
  return (
    <View style={styles.fill} testID="onb-step-kitchen">
      <View style={styles.heroRegion}>
        <View style={styles.previewStack}>
          <PreviewCard
            emoji="🥬"
            title={t('onboarding.intro.kitchen.card1Title')}
            subtitle={t('onboarding.intro.kitchen.card1Subtitle')}
            rotate="-3deg"
            trailing={
              <View style={[styles.pill, { backgroundColor: p.softButton }]}>
                <Text style={[onbType.chip, styles.pillText, { color: p.text }]}>{t('onboarding.intro.kitchen.card1Action')}</Text>
              </View>
            }
          />
          <PreviewCard
            emoji="🍽️"
            title={t('onboarding.intro.kitchen.card2Title')}
            subtitle={t('onboarding.intro.kitchen.card2Subtitle')}
            rotate="2deg"
            accent
            trailing={
              <View style={[styles.pill, { backgroundColor: ONB_TURQUOISE }]}>
                <Text style={[onbType.chip, styles.pillText, { color: ONB_ON_TURQUOISE }]}>{t('onboarding.intro.kitchen.card2Action')}</Text>
              </View>
            }
          />
          <PreviewCard
            emoji="🛒"
            title={t('onboarding.intro.kitchen.card3Title')}
            subtitle={t('onboarding.intro.kitchen.card3Subtitle')}
            rotate="-2deg"
            trailing={<Ionicons name="chevron-forward" size={16} color={ONB_TURQUOISE} />}
          />
        </View>
      </View>
      <View style={styles.copyRegion}>
        <OnboardingHeader title={t('onboarding.intro.kitchen.title')} subtitle={t('onboarding.intro.kitchen.subtitle')} />
      </View>
    </View>
  );
};

/* ------------------------------------------------------ 3 · What Holo does */

const NOT_JUST_ROWS = [
  { id: 'storage', icon: 'cube-outline' },
  { id: 'recipes', icon: 'restaurant-outline' },
  { id: 'savings', icon: 'logo-euro' },
  { id: 'family', icon: 'people-outline' },
] as const;

export const IntroNotJust: React.FC = () => {
  const { t } = useTranslation();
  const p = useOnboardingPalette();
  return (
    <View style={styles.fill} testID="onb-step-does">
      <OnboardingHeader
        kicker={t('onboarding.intro.does.kicker')}
        title={t('onboarding.intro.does.title')}
        style={styles.doesHeader}
      />
      <View style={[styles.doesCard, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
        {NOT_JUST_ROWS.map((row, i) => (
          <View key={row.id}>
            {i > 0 ? <View style={[styles.divider, { backgroundColor: p.divider }]} /> : null}
            <View style={styles.doesRow}>
              <IconTile icon={row.icon} />
              <View style={styles.doesCopy}>
                <Text style={[onbType.sectionLabel, { color: p.muted }]}>
                  {t(`onboarding.intro.does.${row.id}.label`).toUpperCase()}
                </Text>
                <Text style={[onbType.rowTitle, styles.doesText, { color: p.text }]}>{t(`onboarding.intro.does.${row.id}.text`)}</Text>
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};

/* ------------------------------------------------------------------ styles */

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  heroRegion: {
    flex: 1.4,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  copyRegion: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  previewStack: {
    gap: 22,
    paddingHorizontal: spacing.lg,
  },
  previewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: spacing.base,
    minHeight: 78,
  },
  previewEmoji: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  previewCopy: {
    flex: 1,
    gap: 2,
  },
  pill: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.sm,
  },
  pillText: {
    fontWeight: '600',
    fontSize: 14,
  },
  holoBadge: {
    position: 'absolute',
    top: -20,
    right: 14,
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holoBadgeRing: {
    position: 'absolute',
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: ONB_ORB_RING,
  },
  holoBadgeDisc: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ONB_ORB_FILL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doesHeader: {
    paddingTop: spacing['3xl'],
    marginBottom: spacing['2xl'],
  },
  doesCard: {
    marginHorizontal: spacing.lg,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  doesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.base,
  },
  doesCopy: {
    flex: 1,
    marginLeft: spacing.base,
    gap: 4,
  },
  doesText: {
    fontSize: 17,
    lineHeight: 22,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
});
