/**
 * Holo's find (mockups `docs/mockups/holo-feels-real.png`, panel 8, and
 * `docs/mockups/holo-find-collection.png`): today's tip on a card (№, the tip,
 * why it fits the fridge, Save), then the collection: "saved of total", a
 * progress bar and the saved finds only, newest first. A saved card opens in
 * place to its full text. Opens from Holo's fallback line and Profile
 * "Holo's finds". Every plan. Without tips the screen has nothing to show
 * and goes back.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { FitText } from '@/components/ui/FitText';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useAuthStore } from '@/store/useAuthStore';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { MOTION_DURATION, SCREEN_IN_TIMING } from '@/theme/motion';
import { inSentence, tipText, type FindReason, type HoloTip } from '@/find/find';
import { useFindReason, useHoloFind, useHoloFindData, useTodaysFind } from '@/find/useHoloFind';

/** The turquoise strengths the NoteCard already uses. */
const TINT = (light: boolean) => (light ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)');
const TINT_BORDER = (light: boolean) => (light ? 'rgba(50, 192, 181, 0.28)' : 'rgba(50, 192, 181, 0.32)');
/** Dark only; light uses the theme card and the tints above. */
const GLASS = 'rgba(255, 255, 255, 0.05)';
const GLASS_BORDER = 'rgba(255, 255, 255, 0.09)';
const NEWEST = 'rgba(50, 192, 181, 0.07)';
const NEWEST_BORDER = 'rgba(50, 192, 181, 0.45)';
const SAVED_FILL = 'rgba(50, 192, 181, 0.14)';
const BAR_HEIGHT = 4;

