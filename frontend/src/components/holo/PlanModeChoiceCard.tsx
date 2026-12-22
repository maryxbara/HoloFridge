/**
 * The plan-building choice, offered before a meal plan is built.
 *
 * A plan is the most expensive thing the chat produces and the two ways of
 * building it give genuinely different results, so the user picks rather than
 * having it inferred from their wording. Offered on every plan request and
 * never remembered.
 *
 * Single-use by design: once a mode is tapped the choice is locked in. The card
 * that was taken keeps its tint and turns its icon into a tick, and the one that
 * was not recedes — dimming both would leave the answer unreadable.
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity as RNTouchableOpacity,
  Platform,
  type ViewStyle,
  type TextStyle,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { TouchableOpacity as GHTouchableOpacity } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/useTheme';
import type { PlanBuildMode } from '@/services/chatService';

// Gesture handler's touchable behaves better inside Android's scroll views.
const TouchableOpacity = Platform.OS === 'android' ? GHTouchableOpacity : RNTouchableOpacity;

const ALL_MODES: PlanBuildMode[] = ['from_base', 'generated'];

const MODE_ICON: Record<PlanBuildMode, keyof typeof Ionicons.glyphMap> = {
  from_base: 'library-outline',
  generated: 'sparkles-outline',
};

/**
 * Teal at the alphas this card needs. The theme carries the hue as hex only, so
 * the tints are mixed here rather than adding tokens for one component.
 */
const teal = (alpha: number) => `rgba(50, 192, 181, ${alpha})`;

/**
 * The accented frame. Exactly one card wears it per render — two teal frames
 * would be two heroes, which is none. Defined once here so the hero looks
 * identical whichever mode is currently leading.
 */
const heroSurface = (isLight: boolean, accent: string): ViewStyle => ({
  backgroundColor: teal(isLight ? 0.1 : 0.07),
  borderColor: teal(0.45),
  // The accent glow that marks Holo's own surfaces, as on the tab bar's
  // active icon. iOS only: Android composites an elevation shadow against a
  // translucent fill by drawing it *through* the card, which reads as a grey
  // block behind the label rather than a glow around the card.
  ...(Platform.OS === 'ios'
    ? {
        shadowColor: accent,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.35,
        shadowRadius: 12,
      }
    : null),
});

/** The alternative beneath the hero: present, but not selling itself. */
const quietSurface = (isLight: boolean): ViewStyle => ({
  backgroundColor: isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.04)',
  borderColor: isLight ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.12)',
});

export interface PlanModeChoiceCardProps {
  /** The modes the server is willing to build, unordered. */
  modes: PlanBuildMode[];
  isLight: boolean;
  /**
   * This user's plan cannot have meals written for them, so `generated` is a
   * paywall rather than an option: it wears a Premium pill and opens Pricing
   * instead of building. `from_base` stays fully live — it is database work
   * every plan includes.
   */
  premiumLocked?: boolean;
  /**
   * Start generation in the chosen mode. Returns false when the chat could not
   * act on the tap, which puts the cards back.
   */
  onSelect?: (mode: PlanBuildMode) => boolean | Promise<boolean>;
  /** Open the paywall. Required when `premiumLocked`. */
  onUpgrade?: () => void;
}

