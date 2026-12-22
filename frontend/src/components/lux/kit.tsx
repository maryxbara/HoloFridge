/**
 * The polish-pass kit (17 Nov 2026): the pieces every S-* board repeats, with
 * the boards' exact values. Dark is the boards; light keeps the same layout on
 * ivory, so no screen depends on a theme to be readable.
 */
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import * as SafeArea from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { LineIcon, type LineIconName } from './LineIcon';
import { LUX } from './tokens';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { onFilmOpen } from '@/components/films/filmLayer';
import { LinearGradient } from 'expo-linear-gradient';

const ZERO = { top: 0, bottom: 0, left: 0, right: 0 };
/** Insets from the provider, or zero outside one (tests, previews); never throws. */
const InsetsContext: React.Context<typeof ZERO | null> | undefined = (SafeArea as any).SafeAreaInsetsContext;
const HAS_HOOK = typeof (SafeArea as any).useSafeAreaInsets === 'function';
export function useInsets() {
  // The same branch on every render: which one depends only on the module.
  if (InsetsContext) return React.useContext(InsetsContext) ?? ZERO;
  return HAS_HOOK ? SafeArea.useSafeAreaInsets() : ZERO;
}

export type LuxPalette = { -readonly [K in keyof typeof LUX]: string };

const LIGHT: LuxPalette = {
  bg: '#F7F5F0',
  ink: '#141615',
  soft: '#3C3E3C',
  muted: '#77746C',
  faint: '#9A978F',
  dim: '#B3B0A8',
  teal: '#1FA89B',
  tealSoft: '#1FA89B',
  tealInk: '#FFFFFF',
  gold: '#A8884A',
  goldSoft: '#8C6F35',
  danger: '#C8564C',
  dangerSoft: '#C8564C',
  card: 'rgba(255,255,255,0.78)',
  cardBorder: '#E6E2D9',
  line: '#ECE8DF',
  ring: '#E1DDD3',
  glass: 'rgba(255,255,255,0.7)',
  glassBorder: 'rgba(20,22,21,0.08)',
  holoBg: '#E6F4F2',
  holoRing: '#BFE3DE',
};

export function useLux(): LuxPalette & { dark: boolean } {
  const { colors } = useTheme();
  const dark = colors?.scheme !== 'light';
  return dark ? { ...(LUX as LuxPalette), dark } : { ...LIGHT, dark };
}

/**
 * A soft veil under the status bar (18 Nov 2026, Mariia): scrolled rows fade
 * out before the clock instead of running under it. Never takes touches.
 */
export const StatusScrim: React.FC = () => {
  const p = useLux();
  const insets = useInsets();
  if (!insets.top) return null;
  const solid = p.dark ? '#0B0C0C' : '#F6F9FA';
  const clear = p.dark ? 'rgba(11,12,12,0)' : 'rgba(246,249,250,0)';
  return <LinearGradient pointerEvents="none" colors={[solid, solid, clear]} locations={[0, 0.62, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 18 }} />;
};

/** Screen with the boards' background, glow and safe top. */
export const LuxScreen: React.FC<{ children: React.ReactNode; scroll?: boolean; bottomInset?: number; testID?: string; contentStyle?: StyleProp<ViewStyle> }> = ({ children, scroll = true, bottomInset = 120, testID, contentStyle }) => {
  const insets = useInsets();
  const body = scroll ? (
    <ScrollView contentContainerStyle={[{ paddingTop: insets.top + 10, paddingBottom: bottomInset + insets.bottom }, contentStyle]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1, paddingTop: insets.top + 10 }, contentStyle]}>{children}</View>
  );
  return (
    <View style={{ flex: 1 }} testID={testID}>
      <ScreenBackground>
        {body}
        <StatusScrim />
      </ScreenBackground>
    </View>
  );
};

export const Eyebrow: React.FC<{ text: string; color?: string; style?: StyleProp<TextStyle>; testID?: string }> = ({ text, color, style, testID }) => {
  const p = useLux();
  return (
    <Text style={[styles.eyebrow, { color: color ?? p.muted }, style]} testID={testID}>
      {text.toUpperCase()}
    </Text>
  );
};

export const RoundButton: React.FC<{ icon: LineIconName; onPress?: () => void; label: string; testID?: string; size?: number; active?: boolean }> = ({ icon, onPress, label, testID, size = 44, active }) => {
  const p = useLux();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      activeOpacity={0.75}
      testID={testID}
      style={[styles.round, { width: size, height: size, borderRadius: size / 2, borderColor: active ? 'rgba(46,196,182,0.5)' : p.ring, backgroundColor: active ? 'rgba(46,196,182,0.12)' : p.dark ? 'rgba(255,255,255,0.03)' : p.glass }]}
    >
      <LineIcon name={icon} size={18} color={p.ink} />
    </TouchableOpacity>
  );
};

