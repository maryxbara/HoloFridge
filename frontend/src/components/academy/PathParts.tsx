/**
 * Shared pieces of the Pearl path screens (16 Nov, Mariia, mockups A, B, C):
 * Inter for titles, the soft turquoise glow behind them, the round back
 * button, the turquoise pill, and the Day 21 gift's state (sealed, ready, the
 * Premium week running), which all three screens show the same way.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useFonts } from 'expo-font';
import { BlurView } from 'expo-blur';
import { LinearGradient as Fade } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { PREMIUM_WEEK } from '@/features/subscription/plans';

/** The mockups' quiet tones on the dark ground. */
const LUX_DARK = {
  hairline: '#262828',
  glass: 'rgba(255,255,255,0.03)',
  tealLine: '#1F3A38',
  tealDeep: '#102423',
  tealEdge: '#24504C',
  bar: 'rgba(20,24,24,0.92)',
  card: '#121616',
  muted: '#8E8B83',
  soft: '#C9C6BD',
  label: '#A9A69D',
  pearlEdge: '#3A3D3C',
  pearlDim: '#2A2C2B',
  pearlFill: '#121414',
  pearlDeep: '#0F1111',
  onTeal: '#062523',
  mint: '#5ED6CB',
  todayMark: '#9FE6DF',
};

/** The same path in ivory (17 Nov 2026, Mariia: "light theme also lux"): pearl nodes, not black ones. */
const LUX_LIGHT: typeof LUX_DARK = {
  hairline: '#E3DFD6',
  glass: 'rgba(255,255,255,0.7)',
  tealLine: '#BFE3DF',
  tealDeep: '#E4F4F2',
  tealEdge: '#9FD8D2',
  bar: 'rgba(255,255,255,0.94)',
  card: '#FFFFFF',
  muted: '#8A867D',
  soft: '#55524C',
  label: '#8A867D',
  pearlEdge: '#D6D2C8',
  pearlDim: '#E6E2D9',
  pearlFill: '#FFFFFF',
  pearlDeep: '#EFEBE3',
  onTeal: '#062523',
  mint: '#1FA89C',
  todayMark: '#2EC4B6',
};

let current: typeof LUX_DARK = LUX_DARK;

/**
 * The path palette for the theme on screen. Each Academy path screen calls
 * `usePathLux()` first, so `LUX.x` read anywhere below it gives this theme's colour.
 */
export const LUX: Readonly<typeof LUX_DARK> = Object.defineProperties(
  {},
  Object.fromEntries(Object.keys(LUX_DARK).map((k) => [k, { enumerable: true, get: () => (current as any)[k] }])),
) as typeof LUX_DARK;

export function usePathLux(): typeof LUX_DARK {
  const { colors } = useTheme();
  current = colors.scheme === 'light' ? LUX_LIGHT : LUX_DARK;
  return current;
}

export const DAYS = 21;

const INTER_SEMIBOLD = 'Inter-SemiBold';

/** Inter SemiBold for the titles, as in the mockups (Mariia, 16 Nov); the system semibold until it has loaded. */
export function useTitleFont(): { fontFamily?: string; fontWeight?: '600' } {
  const [loaded] = useFonts({
    [INTER_SEMIBOLD]: require('../../../assets/fonts/Inter-SemiBold.ttf'),
  });
  return loaded ? { fontFamily: INTER_SEMIBOLD } : { fontWeight: '600' };
}

/** A soft turquoise light, as in the mockups, behind everything else. */
export function Glow({ size, left, top, opacity = 0.1 }: { size: number; left: number; top: number; opacity?: number }) {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={size} style={[StyleSheet.absoluteFill, { left, top }]} pointerEvents="none">
      <Defs>
        <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={colors.deepTurquoise} stopOpacity={opacity} />
          <Stop offset="0.65" stopColor={colors.deepTurquoise} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={size} height={size} fill="url(#glow)" />
    </Svg>
  );
}

export function RoundButton({
  icon,
  onPress,
  label,
  testID,
  children,
  style,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  testID?: string;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} style={[styles.round, { borderColor: LUX.hairline, backgroundColor: LUX.glass }, style]} testID={testID}>
      {children ?? (icon ? <Ionicons name={icon} size={18} color={colors.text} /> : null)}
    </Pressable>
  );
}

/** The mockups' turquoise pill: dark text on turquoise. */
export function Pill({ title, onPress, testID, full, height = 44 }: { title: string; onPress: () => void; testID?: string; full?: boolean; height?: number }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.pill,
        {
          height,
          backgroundColor: colors.deepTurquoise,
          opacity: pressed ? 0.85 : 1,
        },
        full && styles.pillFull,
      ]}
      testID={testID}
    >
      <Text style={styles.pillText} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  );
}

export type AcademyTab = 'challenge' | 'academy';

/**
 * The glass switch between the 21-day challenge and the Academy (16 Nov, Mariia,
 * mockups D and E): a frosted pill, the chosen side a soft turquoise glow.
 */
