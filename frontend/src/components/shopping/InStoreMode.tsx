/**
 * In-store mode (reference `shopping/03-in-store.jpg`): header with exit and
 * Holo, a progress ring card, one aisle at a time, and the Not found / Done
 * shopping actions pinned to the bottom. A row marked Not found can carry
 * Holo's replacement card (reference `shop-06b-not-found-inline.jpg`). Pure
 * presentation; the screen owns the list, the aisle order and every action.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { GlowBubble, glowBubbleText } from '@/components/holo/GlowBubble';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing } from '@/theme';
import { BudgetRing } from './BudgetRing';

export const IN_STORE_ACTIONS_HEIGHT = 50;

export interface InStoreHeaderProps {
  kicker: string;
  title: string;
  exitA11y: string;
  onExit: () => void;
  holo: React.ReactNode;
  onLayout?: (height: number) => void;
}

export const InStoreHeader: React.FC<InStoreHeaderProps> = ({ kicker, title, exitA11y, onExit, holo, onLayout }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  return (
    <View style={styles.header} onLayout={onLayout ? (e) => onLayout(e.nativeEvent.layout.height) : undefined}>
      <TouchableOpacity
        onPress={onExit}
        style={[styles.exit, { backgroundColor: isLight ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.10)' }]}
        accessibilityRole="button"
        accessibilityLabel={exitA11y}
        hitSlop={6}
        testID="shopping-store-exit"
      >
        <Ionicons name="close" size={20} color={colors.text} />
      </TouchableOpacity>
      <View style={styles.headerText}>
        <Text style={[styles.kicker, { color: colors.mintTeal }]} numberOfLines={1}>
          {kicker.toUpperCase()}
        </Text>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <View style={styles.headerHolo}>{holo}</View>
    </View>
  );
};

export interface InStoreProgressCardProps {
  done: number;
  total: number;
  inCartLabel: string;
  /** "€22 so far"; without money (not Premium) the title is the count line instead. */
  title: string;
  subline: string | null;
}

export const InStoreProgressCard: React.FC<InStoreProgressCardProps> = ({ done, total, inCartLabel, title, subline }) => {
  const colors = useTheme().colors;
  return (
    <Card style={styles.card} padding={15}>
      <View style={styles.cardRow} testID="instore-progress">
        <BudgetRing share={total > 0 ? done / total : 0} label={`${done}/${total}`} sublabel={inCartLabel} />
        <View style={styles.cardBody}>
          <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {title}
          </Text>
          {subline ? (
            <Text style={[styles.cardSubline, { color: colors.textSecondary }]} numberOfLines={2}>
              {subline}
            </Text>
          ) : null}
        </View>
      </View>
    </Card>
  );
};

export interface InStoreSuggestOption {
  key: string;
  name: string;
  emoji: string;
  /** "Same shelf · use 70 g" or "In your fridge · 120 g". */
  detail: string;
  /** Formatted line price, or null without prices. */
  price: string | null;
}

/** Holo's replacements under a row marked Not found (reference `shop-06b-not-found-inline.jpg`). */
export interface InStoreSuggest {
  holo: React.ReactNode;
  /** One sentence from Holo; with no options it explains that instead. */
  line: string;
  options: InStoreSuggestOption[];
  useLabel: string;
  keepLabel: string;
  onUse: (key: string) => void;
  onKeep: () => void;
}

export interface InStoreRow {
  id: string;
  name: string;
  emoji: string;
  quantityLabel: string;
  inCart: boolean;
  /** Marked as not found on this trip; stays on the list. */
  notFound: boolean;
  note: string | null;
  /** Open replacement card for this row. */
  suggest?: InStoreSuggest | null;
}

export interface InStoreAisleProps {
  title: string;
  positionLabel: string;
  rows: InStoreRow[];
  onToggle: (id: string) => void;
  /** While picking the missing item, a row tap reports Not found instead of ticking it. */
  picking: boolean;
  pickHint: string;
  onPick: (id: string) => void;
  notFoundLabel: string;
  next: { label: string; skipLabel: string; onSkip: () => void } | null;
}