/** Eyebrow, big title, round buttons on the right (every list screen). */
export const LuxHeader: React.FC<{ eyebrow?: string; title: string; onBack?: () => void; right?: React.ReactNode; testID?: string; compact?: boolean }> = ({ eyebrow, title, onBack, right, testID, compact }) => {
  const p = useLux();
  // compact (18 Nov 2026): back button beside the title, one row, for pages that should start high.
  if (compact) {
    return (
      <View style={[styles.header, { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 4 }]} testID={testID}>
        {onBack ? <RoundButton icon="back" label="Back" onPress={onBack} testID={testID ? `${testID}-back` : undefined} /> : null}
        <View style={{ flex: 1 }}>
          {eyebrow ? <Eyebrow text={eyebrow} /> : null}
          <Text style={[styles.title, { color: p.ink, fontSize: 28, lineHeight: 34 }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {right ? <View style={styles.headerRight}>{right}</View> : null}
      </View>
    );
  }
  return (
    <View style={styles.header} testID={testID}>
      {onBack ? (
        <View style={{ marginBottom: 14 }}>
          <RoundButton icon="back" label="Back" onPress={onBack} testID={testID ? `${testID}-back` : undefined} />
        </View>
      ) : null}
      <View style={styles.headerRow}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          {eyebrow ? <Eyebrow text={eyebrow} /> : null}
          <Text style={[styles.title, { color: p.ink }]} numberOfLines={2}>
            {title}
          </Text>
        </View>
        {right ? <View style={styles.headerRight}>{right}</View> : null}
      </View>
    </View>
  );
};

/** The glass segmented control ("Fridge · 26 | Freezer · 2 | Pantry · 10"). */
export function Segmented<K extends string>({ items, value, onChange, testID }: { items: { key: K; label: string; icon?: keyof typeof Ionicons.glyphMap; a11y?: string }[]; value: K; onChange: (k: K) => void; testID?: string }) {
  const p = useLux();
  return (
    <View style={[styles.seg, { borderColor: p.glassBorder, backgroundColor: p.glass }]} testID={testID}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <TouchableOpacity
            key={it.key}
            onPress={() => onChange(it.key)}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={testID ? `${testID}-${it.key}` : undefined}
            style={[styles.segItem, on && { borderColor: 'rgba(46,196,182,0.45)', backgroundColor: p.dark ? 'rgba(46,196,182,0.16)' : 'rgba(46,196,182,0.12)' }]}
          >
            {/* 26 Nov 2026: an icon (the heart, as on the recipe cards) keeps a long word from shrinking one tab's text. */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} accessibilityLabel={it.a11y}>
              {it.icon ? <Ionicons name={it.icon} size={15} color={on ? p.ink : p.muted} /> : null}
              {it.label ? (
                <Text style={[styles.segText, { color: on ? p.ink : p.muted, fontWeight: on ? '600' : '500' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {it.label}
                </Text>
              ) : null}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export const LuxCard: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; testID?: string; tone?: 'plain' | 'teal' | 'gold' }> = ({ children, style, onPress, testID, tone = 'plain' }) => {
  const p = useLux();
  const toneStyle =
    tone === 'teal'
      ? { borderColor: 'rgba(46,196,182,0.35)', backgroundColor: p.dark ? 'rgba(46,196,182,0.07)' : 'rgba(46,196,182,0.08)' }
      : tone === 'gold'
        ? { borderColor: 'rgba(217,192,138,0.35)', backgroundColor: p.dark ? 'rgba(217,192,138,0.06)' : 'rgba(168,136,74,0.07)' }
        : { borderColor: p.cardBorder, backgroundColor: p.card };
  const body = (
    <View style={[styles.card, toneStyle, style]} testID={onPress ? undefined : testID}>
      {children}
    </View>
  );
  if (!onPress) return body;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="button" testID={testID}>
      {body}
    </TouchableOpacity>
  );
};

/** A small square with an icon (gold / teal tint) used at the left of cards. */
export const IconTile: React.FC<{ icon: LineIconName; tone?: 'teal' | 'gold' | 'plain'; size?: number }> = ({ icon, tone = 'teal', size = 36 }) => {
  const p = useLux();
  const bg = tone === 'gold' ? 'rgba(217,192,138,0.10)' : tone === 'teal' ? 'rgba(46,196,182,0.10)' : p.dark ? '#151918' : '#EFECE5';
  const fg = tone === 'gold' ? p.gold : tone === 'teal' ? p.tealSoft : p.ink;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <LineIcon name={icon} size={size * 0.45} color={fg} />
    </View>
  );
};

/** The letter tile the boards use instead of emoji ("S" for Spinach). */
export const LetterTile: React.FC<{ text: string; size?: number; color?: string }> = ({ text, size = 40, color }) => {
  const p = useLux();
  const letter = (text || '·').trim().charAt(0).toLocaleUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: p.dark ? '#151918' : '#EFECE5', borderWidth: 1, borderColor: p.cardBorder, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.4, fontWeight: '600', color: color ?? p.tealSoft }}>{letter}</Text>
    </View>
  );
};

/** A product's Holo emoji in the quiet tile (the fridge, the kcal day). */
export const EmojiTile: React.FC<{ emoji?: string | null; name?: string; size?: number }> = ({ emoji, name, size = 44 }) => {
  const p = useLux();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: p.dark ? 'rgba(255,255,255,0.04)' : '#F3F0E9', borderWidth: 1, borderColor: p.cardBorder, alignItems: 'center', justifyContent: 'center' }}>
      <HoloEmoji emoji={emoji ?? undefined} name={name} size={size * 0.68} />
    </View>
  );
};