export function AcademySwitch({ value, onChange }: { value: AcademyTab; onChange: (tab: AcademyTab) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const tabs: AcademyTab[] = ['challenge', 'academy'];
  return (
    <View style={styles.switchShadow}>
      <View style={styles.switch} accessibilityRole="tablist" accessibilityLabel={t('academy.switch.a11y')} testID="academy-switch">
        <BlurView intensity={24} tint="dark" style={StyleSheet.absoluteFill} />
        {tabs.map((tab) => {
          const on = tab === value;
          return (
            <Pressable
              key={tab}
              onPress={() => onChange(tab)}
              style={[styles.seg, on && [styles.segOn, { shadowColor: colors.deepTurquoise }]]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              testID={`academy-switch-${tab}`}
            >
              {on ? <Fade colors={['rgba(50,192,181,0.22)', 'rgba(50,192,181,0.10)']} style={[StyleSheet.absoluteFill, styles.segFill]} /> : null}
              <Text
                style={[
                  styles.segText,
                  {
                    color: on ? colors.text : LUX.muted,
                    fontWeight: on ? '600' : '500',
                  },
                ]}
                numberOfLines={1}
              >
                {t(`academy.switch.${tab}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** The last days, when the gift line says it is close. */
const GIFT_NEAR_DAY = 19;

export type GiftMark =
  | { shown: false }
  | {
      shown: true;
      kind: 'sealed' | 'ready' | 'active';
      /** The short line under the gift on the path. */
      short: string;
      /** The sentence for the gift bar and VoiceOver. */
      title: string;
      eyebrow: string;
      daysLeft: number;
      open: (() => void) | null;
    };

/**
 * The Day 21 gift (16 Nov): sealed until day 21, so what it is stays a
 * surprise; then it opens; then it says until when the Premium week lasts.
 * Only with the gift flag on, and to an account that does not hold Premium.
 */
export function useGiftMark(): GiftMark {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const state = useAcademyStore((s) => s.state);
  const giftOn = useAcademyStore((s) => s.access?.gift === true);
  const ownPlanId = useSubscriptionStore((s) => s.ownPlanId ?? s.planId);
  if (!state || !giftOn || ownPlanId === 'premium') return { shown: false };
  const gift = state.gift;
  const open = () => navigation.navigate('AcademyGift');
  const day = Math.min(DAYS, Math.max(1, state.today.current_day));
  const daysLeft = Math.max(0, DAYS - day);
  if (gift) {
    if (!gift.active || gift.feature_key !== PREMIUM_WEEK) return { shown: false };
    const date = new Date(gift.expires_at).toLocaleDateString(i18n.language, {
      day: 'numeric',
      month: 'short',
    });
    return {
      shown: true,
      kind: 'active',
      short: t('academy.path.gift.until', { date }),
      title: t('academy.gift.week_until', { date }),
      eyebrow: t('academy.path.gift.eyebrow_open'),
      daysLeft: 0,
      open,
    };
  }
  if (state.today.finished) {
    if (!state.gift_available) return { shown: false };
    return {
      shown: true,
      kind: 'ready',
      short: t('academy.path.gift.cta'),
      title: t('academy.path.gift.ready'),
      eyebrow: t('academy.path.gift.eyebrow_open'),
      daysLeft: 0,
      open,
    };
  }
  return {
    shown: true,
    kind: 'sealed',
    short: t('academy.path.gift.sealed'),
    title: day >= GIFT_NEAR_DAY ? t('academy.path.gift.near') : t('academy.path.gift.waits'),
    eyebrow: t('academy.path.gift.day', { day }),
    daysLeft,
    open: null,
  };
}

/** Gold, for the gift alone. */
export function useGold() {
  const { colors } = useTheme();
  return {
    icon: colors.warning,
    text: 'rgba(245,193,86,0.72)',
    edge: 'rgba(245,193,86,0.38)',
    fill: '#17140C',
    line: 'rgba(245,193,86,0.35)',
  };
}

export function GiftIcon({ size = 18 }: { size?: number }) {
  const gold = useGold();
  return <Ionicons name="gift-outline" size={size} color={gold.icon} />;
}

const styles = StyleSheet.create({
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: LUX.hairline,
    backgroundColor: LUX.glass,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillFull: { alignSelf: 'stretch' },
  pillText: { color: LUX.onTeal, fontSize: 15, fontWeight: '600' },
  switchShadow: {
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
  },
  switch: {
    width: 232,
    height: 44,
    padding: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    flexDirection: 'row',
    gap: 2,
    overflow: 'hidden',
  },
  seg: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segOn: {
    borderColor: 'rgba(50,192,181,0.45)',
    shadowOpacity: 0.3,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 0 },
  },
  segFill: { borderRadius: 999 },
  segText: { fontSize: 13, letterSpacing: 0.2 },
});
