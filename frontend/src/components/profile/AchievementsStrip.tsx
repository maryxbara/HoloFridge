/**
 * "ACHIEVEMENTS · 6 OF 24 — See all ›" and four medals (reference
 * `docs/mockups/profile/profile-tabs-01-progress.jpg`). Earned medals first,
 * then the nearest locked ones with a dashed rim.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BadgeMedal } from '@/components/achievements/BadgeMedal';
import { GroupEyebrow } from '@/components/profile/ProfileGroup';
import { spacing } from '@/theme';
import { RARITY_RIM } from '@/achievements/catalog';
import { earnedCount, profileStrip, type BadgeView } from '@/achievements/progress';
import { useBadgeCopy } from '@/achievements/copy';
import { TourAnchor } from '@/features/tour/TourAnchor';

export interface AchievementsStripProps {
  /** ISO 4217 code the savings badges are measured in. */
  currency: string;
  views: readonly BadgeView[];
  onSeeAll: () => void;
  onBadge: (view: BadgeView) => void;
  /** Guided-tour target id; renders a TourAnchor over the strip. */
  tourAnchorId?: string;
}

export const AchievementsStrip: React.FC<AchievementsStripProps> = ({ views, currency, onSeeAll, onBadge, tourAnchorId }) => {
  const copy = useBadgeCopy(currency);
  const { t } = useTranslation();
  const { earned, total } = earnedCount(views);
  const strip = profileStrip(views);
  return (
    <View style={styles.wrap} testID="achievements-strip">
      <GroupEyebrow label={t('achievementsV2.strip.eyebrow', { earned, total })} link={t('achievementsV2.strip.see_all')} onLink={onSeeAll} testID="achievements-strip-eyebrow" />
      <View style={styles.row}>
        {strip.map((v) => (
          <BadgeMedal
            key={v.badge.key}
            size={64}
            icon={v.badge.icon}
            rim={RARITY_RIM[v.badge.rarity]}
            earned={v.earned}
            hidden={v.hidden}
            label={copy(v.badge, 'title')}
            onPress={() => onBadge(v)}
            style={styles.medal}
            testID={`achievements-strip-${v.badge.key}`}
          />
        ))}
      </View>
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.xl },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  medal: { flex: 1 },
});