/**
 * A plate of Holo emojis for something without a photo (a logged meal): one
 * product centred, two side by side, three as a small still life.
 */
export const EmojiCollage: React.FC<{ names: string[]; size?: number; testID?: string }> = ({ names, size = 52, testID }) => {
  const p = useLux();
  const list = names.filter(Boolean).slice(0, 3);
  const n = list.length;
  const e = n <= 1 ? size * 0.66 : n === 2 ? size * 0.5 : size * 0.42;
  const spots: { left: number; top: number }[] =
    n <= 1
      ? [{ left: (size - e) / 2, top: (size - e) / 2 }]
      : n === 2
        ? [{ left: size * 0.08, top: size * 0.12 }, { left: size - e - size * 0.08, top: size - e - size * 0.1 }]
        : [{ left: (size - e) / 2, top: size * 0.06 }, { left: size * 0.06, top: size - e - size * 0.08 }, { left: size - e - size * 0.06, top: size - e - size * 0.08 }];
  return (
    <View testID={testID} style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: p.dark ? 'rgba(255,255,255,0.04)' : '#F3F0E9', borderWidth: 1, borderColor: p.cardBorder, overflow: 'hidden' }}>
      {(n ? list : ['']).map((name, i) => (
        <View key={`${name}-${i}`} style={{ position: 'absolute', left: spots[i].left, top: spots[i].top }}>
          <HoloEmoji name={name || undefined} emoji={name ? undefined : '🍽️'} size={e} />
        </View>
      ))}
    </View>
  );
};

export const ListRow: React.FC<{
  title: string;
  detail?: string;
  right?: React.ReactNode;
  rightText?: string;
  rightTone?: 'muted' | 'gold' | 'teal' | 'danger';
  left?: React.ReactNode;
  divider?: boolean;
  onPress?: () => void;
  testID?: string;
}> = ({ title, detail, right, rightText, rightTone = 'muted', left, divider = true, onPress, testID }) => {
  const p = useLux();
  const rc = rightTone === 'gold' ? p.gold : rightTone === 'teal' ? p.tealSoft : rightTone === 'danger' ? p.dangerSoft : p.muted;
  const body = (
    <View style={[styles.row, divider && { borderBottomWidth: 1, borderBottomColor: p.line }]}>
      {left ?? <LetterTile text={title} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowTitle, { color: p.ink }]} numberOfLines={1}>
          {title}
        </Text>
        {detail ? (
          <Text style={[styles.rowDetail, { color: p.muted }]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {right ?? (rightText ? <Text style={[styles.rowRight, { color: rc }]}>{rightText}</Text> : null)}
    </View>
  );
  if (!onPress) return <View testID={testID}>{body}</View>;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.75} accessibilityRole="button" testID={testID}>
      {body}
    </TouchableOpacity>
  );
};

