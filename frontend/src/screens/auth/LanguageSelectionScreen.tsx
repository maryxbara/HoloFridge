/**
 * Language Selection Screen (docs/mockups/introduction/onb-lang-final).
 * First screen on a fresh install: a wheel of the fifteen languages, the one
 * in the middle is the choice. Picking applies the language at once, so the
 * title re-renders in it before Continue.
 */

import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { HoloOrb } from '@/components/onboarding/HoloOrb';
import { OnboardingCta, OnboardingFooter } from '@/components/onboarding/OnboardingCta';
import { onbType, useOnboardingPalette } from '@/components/onboarding/palette';
import { useLanguageStore } from '@/store/useLanguageStore';
import { SUPPORTED_LANGUAGES } from '@/config/constants';
import { pickCodeOf, pickName, withEnglishVariants } from '@/i18n/englishVariant';
import { spacing } from '@/theme';

const LANGUAGE_NAMES: Record<string, string> = {
  ua: 'Українська',
  en: 'English',
  ro: 'Română',
  pl: 'Polski',
  de: 'Deutsch',
  es: 'Español',
  it: 'Italiano',
  fr: 'Français',
  ru: 'Русский',
  lt: 'Lietuvių',
  nl: 'Nederlands',
  sv: 'Svenska',
  da: 'Dansk',
  fi: 'Suomi',
  pt: 'Português',
};

/** The small caps line under the chosen language: its English name. */
const LANGUAGE_NAMES_EN: Record<string, string> = {
  ua: 'Ukrainian',
  en: 'English',
  ro: 'Romanian',
  pl: 'Polish',
  de: 'German',
  es: 'Spanish',
  it: 'Italian',
  fr: 'French',
  ru: 'Russian',
  lt: 'Lithuanian',
  nl: 'Dutch',
  sv: 'Swedish',
  da: 'Danish',
  fi: 'Finnish',
  pt: 'Portuguese',
};

/** Wheel order from the mockup; anything supported but unlisted is appended. */
const WHEEL_ORDER = ['lt', 'ua', 'en', 'pl', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'da', 'fi', 'ro', 'ru'];
// English shows as British, American and Australian English (26 Nov 2026).
export const WHEEL_LANGUAGES: string[] = withEnglishVariants([
  ...WHEEL_ORDER.filter((l) => (SUPPORTED_LANGUAGES as readonly string[]).includes(l)),
  ...SUPPORTED_LANGUAGES.filter((l) => !WHEEL_ORDER.includes(l)),
]);

export const ITEM_HEIGHT = 54;
const VISIBLE_ROWS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ROWS;
const WHEEL_PADDING = ITEM_HEIGHT * Math.floor(VISIBLE_ROWS / 2);

/** Row index for a scroll offset, clamped to the list. */
export function indexForOffset(offsetY: number, count: number): number {
  return Math.min(count - 1, Math.max(0, Math.round(offsetY / ITEM_HEIGHT)));
}

