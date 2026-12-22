/**
 * "What's in your kitchen?" chips and title in Holo's lux style (27 Nov 2026, Mariia
 * approved mockup A/B): a Holo product icon in every chip, a hairline ring, a soft
 * teal tint and a check when picked; a two-line title with the second line in gold.
 * Shared by onboarding (SetupKitchen) and the fridge picker (QuickFridgeScreen).
 */
import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useLux } from './kit';

const TEAL = '#2EC4B6';
const GOLD = '#D9C08A';

export const KitchenChip: React.FC<{
  label: string;
  emoji?: string | null;
  name?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}> = ({ label, emoji, name, selected, onPress, disabled, testID }) => {
  const p = useLux();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      testID={testID}
      style={[
        styles.chip,
        selected
          ? { borderColor: 'rgba(46,196,182,0.65)', backgroundColor: p.dark ? 'rgba(46,196,182,0.14)' : 'rgba(46,196,182,0.10)', paddingRight: 8 }
          : { borderColor: p.dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)', backgroundColor: p.dark ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.6)' },
      ]}
    >
      <View style={styles.icon}>
        <HoloEmoji emoji={emoji ?? undefined} name={name ?? label} size={26} />
      </View>
      <Text style={[styles.label, { color: selected ? p.ink : p.soft }]} numberOfLines={1}>
        {label}
      </Text>
      {selected ? (
        <View style={styles.check}>
          <Ionicons name="checkmark" size={12} color="#06201D" />
        </View>
      ) : null}
    </TouchableOpacity>
  );
};

export const KitchenTitle: React.FC<{ eyebrow: string; top: string; accent: string; subtitle?: string; gold?: boolean; holo?: ImageSourcePropType; testID?: string }> = ({
  eyebrow,
  top,
  accent,
  subtitle,
  gold = false,
  holo,
  testID,
}) => {
  const p = useLux();
  return (
    <View style={styles.head} testID={testID}>
      <View style={{ flex: 1, paddingRight: holo ? 8 : 0 }}>
        <Text style={[styles.eyebrow, { color: gold ? GOLD : '#7FD8CE' }]}>{eyebrow.toUpperCase()}</Text>
        <Text style={[styles.title, { color: p.ink }]}>{top}</Text>
        <Text style={[styles.title, { color: GOLD }]}>{accent}</Text>
        {subtitle ? <Text style={[styles.sub, { color: p.muted }]}>{subtitle}</Text> : null}
      </View>
      {holo ? <Image source={holo} style={styles.holo} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
    </View>
  );
};

export const KitchenSection: React.FC<{ text: string }> = ({ text }) => {
  const p = useLux();
  return <Text style={[styles.section, { color: p.muted }]}>{text.toUpperCase()}</Text>;
};

/** Gap between grid tiles; `kitchenTileWidth` uses it to fit four per row. */
export const TILE_GAP = 10;

export const kitchenStyles = StyleSheet.create({
  cloud: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  /** The four-column tile grid of "What's in your fridge?" (H2). */
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP },
});

/** Width of one tile so that four fill `rowWidth` with TILE_GAP between them. */
export function kitchenTileWidth(rowWidth: number, columns = 4): number {
  return Math.floor((rowWidth - TILE_GAP * (columns - 1)) / columns);
}

const RING = '#3FC9BA';

/**
 * One product in the "What's in your fridge?" grid (H2, 7 Dec 2026): the Holo
 * product icon over a short name on quiet glass; picked, a turquoise ring, a soft
 * glow and a small check in the corner.
 */
export const KitchenTile: React.FC<{
  label: string;
  emoji?: string | null;
  name?: string;
  selected: boolean;
  onPress: () => void;
  width: number;
  disabled?: boolean;
  testID?: string;
}> = ({ label, emoji, name, selected, onPress, width, disabled, testID }) => {
  const p = useLux();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.82}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      accessibilityLabel={label}
      testID={testID}
      style={[
        tileStyles.tile,
        { width, height: Math.round(width * 1.12) },
        selected
          ? { borderColor: RING, borderWidth: 1.5, backgroundColor: p.dark ? 'rgba(63,201,186,0.12)' : 'rgba(63,201,186,0.08)', shadowColor: RING, shadowOpacity: p.dark ? 0.45 : 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 0 }, elevation: 0 }
          : { borderColor: p.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)', borderWidth: StyleSheet.hairlineWidth, backgroundColor: p.dark ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.72)' },
      ]}
    >
      <HoloEmoji emoji={emoji ?? undefined} name={name ?? label} size={Math.min(38, Math.round(width * 0.42))} />
      <Text style={[tileStyles.label, { color: selected ? p.ink : p.soft }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
      {selected ? (
        <View style={tileStyles.check}>
          <Ionicons name="checkmark" size={10} color="#06201D" />
        </View>
      ) : null}
    </TouchableOpacity>
  );
};

const tileStyles = StyleSheet.create({
  tile: { borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, gap: 8 },
  label: { fontSize: 12, letterSpacing: -0.1, fontWeight: '500', textAlign: 'center', alignSelf: 'stretch' },
  check: { position: 'absolute', top: 7, right: 7, width: 16, height: 16, borderRadius: 8, backgroundColor: RING, alignItems: 'center', justifyContent: 'center' },
});

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', height: 42, borderRadius: 21, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 7, paddingRight: 15, gap: 7 },
  icon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 14.5, letterSpacing: -0.1, fontWeight: '500' },
  check: { width: 18, height: 18, borderRadius: 9, backgroundColor: TEAL, alignItems: 'center', justifyContent: 'center', marginLeft: 3 },
  head: { flexDirection: 'row', alignItems: 'flex-start' },
  eyebrow: { fontSize: 11, letterSpacing: 3.4, fontWeight: '600', marginBottom: 10 },
  title: { fontSize: 34, lineHeight: 38, letterSpacing: -1, fontWeight: '600' },
  sub: { fontSize: 15, lineHeight: 21, marginTop: 12 },
  holo: { width: 96, height: 120, marginTop: -6 },
  section: { fontSize: 10.5, letterSpacing: 3.2, fontWeight: '600', marginTop: 24, marginBottom: 10 },
});