/** Pill buttons: teal solid, gold outline, quiet glass. */
export const Pill: React.FC<{ label: string; onPress?: () => void; kind?: 'primary' | 'gold' | 'ghost' | 'danger'; small?: boolean; style?: StyleProp<ViewStyle>; testID?: string; disabled?: boolean; icon?: LineIconName }> = ({ label, onPress, kind = 'primary', small, style, testID, disabled, icon }) => {
  const p = useLux();
  const s =
    kind === 'primary'
      ? { bg: p.teal, border: p.teal, fg: p.dark ? '#062523' : '#FFFFFF' }
      : kind === 'gold'
        ? { bg: p.dark ? 'rgba(217,192,138,0.12)' : 'rgba(168,136,74,0.10)', border: 'rgba(217,192,138,0.55)', fg: p.goldSoft }
        : kind === 'danger'
          ? { bg: 'rgba(232,120,110,0.10)', border: 'rgba(232,120,110,0.45)', fg: p.dangerSoft }
          : { bg: p.dark ? 'rgba(255,255,255,0.06)' : 'rgba(20,22,21,0.04)', border: p.dark ? 'rgba(255,255,255,0.12)' : p.ring, fg: p.ink };
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      style={[styles.pill, small ? styles.pillSmall : null, { backgroundColor: s.bg, borderColor: s.border, opacity: disabled ? 0.45 : 1 }, style]}
    >
      {icon ? <LineIcon name={icon} size={16} color={s.fg} /> : null}
      <Text style={[styles.pillText, small && { fontSize: 13 }, { color: s.fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {label}
      </Text>
    </TouchableOpacity>
  );
};

/** The glass "+" in the bottom right (Fridge, Shopping). */
export const Fab: React.FC<{ onPress: () => void; label: string; testID?: string; icon?: LineIconName }> = ({ onPress, label, testID, icon = 'plus' }) => {
  const insets = useInsets();
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={label} activeOpacity={0.85} testID={testID} style={[styles.fab, { bottom: 104 + insets.bottom * 0.4 }]}>
      <LineIcon name={icon} size={22} color="#F4F2EC" strokeWidth={1.8} />
    </TouchableOpacity>
  );
};

/** Bottom sheet with the boards' handle, title and line. */
export const LuxSheet: React.FC<{ visible: boolean; onClose: () => void; title?: string; subtitle?: string; children: React.ReactNode; testID?: string }> = ({ visible, onClose, title, subtitle, children, testID }) => {
  const p = useLux();
  const insets = useInsets();
  // 14 Dec 2026: a sheet never stays over another page or a film. It closes when its page is
  // left (a limit opening the plans) and when a Holo film starts.
  const focused = useSafeIsFocused();
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  React.useEffect(() => {
    if (visible && !focused) closeRef.current();
  }, [visible, focused]);
  React.useEffect(() => (visible ? onFilmOpen(() => closeRef.current()) : undefined), [visible]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: p.dark ? '#141716' : '#FBFAF7', borderColor: p.cardBorder, paddingBottom: insets.bottom + 18 }]} testID={testID}>
        <View style={[styles.handle, { backgroundColor: p.dark ? '#3A3D3C' : '#D8D4CB' }]} />
        {title ? <Text style={[styles.sheetTitle, { color: p.ink }]}>{title}</Text> : null}
        {subtitle ? <Text style={[styles.sheetSub, { color: p.muted }]}>{subtitle}</Text> : null}
        {children}
      </View>
    </Modal>
  );
};

/** Sheet row: icon tile, title, one line, chevron. */
export const SheetOption: React.FC<{ icon: LineIconName; title: string; detail?: string; onPress: () => void; testID?: string; divider?: boolean }> = ({ icon, title, detail, onPress, testID, divider = true }) => {
  const p = useLux();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.75} accessibilityRole="button" testID={testID} style={[styles.opt, divider && { borderBottomWidth: 1, borderBottomColor: p.line }]}>
      <View style={[styles.optTile, { backgroundColor: p.dark ? '#16302D' : '#E3F2EF' }]}>
        <LineIcon name={icon} size={18} color={p.tealSoft} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.optTitle, { color: p.ink }]}>{title}</Text>
        {detail ? <Text style={[styles.optDetail, { color: p.muted }]}>{detail}</Text> : null}
      </View>
      <LineIcon name="chev" size={16} color={p.faint} />
    </TouchableOpacity>
  );
};

