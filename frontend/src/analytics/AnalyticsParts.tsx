/**
 * The pieces the Analytics widget, page, details and report share (mockups
 * `docs/screens/redesign/analytics`, 12 Oct): stat tiles, a product icon
 * through the shared resolver, the bar chart (tap a bar for "Day · kcal ·
 * meals", dashed target line), the this-vs-last chart, the ▲▼ change, the
 * Holo note row and the page's Holo summary. Only the summary's Holo moves,
 * and stands still under Reduce Motion or off screen.
 */

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { topicHoloImage } from '@/holo/topics';

/** Analytics' Holo (12 Oct): the Budget one, as on its topic chat and the Home widget. */
/** Above-goal bars and the goal line (board A3, 18 Nov 2026). */
const GOAL_GOLD = '#D9C08A';

export const HOLO_ANALYTICS = topicHoloImage('budget');
import { GlowBubble } from '@/components/holo/GlowBubble';
import { BubbleFrame, bubbleKitStyles } from '@/components/holo/HoloBubbleKit';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { borderRadius, spacing, textStyles } from '@/theme';

/* ------------------------------------------------------------ stat tiles */

export interface Tile {
  key: string;
  label: string;
  value: string;
  tone?: 'default' | 'wasted' | 'saved';
  onPress?: () => void;
}

export const StatTiles: React.FC<{ tiles: readonly Tile[]; testID?: string }> = ({ tiles, testID }) => {
  const colors = useTheme().colors;
  const toneColor = (tone: Tile['tone'], value: string) => {
    if (value === '—') return colors.textTertiary;
    if (tone === 'wasted') return colors.critical;
    if (tone === 'saved') return colors.deepTurquoise;
    return colors.text;
  };
  return (
    <View style={styles.tiles} testID={testID}>
      {tiles.map((tile, i) => {
        // Lux (18 Nov 2026, board W/A1): no boxes — thin figures split by hairlines.
        const style = [styles.tile, i > 0 && [styles.tileGap, { borderLeftColor: colors.cardBorder }]];
        const tileTestID = testID ? `${testID}-${tile.key}` : undefined;
        const content = (
          <>
            <Text style={[styles.tileValue, { color: toneColor(tile.tone, tile.value) }]} numberOfLines={1} adjustsFontSizeToFit>
              {tile.value}
            </Text>
            <Text style={[styles.tileLabel, { color: colors.textTertiary }]} numberOfLines={1} adjustsFontSizeToFit>
              {tile.label}
            </Text>
          </>
        );
        return tile.onPress ? (
          <TouchableOpacity key={tile.key} style={style} onPress={tile.onPress} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`${tile.label}, ${tile.value}`} testID={tileTestID}>
            {content}
          </TouchableOpacity>
        ) : (
          <View key={tile.key} style={style} testID={tileTestID}>
            {content}
          </View>
        );
      })}
    </View>
  );
};

const RING = 92;
/** "17% used in time": a thin teal ring with the share inside, glowing softly. */
export const UsedRing: React.FC<{ pct: number; label?: string; testID?: string }> = ({ pct, label, testID }) => {
  const colors = useTheme().colors;
  const r = (RING - 6) / 2;
  const c = 2 * Math.PI * r;
  const share = Math.max(0, Math.min(100, pct)) / 100;
  return (
    <View style={[styles.ring, { shadowColor: colors.deepTurquoise }]} testID={testID}>
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
        <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={colors.divider} strokeWidth={4} fill="none" />
        <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={colors.deepTurquoise} strokeWidth={4} fill="none" strokeLinecap="round" strokeDasharray={`${c * Math.max(0.01, share)} ${c}`} transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
      </Svg>
      <Text style={[styles.ringPct, { color: colors.text }]}>{Math.round(pct)}%</Text>
      {label ? <Text style={[styles.ringLabel, { color: colors.textTertiary }]} numberOfLines={1}>{label}</Text> : null}
    </View>
  );
};

/* ---------------------------------------------------------- product icon */

/** The app's product picture for a name — a Holo asset or an emoji, never a raw key or "?". */
export const ProductIcon: React.FC<{ name: string; size?: number }> = ({ name, size = 22 }) => {
  const resolved = resolveProductEmoji(name);
  return resolved.startsWith('emoji_') ? <HoloEmoji id={resolved} size={size} /> : <HoloEmoji emoji={resolved} name={name} size={size} />;
};