export const HolosFindScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const focused = useIsFocused();
  const reduceMotion = useReduceMotion();
  const language = (i18n.language || 'en').split(/[-_]/)[0];
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const { tips, saved } = useHoloFindData(focused);
  const today = useTodaysFind(focused);
  const toggleSave = useHoloFind((s) => s.toggleSave);
  const { getTranslatedName } = useProductTranslation([]);
  const [openId] = useState<string | null>(route.params?.tipId ?? null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());

  const opened = useMemo(() => (openId && tips ? tips.find((x) => x.id === openId) ?? null : null), [openId, tips]);
  const openedReason = useFindReason(opened);
  const tip = opened ?? today?.tip ?? null;
  const reason: FindReason = opened ? openedReason : today?.reason ?? null;
  const isSaved = !!tip && !!saved?.includes(tip.id);
  const savedTips = useMemo(() => {
    if (!tips || !saved) return [];
    const byId = new Map(tips.map((x) => [x.id, x]));
    return saved.map((id) => byId.get(id)).filter((x): x is HoloTip => !!x);
  }, [tips, saved]);
  const savedCount = savedTips.length;
  const total = tips?.length ?? 0;
  const loaded = !!tips && saved !== null;

  const ratio = total > 0 ? savedCount / total : 0;
  const fill = useSharedValue(ratio);
  const trackWidth = useSharedValue(0);
  const settled = useRef(false);
  useEffect(() => {
    if (!settled.current || reduceMotion) {
      fill.value = ratio;
      if (loaded) settled.current = true;
      return;
    }
    fill.value = withTiming(ratio, SCREEN_IN_TIMING);
  }, [ratio, loaded, reduceMotion, fill]);
  const fillStyle = useAnimatedStyle(() => ({ width: fill.value * trackWidth.value }));

  useEffect(() => {
    if (focused && tips && tips.length === 0) navigation.goBack();
  }, [focused, tips, navigation]);

  const onSave = () => {
    if (!userId || !tip) return;
    if (!isSaved) setFresh((s) => new Set(s).add(tip.id));
    void toggleSave(userId, tip.id);
  };

  const toggleExpanded = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const reasonText = !reason ? null : reason.kind === 'both' ? t('find.reason_both') : t('find.reason_item', { item: inSentence(getTranslatedName(reason.item) || reason.item, language) });

  const header = (
    <>
      {tip ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: TINT_BORDER(light) }]} testID="find-card">
          <View style={styles.cardTop}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} numberOfLines={1} testID="find-eyebrow">
              {t('find.eyebrow', { n: tip.n })}
            </Text>
            <HoloDisc size={40} />
          </View>
          <Text style={[styles.tip, { color: colors.text }]} testID="find-text">
            {tipText(tip, language)}
          </Text>
          {reasonText ? (
            <Text style={[styles.reason, { color: colors.textSecondary }]} testID="find-reason">
              {reasonText}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button
              title={isSaved ? t('find.saved') : t('find.save')}
              icon={isSaved ? 'checkmark' : undefined}
              size="small"
              onPress={onSave}
              disabled={!userId || saved === null}
              style={isSaved ? [styles.savedButton, { backgroundColor: light ? TINT(true) : SAVED_FILL, borderColor: light ? TINT_BORDER(true) : NEWEST_BORDER }] : undefined}
              textStyle={isSaved ? { color: colors.deepTurquoise } : undefined}
            />
          </View>
        </View>
      ) : null}

      {tips && tips.length > 0 ? (
        <View testID="find-collection">
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('find.collection_title')}</Text>
            <Text style={[styles.count, { color: colors.textTertiary }]} testID="find-count">
              {t('find.collection_count', { saved: savedCount, total })}
            </Text>
          </View>
          <View
            style={[styles.track, { backgroundColor: colors.divider }]}
            onLayout={(e) => {
              trackWidth.value = e.nativeEvent.layout.width;
            }}
            testID="find-progress"
          >
            <Animated.View style={[styles.fill, { backgroundColor: colors.deepTurquoise, shadowColor: colors.deepTurquoise }, fillStyle]} />
          </View>
        </View>
      ) : null}
    </>
  );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="find-back">
            <Ionicons name="chevron-back" size={26} color={colors.textSecondary} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {t('find.title')}
            </FitText>
          </View>
        </View>

        <FlatList
          data={tips && tips.length > 0 ? savedTips : []}
          keyExtractor={(x) => x.id}
          ListHeaderComponent={header}
          ListEmptyComponent={
            loaded && total > 0 ? (
              <Text style={[styles.empty, { color: colors.textTertiary }]} testID="find-empty">
                {t('find.collection_empty')}
              </Text>
            ) : null
          }
          ItemSeparatorComponent={Separator}
          renderItem={({ item, index }) => {
            const open = expanded.has(item.id);
            const newest = index === 0;
            const surface = light
              ? newest
                ? { backgroundColor: TINT(true), borderColor: TINT_BORDER(true) }
                : { backgroundColor: colors.card, borderColor: colors.cardBorder }
              : newest
                ? { backgroundColor: NEWEST, borderColor: NEWEST_BORDER }
                : { backgroundColor: GLASS, borderColor: GLASS_BORDER };
            return (
              <Animated.View
                entering={!reduceMotion && fresh.has(item.id) ? FadeIn.duration(MOTION_DURATION.screenIn) : undefined}
                exiting={reduceMotion ? undefined : FadeOut.duration(MOTION_DURATION.screenOut)}
              >
                <TouchableOpacity
                  onPress={() => toggleExpanded(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t('find.tile', { n: item.n })}
                  accessibilityState={{ expanded: open }}
                  style={[styles.savedCard, surface]}
                  testID={`find-saved-${item.n}`}
                >
                  <Text style={[styles.savedN, { color: colors.deepTurquoise }]}>{`№${item.n}`}</Text>
                  <Text style={[styles.savedText, { color: colors.text }]} numberOfLines={open ? undefined : 2} testID={`find-saved-text-${item.n}`}>
                    {tipText(item, language)}
                  </Text>
                </TouchableOpacity>
              </Animated.View>
            );
          }}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          testID="find-screen"
        />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const Separator = () => <View style={styles.separator} />;

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layout.screenPadding, paddingTop: spacing.md },
  headerText: { flex: 1, marginLeft: spacing.sm, marginRight: spacing.md },
  title: { ...textStyles.h1, fontSize: 28, fontWeight: '700', letterSpacing: -0.4 },
  content: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.lg, paddingBottom: 140 },
  card: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.lg },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', flex: 1, marginRight: spacing.md },
  tip: { ...textStyles.h3, fontWeight: '700', marginTop: spacing.md },
  reason: { ...textStyles.caption, marginTop: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.lg },
  savedButton: { borderWidth: 1, shadowOpacity: 0, elevation: 0 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginTop: spacing.xl, marginBottom: spacing.md },
  sectionTitle: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', flexShrink: 1 },
  count: { ...textStyles.caption },
  track: { height: BAR_HEIGHT, borderRadius: borderRadius.round, marginBottom: spacing.md },
  fill: { height: BAR_HEIGHT, borderRadius: borderRadius.round, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.6, shadowRadius: spacing.xs },
  empty: { ...textStyles.caption },
  separator: { height: spacing.md },
  savedCard: { borderRadius: borderRadius.medium, borderWidth: 1, padding: spacing.md },
  savedN: { ...textStyles.micro, fontWeight: '600' },
  savedText: { ...textStyles.body, marginTop: spacing.xs },
});
