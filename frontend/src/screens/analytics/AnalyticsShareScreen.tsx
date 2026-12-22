/**
 * Share a report as a picture (12 Oct; mockups `docs/shares`): the person's
 * own stories — their numbers, products, recipes, fridge, plate and badge — in
 * a swipeable row, light or dark for the picture, Save to the photo library or
 * Share through the system sheet at 1080 × 1920. "Share as text" keeps the
 * previous plain-text share.
 *
 * Each story is drawn at its design size and scaled down to fit the page; the
 * capture reads the unscaled view, so the picture is the same on every phone.
 */

import React, { useMemo, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import { useTheme } from '@/hooks/useTheme';
import { holoToast } from '@/store/useHoloToastStore';
import { useAnalyticsStore } from '@/analytics/useAnalyticsStore';
import { useAnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { useRecipePhotos } from '@/analytics/useRecipePhotos';
import { useExampleRecipeImages } from '@/widgets/data/recipes';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { rankHoloForLevel } from '@/achievements/rankArt';
import { buildStoryCards, storyFileName, type StoryScheme } from '@/analytics/share/storyCards';
import { useStoryExtras } from '@/analytics/share/useStoryExtras';
import { STORY_HEIGHT, STORY_WIDTH, StoryCardView } from '@/analytics/share/StoryCardView';
import { captureStory, saveStoryFile, shareStoryFile } from '@/analytics/share/exportStory';
import type { RootStackParamList } from '@/navigation/types';
import { borderRadius, spacing, textStyles } from '@/theme';

const SCHEMES: readonly StoryScheme[] = ['light', 'dark'];
/** The id InventoryScreen / CategoryItemsScreen log a "Make my recipe" cook with. */
const MAKE_MY_RECIPE_ID = 'make-my-recipe';

export const AnalyticsShareScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'AnalyticsShare'>>();
  const { answers, headline, text } = route.params;
  const colors = useTheme().colors;
  const format = useAnalyticsFormat();
  const { width } = useWindowDimensions();
  const data = useAnalyticsStore((s) => s.byPeriod[answers.period])?.data;

  const extras = useStoryExtras(format);
  const level = useAchievementsV2((s) => s.data?.summary?.level ?? 1);
  const holo = rankHoloForLevel(level);
  const cards = useMemo(() => (data ? buildStoryCards(data, { answers, headline, fmt: format, extras }) : []), [data, answers, headline, format, extras]);
  const range = data ? format.range(data.range.fromDate, data.range.toDate) : '';
  const recipeIds = useMemo(
    () => [...new Set(cards.flatMap((c) => (c.kind === 'fromFridge' ? [c.recipeId] : c.kind === 'dinners' ? c.rows.map((r) => r.recipeId) : c.kind === 'statement' ? c.recipeIds ?? [] : [])))],
    [cards],
  );
  const recipePhotos = useRecipePhotos(recipeIds);
  const photos = useMemo(() => Object.fromEntries(Object.entries(recipePhotos).flatMap(([id, p]) => (p.libraryPhoto ? [[id, p.image]] : []))), [recipePhotos]);
  // A cook with no library photo ("Make my recipe", a dish Holo wrote) shows one of our recipe photos (Mariia, 13 Oct).
  const ourPhotos = useExampleRecipeImages(true, 12);
  // The same call brings the titles in the app language; a cook keeps the name it was logged with (13 Oct).
  // "Make my recipe" has no library row: its name was stored in the language of the day it was cooked.
  const titles = useMemo(
    () => ({ ...Object.fromEntries(Object.entries(recipePhotos).flatMap(([id, p]) => (p.title ? [[id, p.title]] : []))), [MAKE_MY_RECIPE_ID]: t('selectedItems.makeMyRecipe') }),
    [recipePhotos, t],
  );

  const [scheme, setScheme] = useState<StoryScheme>(colors.scheme === 'light' ? 'light' : 'dark');
  const [index, setIndex] = useState(0);
  const [stageHeight, setStageHeight] = useState(0);
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);
  const views = useRef<(View | null)[]>([]);

  // Fit the 360 × 640 story inside the stage, whichever side is tighter.
  const scale = Math.min((width - spacing.lg * 2) / STORY_WIDTH, stageHeight > 0 ? (stageHeight - spacing.md * 2) / STORY_HEIGHT : Infinity, 1);
  const cardW = Math.round(STORY_WIDTH * scale);
  const cardH = Math.round(STORY_HEIGHT * scale);

  const onStageLayout = (e: LayoutChangeEvent) => setStageHeight(e.nativeEvent.layout.height);
  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.max(0, Math.min(cards.length - 1, Math.round(e.nativeEvent.contentOffset.x / width))));

  const shareText = () => Share.share({ message: text }).catch(() => {});

  const capture = async () => {
    const view = views.current[index];
    const card = cards[index];
    if (!view || !card || !data) return null;
    return captureStory(view, storyFileName(card, data));
  };

  const onShare = async () => {
    if (busy) return;
    setBusy('share');
    try {
      const uri = await capture();
      const shared = uri ? await shareStoryFile(uri, t('analytics.share.title')) : false;
      // A build without the picture modules still shares the report's words.
      if (!shared) await shareText();
    } finally {
      setBusy(null);
    }
  };

  const onSave = async () => {
    if (busy) return;
    setBusy('save');
    try {
      const uri = await capture();
      const result = uri ? await saveStoryFile(uri) : 'unavailable';
      if (result === 'saved') holoToast.success(t('analytics.share.saved'));
      else if (result === 'denied') Alert.alert(t('analytics.share.saveDenied'));
      else Alert.alert(t('analytics.share.saveFailed'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <SettingsPageHeader title={t('analytics.share.title')} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="analytics-share" />
        </View>

        <View style={styles.stage} onLayout={onStageLayout}>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScrollEnd} testID="share-pager">
            {cards.map((card, i) => (
              <View key={`${card.kind}-${i}`} style={[styles.page, { width }]}>
                <View style={[styles.preview, { width: cardW, height: cardH, borderColor: colors.cardBorder }]}>
                  <View style={{ width: STORY_WIDTH, height: STORY_HEIGHT, transform: [{ translateX: (cardW - STORY_WIDTH) / 2 }, { translateY: (cardH - STORY_HEIGHT) / 2 }, { scale }] }}>
                    <StoryCardView
                      ref={(v) => {
                        views.current[i] = v;
                      }}
                      card={card}
                      scheme={scheme}
                      range={range}
                      t={t}
                      photos={photos}
                      fallbackPhotos={ourPhotos}
                      titles={titles}
                      holo={holo}
                      testID={`share-card-${i}`}
                    />
                  </View>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>

        <View style={styles.controls}>
          <View style={styles.dots} testID="share-dots">
            {cards.map((card, i) => (
              <View key={`${card.kind}-${i}`} style={[styles.dot, { backgroundColor: i === index ? colors.deepTurquoise : colors.divider }]} />
            ))}
          </View>

          <View style={[styles.segment, { borderColor: colors.cardBorder }]} testID="share-scheme">
            {SCHEMES.map((s) => {
              const on = s === scheme;
              return (
                <TouchableOpacity
                  key={s}
                  onPress={() => setScheme(s)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[styles.segmentItem, on && { backgroundColor: colors.deepTurquoise }]}
                  testID={`share-scheme-${s}`}
                >
                  <Text style={[styles.segmentText, { color: on ? colors.luxuryBlack : colors.textSecondary }]}>{t(`analytics.share.scheme.${s}`)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Button wraps its touchable in an Animated.View, so `flex: 1` has to sit on a wrapper to split the row.
              Save is the solid primary; Share is the outlined secondary on a glass pane (blur on iOS, a translucent
              fill elsewhere), so its label reads over ScreenBackground's bottom-left orb. */}
          <View style={styles.actions}>
            <View style={styles.action}>
              <Button title={t('analytics.share.save')} onPress={onSave} size="small" loading={busy === 'save'} disabled={!cards.length} />
            </View>
            <View style={[styles.action, styles.glass]}>
              {Platform.OS === 'ios' && (
                <BlurView intensity={40} tint={colors.scheme === 'light' ? 'light' : 'dark'} style={StyleSheet.absoluteFill} />
              )}
              <Button
                title={t('analytics.share.share')}
                onPress={onShare}
                variant="secondary"
                size="small"
                loading={busy === 'share'}
                disabled={!cards.length}
                style={{ backgroundColor: colors.scheme === 'light' ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.08)' }}
              />
            </View>
          </View>

          <TouchableOpacity onPress={shareText} accessibilityRole="button" style={styles.asText} testID="share-as-text">
            <Text style={[styles.link, { color: colors.deepTurquoise }]}>{t('analytics.share.asText')}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  stage: { flex: 1, justifyContent: 'center' },
  page: { alignItems: 'center', justifyContent: 'center' },
  preview: { borderRadius: borderRadius.large, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  controls: { paddingHorizontal: spacing.lg, paddingBottom: spacing['2xl'] },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3 },
  segment: { flexDirection: 'row', alignSelf: 'center', borderWidth: 1, borderRadius: borderRadius.round, padding: 3, marginTop: spacing.md },
  segmentItem: { paddingHorizontal: spacing.base, paddingVertical: spacing.xs, borderRadius: borderRadius.round },
  segmentText: { ...textStyles.caption, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.base },
  action: { flex: 1 },
  glass: { borderRadius: borderRadius.medium, overflow: 'hidden' },
  asText: { alignSelf: 'center', marginTop: spacing.md },
  link: { ...textStyles.action },
});