export const InStoreAisle: React.FC<InStoreAisleProps> = ({ title, positionLabel, rows, onToggle, picking, pickHint, onPick, notFoundLabel, next }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const tileBg = isLight ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)';
  const tileBorder = isLight ? 'rgba(50, 192, 181, 0.22)' : 'rgba(64, 224, 208, 0.22)';
  return (
    <View testID="instore-aisle">
      <View style={styles.aisleHeader}>
        <Text style={[styles.aisleTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.aislePosition, { color: colors.textTertiary }]}>{positionLabel}</Text>
      </View>
      {picking ? <Text style={[styles.pickHint, { color: colors.warning }]}>{pickHint}</Text> : null}
      {rows.map((row, index) => {
        const done = row.inCart;
        const bubble = row.suggest ? (
          <GlowBubble style={styles.suggestBubble} testID={`instore-suggest-${row.id}`}>
            <View style={styles.suggestLine}>
              <View style={styles.suggestHolo}>{row.suggest.holo}</View>
              <Text style={[styles.suggestLineText, { color: colors.text }]}>{row.suggest.line}</Text>
            </View>
            {row.suggest.options.map((opt, i) => (
              <View key={opt.key} style={[styles.suggestOption, { borderColor: colors.divider }]} testID={`instore-suggest-${row.id}-${opt.key}`}>
                <View style={[styles.suggestTile, { backgroundColor: tileBg, borderColor: tileBorder }]}>
                  <HoloEmoji emoji={opt.emoji} name={opt.name} size={20} />
                </View>
                <View style={styles.info}>
                  <Text style={[styles.suggestName, { color: colors.text }]} numberOfLines={1}>
                    {opt.name}
                  </Text>
                  <Text style={[styles.note, { color: colors.textTertiary }]} numberOfLines={1}>
                    {opt.detail}
                  </Text>
                </View>
                {opt.price ? (
                  <Text style={[styles.suggestPrice, { color: colors.textSecondary }]} numberOfLines={1}>
                    {opt.price}
                  </Text>
                ) : null}
                <TouchableOpacity
                  onPress={() => row.suggest!.onUse(opt.key)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`${row.suggest!.useLabel} ${opt.name}`}
                  style={[styles.usePill, i === 0 ? { backgroundColor: colors.deepTurquoise } : [styles.usePillOutline, { borderColor: colors.deepTurquoise }]]}
                  testID={`instore-use-${row.id}-${opt.key}`}
                >
                  <Text style={[styles.usePillText, { color: i === 0 ? '#FFFFFF' : colors.deepTurquoise }]}>{row.suggest!.useLabel}</Text>
                </TouchableOpacity>
              </View>
            ))}
            <TouchableOpacity onPress={row.suggest.onKeep} hitSlop={8} accessibilityRole="button" style={styles.suggestKeep} testID={`instore-keep-${row.id}`}>
              <Text style={[styles.skip, { color: colors.textSecondary }]}>{row.suggest.keepLabel}</Text>
            </TouchableOpacity>
          </GlowBubble>
        ) : null;
        return (
          <React.Fragment key={row.id}>
          <TouchableOpacity
            onPress={() => (picking ? onPick(row.id) : onToggle(row.id))}
            activeOpacity={0.7}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={row.name}
            style={[styles.row, !bubble && index < rows.length - 1 && [styles.divider, { borderColor: colors.divider }]]}
            testID={`instore-row-${row.id}`}
          >
            <View style={[styles.checkbox, { borderColor: done ? colors.deepTurquoise : colors.textTertiary, backgroundColor: done ? colors.deepTurquoise : 'transparent' }]}>
              {done ? <Ionicons name="checkmark" size={16} color={colors.luxuryBlack} /> : null}
            </View>
            <View style={[styles.tile, { backgroundColor: tileBg, borderColor: tileBorder, opacity: done ? 0.55 : 1 }]}>
              <HoloEmoji emoji={row.emoji} name={row.name} size={24} />
            </View>
            <View style={styles.info}>
              <Text
                style={[styles.name, { color: done ? colors.textTertiary : colors.text, textDecorationLine: done ? 'line-through' : 'none' }]}
                numberOfLines={2}
              >
                {row.name}
              </Text>
              {row.notFound ? (
                <Text style={[styles.note, { color: colors.warning }]} numberOfLines={1} testID={`instore-row-${row.id}-notfound`}>
                  {notFoundLabel}
                </Text>
              ) : row.note ? (
                <Text style={[styles.note, { color: colors.textTertiary }]} numberOfLines={1}>
                  {row.note}
                </Text>
              ) : null}
            </View>
            <Text style={[styles.qty, { color: colors.textSecondary }]} numberOfLines={1}>
              {row.quantityLabel}
            </Text>
          </TouchableOpacity>
          {bubble}
          </React.Fragment>
        );
      })}
      {next ? (
        <View style={[styles.nextRow, { borderColor: colors.divider }]}>
          <Text style={[styles.nextText, { color: colors.textSecondary }]} numberOfLines={1}>
            {next.label}
          </Text>
          <TouchableOpacity onPress={next.onSkip} hitSlop={8} accessibilityRole="button" testID="instore-skip">
            <Text style={[styles.skip, { color: colors.mintTeal }]}>{`${next.skipLabel} ›`}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

export interface InStoreActionsProps {
  bottom: number;
  notFoundLabel: string;
  doneLabel: string;
  picking: boolean;
  cancelLabel: string;
  onNotFound: () => void;
  onDone: () => void;
}

export const InStoreActions: React.FC<InStoreActionsProps> = ({ bottom, notFoundLabel, doneLabel, picking, cancelLabel, onNotFound, onDone }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  return (
    <View style={[styles.actions, { bottom }]} pointerEvents="box-none">
      <TouchableOpacity
        onPress={onNotFound}
        activeOpacity={0.8}
        accessibilityRole="button"
        // Solid (Mariia, 12 Oct): the rows scrolling under the bar made the translucent pill hard to read.
        style={[styles.secondary, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}
        testID="instore-notfound"
      >
        <Text style={[styles.secondaryText, { color: colors.text }]} numberOfLines={1}>
          {picking ? cancelLabel : notFoundLabel}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={onDone}
        activeOpacity={0.85}
        accessibilityRole="button"
        style={[styles.primary, { backgroundColor: colors.deepTurquoise }]}
        testID="instore-done"
      >
        <Text style={[styles.primaryText, { color: colors.luxuryBlack }]} numberOfLines={1}>
          {doneLabel}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

// Sizes measured on the 03 reference (393 pt wide).
const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  exit: { width: 38, height: 38, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, alignItems: 'center', marginHorizontal: spacing.sm },
  kicker: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 2.5 },
  title: { fontSize: 18, lineHeight: 23, fontWeight: '700', marginTop: 2 },
  headerHolo: { minWidth: 38, alignItems: 'flex-end' },
  card: { marginBottom: 22 },
  cardRow: { flexDirection: 'row', alignItems: 'center' },
  cardBody: { flex: 1, marginLeft: spacing.base },
  cardTitle: { fontSize: 19, lineHeight: 24, fontWeight: '700' },
  cardSubline: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  aisleHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: spacing.xs },
  aisleTitle: { fontSize: 20, lineHeight: 26, fontWeight: '700', flexShrink: 1, marginRight: spacing.sm },
  aislePosition: { fontSize: 13, lineHeight: 18 },
  pickHint: { fontSize: 13, lineHeight: 18, marginBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 72, paddingVertical: spacing.sm },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth },
  checkbox: { width: 28, height: 28, borderRadius: borderRadius.round, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  tile: { width: 44, height: 44, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: spacing.base },
  info: { flex: 1, marginRight: spacing.sm },
  name: { fontSize: 17, lineHeight: 22, fontWeight: '500' },
  note: { fontSize: 12, lineHeight: 16, marginTop: 2 },
  qty: { fontSize: 15, lineHeight: 20, flexShrink: 0 },
  nextRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
  nextText: { fontSize: 13, lineHeight: 18, flexShrink: 1, marginRight: spacing.sm },
  skip: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  // Not found (06b) as Holo's bubble under the marked row: the recipe "To Get"
  // bubble's glass, text and pills (RecipeDetail `swapBubble*`), so Holo speaks
  // the same way in both places.
  suggestBubble: { marginBottom: spacing.md },
  suggestLine: { flexDirection: 'row', alignItems: 'center' },
  suggestHolo: { width: 32, alignItems: 'center', marginRight: spacing.sm },
  suggestLineText: { ...glowBubbleText, fontSize: 14, lineHeight: 20, flex: 1 },
  suggestOption: { flexDirection: 'row', alignItems: 'center', minHeight: 52, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  suggestTile: { width: 36, height: 36, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm },
  suggestName: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  suggestPrice: { fontSize: 14, lineHeight: 18, marginRight: spacing.sm },
  usePill: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  usePillOutline: { borderWidth: 1.4 },
  usePillText: { fontSize: 14, fontWeight: '700' },
  suggestKeep: { alignSelf: 'flex-end', minHeight: 32, justifyContent: 'center', marginTop: spacing.xs },
  actions: { position: 'absolute', left: 18, right: 18, flexDirection: 'row', gap: 10 },
  secondary: { width: 128, height: IN_STORE_ACTIONS_HEIGHT, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontSize: 15, fontWeight: '600' },
  primary: { flex: 1, height: IN_STORE_ACTIONS_HEIGHT, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '700' },
});