export const LanguageSelectionScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const p = useOnboardingPalette();
  const { language, englishVariant, setLanguage } = useLanguageStore();
  const activeLanguage = pickCodeOf(language, englishVariant);

  const listRef = useRef<Animated.FlatList<string>>(null);
  const scrollY = useRef(new Animated.Value(0)).current;

  const initialIndex = Math.max(0, WHEEL_LANGUAGES.indexOf(activeLanguage));
  // The row in the middle of the wheel; starts on the device's language.
  const currentIndex = useRef(initialIndex);
  useEffect(() => {
    scrollY.setValue(initialIndex * ITEM_HEIGHT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyIndex = useCallback(
    (index: number) => {
      const lang = WHEEL_LANGUAGES[index];
      if (!lang) return;
      currentIndex.current = index;
      if (lang === activeLanguage) return;
      setLanguage(lang);
    },
    [activeLanguage, setLanguage],
  );

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    applyIndex(indexForOffset(e.nativeEvent.contentOffset.y, WHEEL_LANGUAGES.length));
  };

  // A drag released without momentum and already on a row never produces a
  // momentum-end event, so settle it here; anything still moving waits.
  const onDragEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const vy = e.nativeEvent.velocity?.y ?? 0;
    if (Math.abs(vy) < 0.05) onMomentumEnd(e);
  };

  const scrollTo = (index: number) => {
    listRef.current?.scrollToOffset({ offset: index * ITEM_HEIGHT, animated: true });
    applyIndex(index);
  };

  const handleContinue = () => {
    // Continue confirms the row in the middle, even when the wheel never
    // moved: the device's language is only a guess until the user says so,
    // and the launch route sends an unconfirmed guess back to this screen.
    const lang = WHEEL_LANGUAGES[currentIndex.current] ?? activeLanguage;
    setLanguage(lang);
    navigation.navigate('PrivacyConsent' as never);
  };

  const onScroll = useMemo(
    () => Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true }),
    [scrollY],
  );

  const renderItem = ({ item, index }: { item: string; index: number }) => {
    const center = index * ITEM_HEIGHT;
    const inputRange = [center - 2 * ITEM_HEIGHT, center - ITEM_HEIGHT, center, center + ITEM_HEIGHT, center + 2 * ITEM_HEIGHT];
    const opacity = scrollY.interpolate({ inputRange, outputRange: [0.28, 0.5, 1, 0.5, 0.28], extrapolate: 'clamp' });
    const scale = scrollY.interpolate({ inputRange, outputRange: [0.78, 0.86, 1, 0.86, 0.78], extrapolate: 'clamp' });
    // The English name only shows for the row in the middle.
    const captionOpacity = scrollY.interpolate({
      inputRange: [center - ITEM_HEIGHT / 2, center, center + ITEM_HEIGHT / 2],
      outputRange: [0, 1, 0],
      extrapolate: 'clamp',
    });
    const isActive = item === activeLanguage;
    return (
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => scrollTo(index)}
        style={styles.row}
        accessibilityRole="button"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={`${pickName(item, LANGUAGE_NAMES)} (${pickName(item, LANGUAGE_NAMES_EN, 'en')})`}
        testID={`lang-row-${item}`}
      >
        <Animated.View style={[styles.rowInner, { opacity, transform: [{ scale }] }]}>
          <Text style={[styles.rowName, { color: p.text }]}>{pickName(item, LANGUAGE_NAMES) ?? item.toUpperCase()}</Text>
          <Animated.Text style={[onbType.kicker, styles.rowCaption, { color: p.kicker, opacity: captionOpacity }]}>
            {(pickName(item, LANGUAGE_NAMES_EN, 'en') ?? item).toUpperCase()}
          </Animated.Text>
        </Animated.View>
      </TouchableOpacity>
    );
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.header}>
          <HoloOrb size={58} testID="lang-orb" />
          <Text style={[onbType.kicker, styles.kicker, { color: p.kicker }]}>{t('languageSelection.kicker').toUpperCase()}</Text>
          <Text style={[onbType.pageTitle, styles.title, { color: p.text }]} testID="lang-title">
            {t('languageSelection.title')}
          </Text>
        </View>

        <View style={styles.wheelRegion}>
          <View style={styles.wheel}>
            <View
              pointerEvents="none"
              style={[styles.selection, { borderColor: 'rgba(46, 197, 182, 0.55)', backgroundColor: 'rgba(46, 197, 182, 0.06)' }]}
            />
            <Animated.FlatList
              ref={listRef}
              data={WHEEL_LANGUAGES}
              keyExtractor={(item) => item}
              renderItem={renderItem}
              showsVerticalScrollIndicator={false}
              snapToInterval={ITEM_HEIGHT}
              decelerationRate="fast"
              bounces={false}
              initialScrollIndex={initialIndex}
              getItemLayout={(_, index) => ({ length: ITEM_HEIGHT, offset: ITEM_HEIGHT * index, index })}
              contentContainerStyle={{ paddingVertical: WHEEL_PADDING }}
              onScroll={onScroll}
              scrollEventThrottle={16}
              onMomentumScrollEnd={onMomentumEnd}
              onScrollEndDrag={onDragEnd}
              extraData={activeLanguage}
              testID="lang-wheel"
            />
          </View>
          <Text style={[onbType.rowSubtitle, styles.hint, { color: p.faint }]} testID="lang-hint">
            {t('languageSelection.hint', { count: SUPPORTED_LANGUAGES.length })}
          </Text>
        </View>

        <OnboardingFooter>
          <OnboardingCta title={t('common.continue')} onPress={handleContinue} testID="lang-continue" />
        </OnboardingFooter>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  kicker: {
    marginTop: spacing.base,
    marginBottom: spacing.sm,
  },
  title: {
    textAlign: 'center',
    fontSize: 26,
    lineHeight: 32,
  },
  wheelRegion: {
    flex: 1,
    justifyContent: 'flex-start',
    paddingTop: spacing.xl,
  },
  wheel: {
    height: WHEEL_HEIGHT,
    justifyContent: 'center',
  },
  selection: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    top: WHEEL_PADDING,
    height: ITEM_HEIGHT,
    borderRadius: ITEM_HEIGHT / 2,
    borderWidth: 1,
  },
  row: {
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowInner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowName: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '600',
  },
  rowCaption: {
    marginTop: 2,
  },
  hint: {
    textAlign: 'center',
    marginTop: spacing.base,
  },
});