export const PlanModeChoiceCard: React.FC<PlanModeChoiceCardProps> = React.memo(
  ({ modes, isLight, premiumLocked = false, onSelect, onUpgrade }) => {
    const { t } = useTranslation();
    const colors = useTheme().colors;

    // Which mode was taken. Held here rather than on the message because the
    // answer belongs to this card on screen: a reloaded conversation shows the
    // plan that came of it, not the question again.
    const [chosen, setChosen] = React.useState<PlanBuildMode | null>(null);

    // The same fact, held where it can be read synchronously. State settles on
    // the next render, so two presses landing in one tick — a fast double tap,
    // or one finger on each card — would both pass a state-based guard and send
    // twice. `disabled` only starts helping after that render.
    const spentRef = React.useRef(false);

    // Exactly one accented card per render — two teal frames would be two
    // heroes, which is none. Which mode wears it depends on what this user can
    // actually have: with the model available the recipe base leads, because it
    // costs nothing and draws on our curated recipes. Without it, `generated`
    // leads as the paywall surface, since that is the thing being sold.
    const heroMode: PlanBuildMode = premiumLocked ? 'generated' : 'from_base';

    // The hero is listed first; anything else keeps its declared order.
    const offered = React.useMemo(
      () =>
        ALL_MODES.filter((mode) => modes.includes(mode)).sort(
          (a, b) => Number(b === heroMode) - Number(a === heroMode)
        ),
      [heroMode, modes]
    );

    const accent = isLight ? colors.deepTurquoise : colors.glowTurquoise;
    const handlePress = React.useCallback(
      async (mode: PlanBuildMode) => {
        if (spentRef.current) return;

        // A locked mode is an advert, not a choice: it opens the paywall and
        // spends nothing, so the cards are still live when the user comes back
        // without having bought anything.
        if (premiumLocked && mode === 'generated') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onUpgrade?.();
          return;
        }

        // Spent the instant it is tapped, so a second tap cannot build a second
        // plan while the first is still on its way. Put back if the chat could
        // not act on it: two dead cards would leave the request unanswerable.
        spentRef.current = true;
        setChosen(mode);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        const accepted = await onSelect?.(mode);
        if (accepted === false) {
          spentRef.current = false;
          setChosen(null);
        }
      },
      [onSelect, onUpgrade, premiumLocked]
    );

    if (offered.length === 0) return null;

    return (
      <View style={styles.stack}>
        {offered.map((mode, index) => {
          const isChosen = chosen === mode;
          const isSpent = chosen !== null;
          // Only the card that lost its chance recedes. The chosen one keeps its
          // tint so the pair says what was picked, not just that it is over.
          const faded = isSpent && !isChosen;
          const isHero = mode === heroMode;
          const isLocked = premiumLocked && mode === 'generated';

          let surface: ViewStyle;
          if (faded) {
            surface = {
              backgroundColor: isLight ? 'rgba(0, 0, 0, 0.02)' : 'rgba(255, 255, 255, 0.02)',
              borderColor: isLight ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.06)',
              opacity: 0.4,
            };
          } else if (isChosen) {
            surface = { backgroundColor: teal(0.1), borderColor: teal(0.55) };
          } else if (isHero) {
            // Only while the choice is still open: a spent card has no business
            // glowing.
            surface = heroSurface(isLight, accent);
          } else {
            surface = quietSurface(isLight);
          }

          // Only the hero's icon is teal; the base's stays neutral so the two
          // read as a hierarchy rather than a pair of equals.
          const iconColor =
            !faded && (isChosen || isHero) ? accent : colors.textTertiary;

          const subtitleColor: TextStyle['color'] = isHero
            ? // Muted gray-green, to keep the hero's second line inside its own
              // palette instead of falling back to neutral grey.
              isLight
              ? 'rgba(35, 130, 122, 0.85)'
              : 'rgba(166, 245, 232, 0.5)'
            : colors.textTertiary;

          return (
            <Animated.View
              key={mode}
              entering={FadeInDown.delay(index * 40).duration(200)}
            >
              <TouchableOpacity
                style={[styles.card, surface]}
                onPress={() => void handlePress(mode)}
                disabled={isSpent}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityState={{ disabled: isSpent, selected: isChosen }}
                accessibilityLabel={t(`holo.planMode.${mode}`)}
              >
                <Ionicons
                  name={isChosen ? 'checkmark' : MODE_ICON[mode]}
                  size={19}
                  color={iconColor}
                />

                <View style={styles.text}>
                  <FitText style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                    {t(`holo.planMode.${mode}`)}
                  </FitText>
                  {/* The subtitle sold the option. Once it is chosen there is
                      nothing left to sell. */}
                  {!isChosen && (
                    <FitText style={[styles.subtitle, { color: subtitleColor }]} numberOfLines={2}>
                      {t(`holo.planMode.subtitle.${mode}`)}
                    </FitText>
                  )}
                </View>

                {/* Says what the tap will actually do — open the paywall, not
                    build a plan — before the user spends a tap finding out. */}
                {isLocked && !faded && (
                  <View style={[styles.pill, { borderColor: teal(0.4) }]}>
                    {/* The plan's own name, which is already translated in all
                        fifteen locales — "Преміум", not "Premium", in Ukrainian. */}
                    <Text style={[styles.pillText, { color: accent }]}>
                      {t('subscription.planName.premium')}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </Animated.View>
          );
        })}
      </View>
    );
  }
);

PlanModeChoiceCard.displayName = 'PlanModeChoiceCard';

const styles = StyleSheet.create({
  stack: {
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  text: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: -0.2,
    lineHeight: 20,
  },
  subtitle: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 16,
  },
  pill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 3,
    paddingHorizontal: 10,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '500',
  },
});