/** The rounded box a product icon sits in on the page and details rows. */
export const ProductIconBox: React.FC<{ name: string }> = ({ name }) => {
  const colors = useTheme().colors;
  return (
    <View style={[styles.iconBox, { backgroundColor: colors.scheme === 'light' ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.06)', borderColor: colors.cardBorder }]}>
      <ProductIcon name={name} />
    </View>
  );
};

/**
 * A product as a small card: the picture in a 48 pt box, the name, one meta line
 * (the Meal plan slot). Analytics widget Shopping tab.
 */
export const ProductCard: React.FC<{ name: string; title: string; meta?: string | null; testID?: string }> = ({ name, title, meta, testID }) => {
  const colors = useTheme().colors;
  return (
    <View style={[styles.productCard, { borderColor: colors.cardBorder }]} testID={testID}>
      <View style={[styles.productCardBox, { backgroundColor: colors.surface }]}>
        <ProductIcon name={name} size={32} />
      </View>
      <Text style={[styles.productCardTitle, { color: colors.text }]} numberOfLines={1}>
        {title}
      </Text>
      {meta ? (
        <Text style={[styles.productCardMeta, { color: colors.textTertiary }]} numberOfLines={1}>
          {meta}
        </Text>
      ) : null}
    </View>
  );
};

/* --------------------------------------------------------------- change */

/** "▲ 12%" / "▼ 120" / "same"; nothing when there is nothing to compare. */
export const Change: React.FC<{ change: number | null; suffix?: string; sameLabel: string; testID?: string }> = ({ change, suffix = '', sameLabel, testID }) => {
  const colors = useTheme().colors;
  if (change == null) return null;
  const text = change === 0 ? sameLabel : `${change > 0 ? '▲' : '▼'} ${Math.abs(Math.round(change))}${suffix}`;
  return (
    <Text style={[styles.change, { color: change === 0 ? colors.textTertiary : colors.deepTurquoise }]} numberOfLines={1} testID={testID}>
      {text}
    </Text>
  );
};

/* ------------------------------------------------------------ bar chart */

export interface ChartBar {
  value: number;
  label: string;
  /** Logged / counted; an empty bar draws as a thin track. */
  present?: boolean;
}

export interface BarChartProps {
  bars: readonly ChartBar[];
  height?: number;
  /** Dashed line at this value (kcal target). */
  target?: number | null;
  /** Tap a bar: highlights it and shows `tooltip(i)` above the chart. */
  tooltip?: (index: number) => string;
  selected?: number | null;
  onSelect?: (index: number | null) => void;
  testID?: string;
}

export const BarChart: React.FC<BarChartProps> = ({ bars, height = 64, target, tooltip, selected = null, onSelect, testID }) => {
  const colors = useTheme().colors;
  const [width, setWidth] = useState(0);
  const max = Math.max(1, target ?? 0, ...bars.map((b) => b.value));
  const interactive = !!tooltip && !!onSelect;
  const dim = interactive && selected != null;
  const targetY = target ? height - (target / max) * height : null;
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const tip = interactive && selected != null && tooltip ? tooltip(selected) : null;
  const tipAlign = selected == null ? 'center' : selected === 0 ? 'flex-start' : selected === bars.length - 1 ? 'flex-end' : 'center';

  return (
    <View testID={testID}>
      {interactive ? (
        <View style={[styles.tipRow, { justifyContent: tipAlign }]}>
          {tip ? (
            <View style={[styles.tip, { backgroundColor: colors.text }]} testID={testID ? `${testID}-tip` : undefined}>
              <Text style={[styles.tipText, { color: colors.background }]} numberOfLines={1}>
                {tip}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={[styles.plot, { height }]} onLayout={onLayout}>
        {targetY != null && width > 0 ? (
          <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none" testID={testID ? `${testID}-target` : undefined}>
            <Line x1={0} x2={width} y1={Math.max(1, targetY)} y2={Math.max(1, targetY)} stroke={GOAL_GOLD} strokeOpacity={0.7} strokeWidth={1} strokeDasharray="4 4" />
          </Svg>
        ) : null}
        {bars.map((b, i) => {
          const on = selected === i;
          const filled = b.present !== false && b.value > 0;
          const h = filled ? Math.max(6, (b.value / max) * height) : 4;
          const bar = (
            <View
              style={[
                styles.bar,
                { height: h, backgroundColor: filled ? (target && b.value > target ? GOAL_GOLD : colors.deepTurquoise) : colors.divider, opacity: filled && dim && !on ? 0.45 : 1 },
                on && filled && { shadowColor: colors.deepTurquoise, shadowOpacity: 0.55, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
              ]}
              testID={testID ? `${testID}-bar-${i}` : undefined}
            />
          );
          return interactive ? (
            <TouchableOpacity
              key={`${b.label}-${i}`}
              style={styles.col}
              activeOpacity={0.8}
              onPress={() => onSelect?.(on ? null : i)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tooltip ? tooltip(i) : b.label}
              testID={testID ? `${testID}-col-${i}` : undefined}
            >
              {bar}
            </TouchableOpacity>
          ) : (
            <View key={`${b.label}-${i}`} style={styles.col}>
              {bar}
            </View>
          );
        })}
      </View>
      <View style={styles.labels}>
        {bars.map((b, i) => (
          <Text key={`${b.label}-${i}`} style={[styles.label, { color: selected === i ? colors.text : colors.textTertiary }]} numberOfLines={1}>
            {b.label}
          </Text>
        ))}
      </View>
    </View>
  );
};

/** This period (filled) against the one before (dashed outline), one pair per bar. */
export const CompareChart: React.FC<{ current: readonly number[]; previous: readonly number[]; thisLabel: string; lastLabel: string; height?: number; testID?: string }> = ({ current, previous, thisLabel, lastLabel, height = 64, testID }) => {
  const colors = useTheme().colors;
  const max = Math.max(1, ...current, ...previous);
  const n = Math.max(current.length, previous.length);
  return (
    <View testID={testID}>
      <View style={[styles.plot, { height }]}>
        {Array.from({ length: n }, (_, i) => {
          const cur = current[i] ?? 0;
          const prev = previous[i] ?? 0;
          return (
            <View key={i} style={styles.col}>
              {prev > 0 ? <View style={[styles.prevBar, { height: Math.max(6, (prev / max) * height), borderColor: colors.textTertiary }]} /> : null}
              <View style={[styles.bar, styles.curBar, { height: cur > 0 ? Math.max(6, (cur / max) * height) : 4, backgroundColor: cur > 0 ? colors.deepTurquoise : colors.divider }]} />
            </View>
          );
        })}
      </View>
      <View style={styles.legend}>
        <View style={[styles.legendSwatch, { backgroundColor: colors.deepTurquoise }]} />
        <Text style={[styles.legendText, { color: colors.textTertiary }]}>{thisLabel}</Text>
        <View style={[styles.legendSwatch, styles.legendDashed, { borderColor: colors.textTertiary }]} />
        <Text style={[styles.legendText, { color: colors.textTertiary }]}>{lastLabel}</Text>
      </View>
    </View>
  );
};

/* ------------------------------------------------------------- holo note */

/**
 * Holo's one line (details tip), in the look of Holo's suggestion bubbles
 * (Mariia, 12 Oct): the glass bubble, a tinted tile with the area's icon, the
 * area as the eyebrow, the sentence; a round arrow when it leads somewhere.
 */
export const HoloNote: React.FC<{
  text: string;
  eyebrow: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ text, eyebrow, icon, onPress, style, testID }) => {
  const colors = useTheme().colors;
  return (
    <GlowBubble onPress={onPress} accessibilityLabel={text} style={style} contentStyle={bubbleKitStyles.content} testID={testID}>
      <BubbleFrame
        tile={<Ionicons name={icon} size={17} color={colors.mintTeal} />}
        eyebrow={eyebrow}
        text={text}
        action={
          onPress ? (
            <View style={[bubbleKitStyles.roundAction, { backgroundColor: colors.deepTurquoise }]}>
              <Ionicons name="arrow-forward" size={16} color={colors.luxuryBlack} />
            </View>
          ) : undefined
        }
      />
    </GlowBubble>
  );
};

/**
 * The page's Holo summary, laid out like the chat's opening card (`OpeningCard`,
 * mockup `holochat-C-topic`): Holo on his glowing disc, a bold line, a quiet line.
 */
export const HoloSummary: React.FC<{ title: string; text: string; testID?: string; /** Board A1 (18 Nov 2026): "used in time" as a ring instead of Holo, when known. */ ringPct?: number | null; ringLabel?: string }> = ({ title, text, testID, ringPct, ringLabel }) => {
  const colors = useTheme().colors;
  const isFocused = useSafeIsFocused();
  const reduceMotion = useReduceMotion();
  return (
    <View style={styles.summary} testID={testID}>
      {ringPct != null ? (
        <UsedRing pct={ringPct} label={ringLabel} testID={testID ? `${testID}-ring` : undefined} />
      ) : (
        <HoloDisc size={64} imageSource={HOLO_ANALYTICS} animated={isFocused && !reduceMotion} glow testID={testID ? `${testID}-holo` : undefined} />
      )}
      <View style={styles.summaryText}>
        <Text style={[styles.summaryTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.summaryLine, { color: colors.textSecondary }]}>{text}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row' },
  tile: { flex: 1, paddingVertical: 4, paddingHorizontal: spacing.xs, alignItems: 'center' },
  tileGap: { borderLeftWidth: StyleSheet.hairlineWidth },
  // The Home widgets' number size (Fridge widget stats), on every Analytics screen.
  tileValue: { fontSize: 24, fontWeight: '600', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  tileLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 1.8, textTransform: 'uppercase', marginTop: 4, textAlign: 'center' },
  productCard: { flex: 1, borderWidth: 1, borderRadius: borderRadius.medium, padding: spacing.sm },
  productCardBox: { height: 48, borderRadius: borderRadius.small, alignItems: 'center', justifyContent: 'center' },
  productCardTitle: { ...textStyles.caption, fontWeight: '600', marginTop: spacing.xs },
  productCardMeta: { ...textStyles.micro, marginTop: 2 },
  iconBox: { width: 40, height: 40, borderRadius: borderRadius.small + 2, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  change: { ...textStyles.caption, fontWeight: '600' },
  tipRow: { flexDirection: 'row', height: 28, alignItems: 'center', marginBottom: spacing.xs },
  tip: { borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  tipText: { ...textStyles.caption, fontWeight: '600' },
  plot: { flexDirection: 'row', alignItems: 'flex-end' },
  col: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 3 },
  bar: { width: '100%', borderTopLeftRadius: 8, borderTopRightRadius: 8, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
  prevBar: { position: 'absolute', bottom: 0, left: 3, right: 3, borderWidth: 1, borderStyle: 'dashed', borderRadius: borderRadius.small },
  curBar: { width: '72%' },
  labels: { flexDirection: 'row', marginTop: spacing.xs },
  label: { ...textStyles.micro, flex: 1, textAlign: 'center' },
  legend: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  legendSwatch: { width: 8, height: 8, borderRadius: 2, marginRight: spacing.xs },
  legendDashed: { borderWidth: 1, borderStyle: 'dashed', marginLeft: spacing.md },
  legendText: { ...textStyles.micro },
  // The chat opening card's sizes (TopicOpening.tsx: 18 / 700 title, 14 quiet line).
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.25, shadowRadius: 14, shadowOffset: { width: 0, height: 0 } },
  ringPct: { fontSize: 24, fontWeight: '600', letterSpacing: -0.5 },
  ringLabel: { fontSize: 8.5, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase', marginTop: 1, maxWidth: 70, textAlign: 'center' },
  summaryText: { flex: 1, minWidth: 0 },
  summaryTitle: { fontSize: 18, fontWeight: '700', lineHeight: 24 },
  summaryLine: { fontSize: 14, lineHeight: 19, marginTop: 2 },
});

/**
 * Board A3 (18 Nov 2026): where the kcal came from — protein, carbs and fat as
 * three thin rings with the share inside, from the logged meals' grams
 * (4 / 4 / 9 kcal per gram, `macroShares`). The reference band under each
 * ring is the common guideline range (protein 10–35%, carbs 45–65%, fat 20–35%,
 * Dietary Guidelines for Americans); inside it the ring is teal, outside gold.
 */
export const MACRO_RANGES = { protein: [10, 35], carbs: [45, 65], fat: [20, 35] } as const;
export const MacroRings: React.FC<{ macros: { protein: number; carbs: number; fat: number }; labels: { protein: string; carbs: string; fat: string }; testID?: string }> = ({ macros, labels, testID }) => {
  const colors = useTheme().colors;
  const SIZE = 76;
  const W = 3;
  const r = (SIZE - W) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View style={macroStyles.row} testID={testID}>
      {(['protein', 'carbs', 'fat'] as const).map((k) => {
        const pct = Math.max(0, Math.min(100, macros[k]));
        const [lo, hi] = MACRO_RANGES[k];
        const inRange = pct >= lo && pct <= hi;
        const stroke = inRange ? colors.deepTurquoise : GOAL_GOLD;
        return (
          <View key={k} style={macroStyles.cell} testID={testID ? `${testID}-${k}` : undefined}>
            <View style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill}>
                <Circle cx={SIZE / 2} cy={SIZE / 2} r={r} stroke={colors.divider} strokeWidth={W} fill="none" />
                {pct > 0 ? <Circle cx={SIZE / 2} cy={SIZE / 2} r={r} stroke={stroke} strokeWidth={W} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} rotation={-90} origin={`${SIZE / 2}, ${SIZE / 2}`} /> : null}
              </Svg>
              <Text style={[macroStyles.pct, { color: colors.text }]}>{`${Math.round(pct)}%`}</Text>
            </View>
            <Text style={[macroStyles.label, { color: colors.textSecondary }]} numberOfLines={1}>
              {labels[k]}
            </Text>
            <Text style={[macroStyles.range, { color: colors.textTertiary }]} numberOfLines={1}>{`${lo}–${hi}%`}</Text>
          </View>
        );
      })}
    </View>
  );
};

const macroStyles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.lg },
  cell: { flex: 1, alignItems: 'center' },
  pct: { fontSize: 17, fontWeight: '600', letterSpacing: -0.3 },
  label: { fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', marginTop: spacing.sm },
  range: { fontSize: 11, marginTop: 2 },
});