/** The glass search field (Search board). */
export const LuxSearch: React.FC<{ value: string; onChangeText: (s: string) => void; placeholder: string; autoFocus?: boolean; testID?: string; inputRef?: React.Ref<TextInput> }> = ({ value, onChangeText, placeholder, autoFocus, testID, inputRef }) => {
  const p = useLux();
  return (
    <View style={[styles.search, { borderColor: p.glassBorder, backgroundColor: p.glass }]}>
      <LineIcon name="search" size={18} color={p.muted} />
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={p.faint}
        autoFocus={autoFocus}
        style={[styles.searchInput, { color: p.ink }]}
        returnKeyType="search"
        testID={testID}
      />
      {value ? (
        <TouchableOpacity onPress={() => onChangeText('')} accessibilityLabel="Clear" hitSlop={10}>
          <LineIcon name="close" size={16} color={p.muted} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

/** Quiet chips row (filters, sections). */
export function Chips<K extends string>({ items, value, onChange, testID }: { items: { key: K; label: string }[]; value: K | null; onChange: (k: K) => void; testID?: string }) {
  const p = useLux();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} testID={testID}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <TouchableOpacity
            key={it.key}
            onPress={() => onChange(it.key)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            testID={testID ? `${testID}-${it.key}` : undefined}
            style={[styles.chip, { borderColor: on ? 'rgba(46,196,182,0.5)' : p.ring, backgroundColor: on ? 'rgba(46,196,182,0.14)' : p.dark ? 'rgba(255,255,255,0.03)' : p.glass }]}
          >
            <Text style={{ fontSize: 13, fontWeight: on ? '600' : '500', color: on ? p.ink : p.soft }}>{it.label}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

/** Quiet empty state: icon tile, title, one line, optional action. */
export const EmptyState: React.FC<{ icon: LineIconName; title: string; body?: string; action?: { label: string; onPress: () => void; testID?: string; kind?: 'primary' | 'ghost' }; testID?: string }> = ({ icon, title, body, action, testID }) => {
  const p = useLux();
  return (
    <View style={styles.empty} testID={testID}>
      <IconTile icon={icon} size={56} />
      <Text style={[styles.emptyTitle, { color: p.ink }]}>{title}</Text>
      {body ? <Text style={[styles.emptyBody, { color: p.muted }]}>{body}</Text> : null}
      {action ? <Pill label={action.label} kind={action.kind ?? 'primary'} onPress={action.onPress} testID={action.testID} style={{ marginTop: 18, alignSelf: 'center', paddingHorizontal: 26 }} /> : null}
    </View>
  );
};

export const luxStyles = StyleSheet.create({
  section: { marginHorizontal: 24, marginTop: 18 },
  sectionFirst: { marginHorizontal: 24, marginTop: 6 },
  gutter: { marginHorizontal: 16 },
});

const styles = StyleSheet.create({
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  header: { paddingLeft: 24, paddingRight: 16, paddingTop: 20, paddingBottom: 18 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  headerRight: { flexDirection: 'row', gap: 8 },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -0.5, marginTop: 6 },
  round: { borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  seg: { height: 42, padding: 3, borderRadius: 999, borderWidth: 1, flexDirection: 'row', gap: 2 },
  segItem: { flex: 1, borderRadius: 999, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segText: { fontSize: 13 },
  card: { borderRadius: 24, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  rowTitle: { fontSize: 15, fontWeight: '500' },
  rowDetail: { fontSize: 12, marginTop: 2 },
  rowRight: { fontSize: 12 },
  pill: { height: 52, borderRadius: 999, borderWidth: 1, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  pillSmall: { height: 34, paddingHorizontal: 14 },
  // Shrinks to fit rather than cutting a word ("Викорис…" on Android, 18 Nov 2026).
  pillText: { fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  fab: {
    position: 'absolute',
    right: 22,
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: 'rgba(46,196,182,0.5)',
    backgroundColor: 'rgba(46,196,182,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2EC4B6',
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    // Android draws elevation as a dark polygon behind a see-through button:
    // there the button is solid and flat.
    ...(Platform.OS === 'android' ? { elevation: 0, backgroundColor: '#123B38' } : {}),
  },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { borderTopLeftRadius: 30, borderTopRightRadius: 30, borderWidth: 1, borderBottomWidth: 0, paddingHorizontal: 24, paddingTop: 10 },
  handle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 18 },
  sheetTitle: { fontSize: 22, fontWeight: '600', letterSpacing: -0.3 },
  sheetSub: { fontSize: 13, marginTop: 4, marginBottom: 12 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  optTile: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  optTitle: { fontSize: 16, fontWeight: '600' },
  optDetail: { fontSize: 12, marginTop: 2 },
  search: { height: 48, borderRadius: 999, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  chip: { height: 34, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', paddingHorizontal: 32, paddingVertical: 48 },
  emptyTitle: { fontSize: 18, fontWeight: '600', marginTop: 16, textAlign: 'center' },
  emptyBody: { fontSize: 13, lineHeight: 19, marginTop: 6, textAlign: 'center' },
});
