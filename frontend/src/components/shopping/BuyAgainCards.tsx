/**
 * Buy again blocks (references `shopping/buyagain-04-empty.jpg`,
 * `buyagain-05-added.jpg`, `00-new-buyagain.jpg`): Holo banner, a section of
 * usuals, one usual row, the learning card and the last-shop card. The screen
 * owns every action and every string; these only lay them out.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';

function useTint() {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  return {
    colors,
    isLight,
    tileBg: isLight ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)',
    tileBorder: isLight ? 'rgba(50, 192, 181, 0.22)' : 'rgba(64, 224, 208, 0.22)',
    softBg: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)',
  };
}

/** Small Holo in a ring, as on the banner and the undo toast. */
export const HoloBadge: React.FC<{ size?: number }> = ({ size = 32 }) => {
  const { colors } = useTint();
  return (
    <View style={[styles.badge, { width: size, height: size, borderRadius: size / 2, borderColor: colors.deepTurquoise }]}>
      <HoloHologram size={Math.round(size * 0.82)} intensity={0.7} interactive={false} animationState="idle" imageSource={require('@/assets/holo/holo_shopping.png')} />
    </View>
  );
};

export const BuyAgainBanner: React.FC<{ text: string; actionLabel?: string | null; onAction?: () => void; testID?: string }> = ({ text, actionLabel, onAction, testID = 'buyagain-banner' }) => {
  const { colors, isLight } = useTint();
  return (
    <View
      style={[styles.banner, { backgroundColor: isLight ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)', borderColor: isLight ? 'rgba(50, 192, 181, 0.30)' : 'rgba(64, 224, 208, 0.30)' }]}
      testID={testID}
    >
      <HoloBadge />
      <FitText style={[styles.bannerText, { color: colors.text }]} numberOfLines={2}>
        {text}
      </FitText>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} accessibilityRole="button" style={[styles.pill, { backgroundColor: colors.deepTurquoise }]} testID={`${testID}-action`}>
          <Text style={[styles.pillText, { color: colors.luxuryBlack }]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

export interface BuyAgainSectionCardProps {
  title: string;
  subline?: string | null;
  /** Turquoise pill on the right ("Add 3"). */
  action?: { label: string; onPress: () => void } | null;
  /** Quiet text on the right when there is no action ("All in list ✓", "5 items"). */
  note?: string | null;
  children: React.ReactNode;
  testID?: string;
}

export const BuyAgainSectionCard: React.FC<BuyAgainSectionCardProps> = ({ title, subline, action, note, children, testID }) => {
  const { colors } = useTint();
  return (
    <Card style={styles.card} padding={14}>
      <View testID={testID}>
        <View style={styles.sectionHead}>
          <View style={styles.flex}>
            <FitText style={[styles.sectionTitle, { color: colors.text }]} numberOfLines={1}>
              {title}
            </FitText>
            {subline ? <Text style={[styles.sectionSub, { color: colors.textTertiary }]}>{subline}</Text> : null}
          </View>
          {action ? (
            <TouchableOpacity onPress={action.onPress} accessibilityRole="button" style={[styles.pill, { backgroundColor: colors.deepTurquoise }]} testID={testID ? `${testID}-action` : undefined}>
              <Text style={[styles.pillText, { color: colors.luxuryBlack }]}>{action.label}</Text>
            </TouchableOpacity>
          ) : note ? (
            <Text style={[styles.note, { color: colors.textSecondary }]}>{note}</Text>
          ) : null}
        </View>
        {children}
      </View>
    </Card>
  );
};

export interface BuyAgainRowProps {
  id: string;
  title: string;
  emoji: string;
  /** Amber part ("runs out Fri", "due now"); null when the item is in the list or later. */
  urgent?: string | null;
  /** Quiet part ("in list · every 5 days", "in 4 days · every 8 days"). */
  detail: string;
  priceLabel?: string | null;
  inList: boolean;
  onAdd: () => void;
  onPress: () => void;
  showDivider: boolean;
  addLabel: string;
  /** "Thrown away 3× this month · Buy 4" (14 Dec 2026): one quiet line under the row. */
  tip?: { text: string; actionLabel: string; onAction: () => void; dismissLabel: string; onDismiss: () => void } | null;
}

export const BuyAgainRow: React.FC<BuyAgainRowProps> = ({ id, title, emoji, urgent, detail, priceLabel, inList, onAdd, onPress, showDivider, addLabel, tip }) => {
  const { colors, tileBg, tileBorder, isLight } = useTint();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={title} style={styles.row} testID={`buyagain-row-${id}`}>
      <View style={[styles.tile, { backgroundColor: tileBg, borderColor: tileBorder }]}>
        <HoloEmoji emoji={emoji} name={title} size={22} />
      </View>
      <View style={[styles.rowMain, showDivider && [styles.divider, { borderColor: colors.divider }]]}>
        <View style={styles.flex}>
          <FitText style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
            {title}
          </FitText>
          <Text style={[styles.rowDetail, { color: colors.textTertiary }]} numberOfLines={1}>
            {urgent ? <Text style={{ color: colors.warning }}>{urgent}</Text> : null}
            {urgent ? ' · ' : ''}
            {detail}
          </Text>
          {tip ? (
            <View style={styles.tipRow} testID={`buyagain-row-${id}-less`}>
              <Text style={[styles.tipText, { color: colors.textSecondary }]} numberOfLines={2}>
                {tip.text}
              </Text>
              <TouchableOpacity onPress={tip.onAction} accessibilityRole="button" hitSlop={8} testID={`buyagain-row-${id}-less-action`}>
                <Text style={[styles.tipAction, { color: colors.deepTurquoise }]}>{tip.actionLabel}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={tip.onDismiss} accessibilityRole="button" accessibilityLabel={tip.dismissLabel} hitSlop={8} testID={`buyagain-row-${id}-less-dismiss`}>
                <Ionicons name="close" size={14} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
        {priceLabel ? <Text style={[styles.price, { color: colors.textSecondary }]}>{priceLabel}</Text> : null}
        {inList ? (
          <View style={[styles.round, styles.roundDone, { borderColor: isLight ? 'rgba(50, 192, 181, 0.45)' : 'rgba(64, 224, 208, 0.45)' }]} testID={`buyagain-row-${id}-inlist`}>
            <Ionicons name="checkmark" size={16} color={colors.mintTeal} />
          </View>
        ) : (
          <TouchableOpacity onPress={onAdd} hitSlop={6} accessibilityRole="button" accessibilityLabel={addLabel} style={[styles.round, { backgroundColor: colors.deepTurquoise }]} testID={`buyagain-row-${id}-add`}>
            <Ionicons name="add" size={20} color={colors.luxuryBlack} />
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
};

export interface LearningProgress {
  done: number;
  total: number;
  label: string;
}

/**
 * Under two shops: body + progress bars. Two or more shops but no usuals yet:
 * the one "still learning" line, no bars (Mariia, 9 Oct).
 */
export const BuyAgainLearningCard: React.FC<{ title: string; body: string; progress: LearningProgress | null }> = ({ title, body, progress }) => {
  const { colors, isLight } = useTint();
  return (
    <Card style={[styles.card, styles.learnCard, { borderColor: isLight ? 'rgba(50, 192, 181, 0.30)' : 'rgba(64, 224, 208, 0.30)' }]} padding={22}>
      <View style={styles.learn} testID="buyagain-learning">
        <View style={[styles.learnHolo, { borderColor: colors.deepTurquoise, shadowColor: colors.deepTurquoise }]}>
          <HoloHologram size={68} intensity={0.8} interactive={false} animationState="idle" />
        </View>
        <Text style={[styles.learnTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.learnBody, { color: colors.textSecondary }]}>{body}</Text>
        {progress ? (
          <>
            <View style={styles.progress}>
              {Array.from({ length: progress.total }, (_, i) => (
                <View key={i} style={[styles.progressSeg, { backgroundColor: i < progress.done ? colors.deepTurquoise : colors.divider }]} testID={`buyagain-progress-${i}-${i < progress.done ? 'on' : 'off'}`} />
              ))}
            </View>
            <Text style={[styles.progressLabel, { color: colors.textTertiary }]}>{progress.label}</Text>
          </>
        ) : null}
      </View>
    </Card>
  );
};

export interface TripChip {
  key: string;
  label: string;
  selected?: boolean;
}

export interface LastShopCardProps {
  dateLabel: string;
  metaLabel: string;
  totalLabel?: string | null;
  expanded: boolean;
  onToggle: () => void;
  chips: TripChip[];
  choosing: boolean;
  onChipPress: (key: string) => void;
  moreLabel?: string | null;
  onMore?: () => void;
  primaryLabel: string;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  secondaryLabel: string;
  onSecondary: () => void;
  chipAddLabel: string;
}

export const LastShopCard: React.FC<LastShopCardProps> = ({
  dateLabel,
  metaLabel,
  totalLabel,
  expanded,
  onToggle,
  chips,
  choosing,
  onChipPress,
  moreLabel,
  onMore,
  primaryLabel,
  onPrimary,
  primaryDisabled = false,
  secondaryLabel,
  onSecondary,
  chipAddLabel,
}) => {
  const { colors, tileBg, tileBorder, softBg } = useTint();
  return (
    <Card style={styles.card} padding={14}>
      <View testID="buyagain-trip">
        <TouchableOpacity onPress={onToggle} activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ expanded }} style={styles.tripHead} testID="buyagain-trip-toggle">
          <View style={[styles.tile, { backgroundColor: tileBg, borderColor: tileBorder }]}>
            <Ionicons name="receipt-outline" size={20} color={colors.mintTeal} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.tripTitle, { color: colors.text }]} numberOfLines={1}>
              {dateLabel}
            </Text>
            <Text style={[styles.sectionSub, { color: colors.textTertiary }]}>{metaLabel}</Text>
          </View>
          {totalLabel ? <Text style={[styles.tripTotal, { color: colors.text }]}>{totalLabel}</Text> : null}
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textTertiary} style={styles.chevron} />
        </TouchableOpacity>
        {expanded ? (
          <>
            {chips.length > 0 || moreLabel ? (
              <View style={styles.chips}>
                {chips.map((c) => (
                  <TouchableOpacity
                    key={c.key}
                    onPress={() => onChipPress(c.key)}
                    accessibilityRole={choosing ? 'checkbox' : 'button'}
                    accessibilityState={choosing ? { checked: !!c.selected } : undefined}
                    accessibilityLabel={choosing ? c.label : `${chipAddLabel} ${c.label}`}
                    style={[styles.chip, { backgroundColor: softBg, borderColor: c.selected ? colors.deepTurquoise : colors.cardBorder }]}
                    testID={`buyagain-chip-${c.key}`}
                  >
                    <Text style={[styles.chipText, { color: colors.text }]} numberOfLines={1}>
                      {c.label}
                    </Text>
                    {choosing ? (
                      c.selected ? <Ionicons name="checkmark" size={13} color={colors.deepTurquoise} style={styles.chipGlyph} /> : null
                    ) : (
                      <Text style={[styles.chipPlus, { color: colors.deepTurquoise }]}>+</Text>
                    )}
                  </TouchableOpacity>
                ))}
                {moreLabel && onMore ? (
                  <TouchableOpacity onPress={onMore} accessibilityRole="button" style={[styles.chip, { backgroundColor: 'transparent', borderColor: colors.cardBorder }]} testID="buyagain-chip-more">
                    <Text style={[styles.chipText, { color: colors.textSecondary }]}>{moreLabel}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
            <View style={styles.tripButtons}>
              <TouchableOpacity
                onPress={onPrimary}
                disabled={primaryDisabled}
                accessibilityRole="button"
                accessibilityState={{ disabled: primaryDisabled }}
                style={[styles.tripButton, { backgroundColor: colors.deepTurquoise, opacity: primaryDisabled ? 0.5 : 1 }]}
                testID="buyagain-trip-primary"
              >
                <Text style={[styles.tripButtonText, { color: colors.luxuryBlack }]} numberOfLines={1}>
                  {primaryLabel}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onSecondary} accessibilityRole="button" style={[styles.tripButton, styles.tripButtonGhost, { backgroundColor: softBg, borderColor: colors.cardBorder }]} testID="buyagain-trip-secondary">
                <Text style={[styles.tripButtonText, styles.ghostText, { color: colors.text }]} numberOfLines={1}>
                  {secondaryLabel}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}
      </View>
    </Card>
  );
};

// Sizes measured on the buyagain-03/04/05 references (393 pt wide).
const styles = StyleSheet.create({
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 4 },
  tipText: { ...textStyles.caption, flexShrink: 1 },
  tipAction: { ...textStyles.caption, fontWeight: '600' },
  flex: { flex: 1 },
  card: { marginBottom: spacing.md },
  badge: { borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(50, 192, 181, 0.22)', overflow: 'hidden' },
  banner: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, paddingVertical: 10, paddingLeft: 10, paddingRight: 12, marginBottom: spacing.md },
  bannerText: { flex: 1, fontSize: 14, lineHeight: 19, marginHorizontal: spacing.md },
  pill: { height: 30, borderRadius: borderRadius.round, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', marginLeft: spacing.sm },
  pillText: { ...textStyles.action },
  sectionHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  sectionTitle: { ...textStyles.cardTitle },
  sectionSub: { ...textStyles.caption, marginTop: 1 },
  note: { ...textStyles.caption, marginLeft: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center' },
  tile: { width: 38, height: 38, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 58, paddingVertical: spacing.sm },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth },
  rowTitle: { ...textStyles.cardTitle, fontWeight: '500' },
  rowDetail: { ...textStyles.caption, marginTop: 2 },
  price: { fontSize: 13, lineHeight: 18, marginHorizontal: spacing.md },
  round: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  roundDone: { borderWidth: 1.5 },
  learnCard: { borderWidth: 1 },
  learn: { alignItems: 'center' },
  learnHolo: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(50, 192, 181, 0.22)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 14,
    marginBottom: spacing.base,
  },
  learnTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700', textAlign: 'center' },
  learnBody: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: spacing.xs, paddingHorizontal: spacing.sm },
  progress: { flexDirection: 'row', gap: 6, marginTop: spacing.base },
  progressSeg: { width: 44, height: 4, borderRadius: 2 },
  progressLabel: { fontSize: 12, lineHeight: 16, marginTop: spacing.sm },
  tripHead: { flexDirection: 'row', alignItems: 'center' },
  tripTitle: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  tripTotal: { fontSize: 16, lineHeight: 21, fontWeight: '700', marginLeft: spacing.sm },
  chevron: { marginLeft: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.md },
  chip: { height: 30, borderRadius: borderRadius.round, borderWidth: 1, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', maxWidth: '100%' },
  chipText: { fontSize: 13, lineHeight: 17, flexShrink: 1 },
  chipPlus: { fontSize: 14, fontWeight: '600', marginLeft: 6 },
  chipGlyph: { marginLeft: 6 },
  tripButtons: { flexDirection: 'row', gap: 8, marginTop: spacing.md },
  tripButton: { flex: 1, height: 38, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  tripButtonGhost: { borderWidth: 1 },
  tripButtonText: { ...textStyles.action },
  ghostText: { fontWeight: '600' },
});
