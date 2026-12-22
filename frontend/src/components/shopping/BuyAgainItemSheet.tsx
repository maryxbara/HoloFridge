/**
 * One usual, opened from its row (reference `shopping/buyagain-03-item-detail.jpg`):
 * when it runs out, the last 30 days of purchases, est. price / last bought /
 * usual size, then Add to list and Not a usual. Read-only; the screen runs
 * both actions.
 */

import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing } from '@/theme';

export interface BuyAgainSheetTile {
  value: string;
  label: string;
}

export interface BuyAgainItemSheetProps {
  visible: boolean;
  title: string;
  emoji: string;
  runsOut: string;
  priceLabel?: string | null;
  timelineTitle: string;
  cadenceText: string;
  /** One slot per day, oldest first; true on purchase days. */
  slots: boolean[];
  startLabel: string;
  endLabel: string;
  tiles: BuyAgainSheetTile[];
  addLabel: string;
  inList: boolean;
  onAdd: () => void;
  notUsualLabel: string;
  onNotUsual: () => void;
  footer: string;
  closeLabel: string;
  onClose: () => void;
}

export const BuyAgainItemSheet: React.FC<BuyAgainItemSheetProps> = ({
  visible,
  title,
  emoji,
  runsOut,
  priceLabel,
  timelineTitle,
  cadenceText,
  slots,
  startLabel,
  endLabel,
  tiles,
  addLabel,
  inList,
  onAdd,
  notUsualLabel,
  onNotUsual,
  footer,
  closeLabel,
  onClose,
}) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  if (!visible) return null;
  const softBg = isLight ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.05)';
  const dot = isLight ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.18)';

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityLabel={closeLabel} testID="buyagain-sheet-backdrop" />
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]} testID="buyagain-sheet">
          <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
          <View style={styles.head}>
            <View style={[styles.tile, { backgroundColor: isLight ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)', borderColor: isLight ? 'rgba(50, 192, 181, 0.22)' : 'rgba(64, 224, 208, 0.22)' }]}>
              <HoloEmoji emoji={emoji} name={title} size={28} />
            </View>
            <View style={styles.headText}>
              <FitText style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                {title}
              </FitText>
              <Text style={[styles.runsOut, { color: colors.warning }]}>{runsOut}</Text>
            </View>
            {priceLabel ? <Text style={[styles.price, { color: colors.text }]}>{priceLabel}</Text> : null}
          </View>

          <View style={[styles.timeline, { backgroundColor: softBg, borderColor: colors.cardBorder }]} testID="buyagain-sheet-timeline">
            <View style={styles.timelineHead}>
              <Text style={[styles.timelineTitle, { color: colors.text }]}>{timelineTitle}</Text>
              <Text style={[styles.timelineCadence, { color: colors.textSecondary }]}>{cadenceText}</Text>
            </View>
            <View style={styles.strip}>
              {slots.map((on, i) => (
                <View key={i} style={styles.slot}>
                  {on ? <View style={[styles.bar, { backgroundColor: colors.deepTurquoise }]} testID="buyagain-sheet-bar" /> : <View style={[styles.dot, { backgroundColor: dot }]} />}
                </View>
              ))}
            </View>
            <View style={styles.timelineFoot}>
              <Text style={[styles.foot, { color: colors.textTertiary }]}>{startLabel}</Text>
              <Text style={[styles.foot, { color: colors.textTertiary }]}>{endLabel}</Text>
            </View>
          </View>

          <View style={styles.tiles}>
            {tiles.map((tile) => (
              <View key={tile.label} style={[styles.statTile, { backgroundColor: softBg, borderColor: colors.cardBorder }]}>
                <Text style={[styles.statValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
                  {tile.value}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textTertiary }]} numberOfLines={1}>
                  {tile.label}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.buttons}>
            <TouchableOpacity
              onPress={onAdd}
              disabled={inList}
              accessibilityRole="button"
              accessibilityState={{ disabled: inList }}
              style={[styles.primary, inList ? { backgroundColor: 'transparent', borderColor: colors.cardBorder, borderWidth: 1 } : { backgroundColor: colors.deepTurquoise }]}
              testID="buyagain-sheet-add"
            >
              <Text style={[styles.primaryText, { color: inList ? colors.textSecondary : colors.luxuryBlack }]}>{addLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onNotUsual} accessibilityRole="button" style={[styles.secondary, { backgroundColor: softBg, borderColor: colors.cardBorder }]} testID="buyagain-sheet-not-usual">
              <Text style={[styles.secondaryText, { color: colors.text }]} numberOfLines={1}>
                {notUsualLabel}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.footer, { color: colors.textTertiary }]}>{footer}</Text>
        </View>
      </View>
    </Modal>
  );
};

// Sizes measured on the buyagain-03 reference (393 pt wide).
const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: spacing.sm,
    paddingBottom: spacing['2xl'],
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: borderRadius.round, opacity: 0.4, marginBottom: spacing.base },
  head: { flexDirection: 'row', alignItems: 'center' },
  tile: { width: 52, height: 52, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: spacing.base },
  headText: { flex: 1 },
  title: { fontSize: 20, lineHeight: 25, fontWeight: '700' },
  runsOut: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  price: { fontSize: 18, lineHeight: 23, fontWeight: '700', marginLeft: spacing.sm },
  timeline: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10, marginTop: spacing.base },
  timelineHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timelineTitle: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  timelineCadence: { fontSize: 13, lineHeight: 18 },
  strip: { flexDirection: 'row', alignItems: 'center', height: 26, marginTop: spacing.sm },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 4, height: 4, borderRadius: 2 },
  bar: { width: 7, height: 22, borderRadius: 3 },
  timelineFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  foot: { fontSize: 11, lineHeight: 14 },
  tiles: { flexDirection: 'row', gap: 8, marginTop: spacing.md },
  statTile: { flex: 1, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
  statValue: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  statLabel: { fontSize: 10, lineHeight: 13, letterSpacing: 1, textTransform: 'uppercase', marginTop: 2 },
  buttons: { flexDirection: 'row', gap: 8, marginTop: spacing.base },
  primary: { flex: 1.45, height: 46, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '700' },
  secondary: { flex: 1, height: 46, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  secondaryText: { fontSize: 15, fontWeight: '600' },
  footer: { fontSize: 12, lineHeight: 16, textAlign: 'center', marginTop: spacing.md },
});
