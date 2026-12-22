/**
 * Home v2 (S15, Part C2, reference `home-widgets.jpg`): header with the
 * wordmark, greeting and the header Holo (opens "Here's what I'd do now"),
 * the guide banner, the stacked widget list and the "+" quick actions. The
 * fridge body that used to live here is its own page now (`InventoryScreen`).
 *
 * Tab screens never unmount: data loads and the guide fetch are gated with
 * `useSafeIsFocused`. Nothing here mutates data; every tap opens a screen.
 */

import { HOME_GAP } from '@/theme/spacing';
import { useHomeCards } from '@/home/homeCards';
import { useUserCurrency } from '@/achievements/useSavingsCurrency';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useNavigation, useScrollToTop } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { WinterHomeCard } from '@/components/season/WinterHomeCard';
import { AdventRow } from '@/components/season/AdventRow';
import { useWinterOn } from '@/season/winter';
import { TrainerBubbleHost } from '@/components/trainer/bubble/TrainerBubbleHost';
import { Logo } from '@/components/ui/Logo';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';
import { GuideCard } from '@/components/holo/GuideCard';
import { HoloTrigger, WAKE_MS, WAVE_MS, type HoloReaction } from '@/components/holo/HoloTrigger';
import { SuggestionBubbles, type HoloBubbleItem } from '@/components/holo/SuggestionBubbles';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { headerHoloArt } from '@/mood/holoArt';
import { rankForLevel } from '@/achievements/catalog';
import { WhatIdDoSheet } from '@/components/holo/WhatIdDoSheet';
import { QUICK_ACTIONS_FAB_SIZE, QuickActionsFab } from '@/components/holo/QuickActionsFab';
import { QuickFridgeCard, useQuickFridgeFirstMoment } from '@/components/onboarding/QuickFridgeCard';
import { FirstWeekCard } from '@/components/firstweek/FirstWeekCard';
import { CookNowButton } from '@/components/home/CookNowButton';
import { FridgeCheckCard } from '@/components/home/FridgeCheckCard';
import { AcademyHomeCardView, openAcademyCard, useAcademyHomeCard } from '@/components/academy/AcademyHomeCard';
import { TrainerWidgetCard, useTrainerWidget } from '@/components/academy/home/AcademyHomeWidgets';
import { CoachHomeCardView, useCoachHome } from '@/components/coach/CoachHomeCard';
import { TrainerHomePill } from '@/components/trainer/TrainerHomePill';
import { TrainerPlanCard } from '@/components/trainer/TrainerPlanCard';
import { WidgetHost } from '@/widgets/WidgetHost';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { scrollActivityProps } from '@/hooks/scrollActivity';
import { useHideOnScroll } from '@/hooks/useHideOnScroll';
import { isFeatureEnabled } from '@/services/featureFlags';
import { FOCUS_REFRESH_MAX_AGE_MS } from '@/utils/focusRefresh';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useHoloFallbacks, useYesterdayKnown } from '@/guide/useHoloFallback';
import { nextTapLine, tapLines, type TapLine } from '@/guide/tapLines';
import { rememberText, tapText } from '@/guide/copy';
import { FALLBACK_ICON } from '@/guide/fallback';
import { REMEMBER_CLOSE_MS, rememberDue, rememberLine } from '@/guide/remember';
import { inFirstWeek } from '@/firstweek/quest';
import { runFallbackTarget } from '@/guide/navigate';
import { useUserStore } from '@/store/useUserStore';
import { requestStoreReview } from '@/store/useFeedbackStore';
import { hasUnseen, useGuideStore } from '@/guide/store';
import type { Card as GuideCardModel } from '@/guide/rules';
import { useCheckinEntry } from '@/checkin/useCheckinEntry';
import { withCheckinEntry } from '@/checkin/entry';
import { useCheckinStore } from '@/checkin/useCheckinStore';
import { layout, spacing, textStyles } from '@/theme';
import { greetingName } from './greetingName';
import { intlLocale } from '@/i18n/intlLocale';
import { FlamePill } from '@/components/streak/StreakFlame';
import { StreakSheet } from '@/components/streak/StreakSheet';
import { StreakUnlockBubble } from '@/components/streak/StreakUnlockBubble';
import { rewardFor, rewardRecipeId } from '@/streak/rewards';
import { currentCount, dayKey, useStreakStore } from '@/streak/useStreakStore';
import { prefetchStreakRecipeImage, streakRecipeImageUri, useStreakRecipes } from '@/streak/useStreakRecipes';
import { nextLockedReward } from '@/streak/view';
import { installFirstWeekTracker, useFirstWeekCardOn } from '@/firstweek/progress';
import { useHomeTourBaseline } from '@/firstweek/homeTour';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { TourScrollHost } from '@/features/tour/TourScrollHost';
import { useTourStore } from '@/features/tour/useTourStore';
import { useHoloMood } from '@/mood/useHoloMood';
import { dayPart, isUrgentLine, moodLineId, MORNING_FROM_HOUR, type MoodLine } from '@/mood/holoMood';
import { useMoodHydrated, useMoodStore } from '@/mood/useMoodStore';
import { moodLook } from '@/mood/look';
import { RitualsCard } from '@/components/rituals/RitualsCard';
import { TodayWithHoloCard, firstToUse, type TodayLesson } from '@/components/home/TodayWithHoloCard';
import { FromHolosWorldCard } from '@/components/home/FromHolosWorldCard';
import { rescueIdea } from '@/rescue/mission';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { normalizePlanId } from '@/features/subscription/plans';
import { useRituals } from '@/rituals/useRituals';
import { installRitualTracker } from '@/rituals/tracker';
import { RITUAL_COUNT } from '@/rituals/rituals';
import { glowLine, newlyDone, type GlowLine, type RitualKey, type SeenRituals } from '@/rituals/celebrate';
import { useRitualsStore } from '@/rituals/useRitualsStore';
import { HoloGlowOverlay } from '@/components/rituals/HoloGlowOverlay';
import { WeekRecapCard } from '@/components/recap/WeekRecapCard';
import { useWeekRecap } from '@/recap/useWeekRecap';
import { useRecapStore } from '@/recap/useRecapStore';
import { openInventory } from '@/widgets/links';
import { useWidgetLayoutStore } from '@/widgets/useWidgetLayoutStore';
import { onHome } from '@/widgets/layout';
import { translateProductName } from '@/utils/productNameTranslation';

const TAB_BAR_HEIGHT = 68;
const CHECKIN_AFTER_SHEET_MS = 350;
/** The header Holo's line fades by itself after this long (mockup holo-reactions.png 1). */
const TAP_LINE_MS = 4000;
/** A pat: "Thank you." stays this long, and Holo takes one pat a minute (mockup holo-feels-real.png 5). */
const PAT_THANKS_MS = 2000;
const PAT_COOLDOWN_MS = 60_000;
/** The pat's soft double pulse. */
const PAT_PULSE_GAP_MS = 120;

/** What the header Holo's bubble shows: one line, with or without the "Here's what I'd do now" pill. */
interface HeaderBubble {
  anchor: LayoutRectangle;
  item: HoloBubbleItem;
  footer: boolean;
  closeMs: number;
  testID: string;
}
/** One icon per kind of Holo's line. */
function moodIcon(line: MoodLine): HoloBubbleItem['icon'] {
  if (line.key.startsWith('home.mood.today.')) return 'alarm-outline';
  if (line.key.startsWith('home.mood.soon.')) return 'leaf-outline';
  if (line.action === 'checkin' || line.key === 'home.mood.asleep') return 'moon-outline';
  if (line.key === 'home.mood.sleepy') return 'bed-outline';
  if (line.key === 'guide.fallback.morning') return 'sunny-outline';
  return 'sparkles-outline';
}

/** A ritual's pop plays out before Holo glows for three of three. */
const RITUAL_CELEBRATE_MS = 800;

export function timeOfDayKey(hour: number): 'morning' | 'afternoon' | 'evening' {
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

export const HomeV2Screen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const insets = useSafeAreaInsets();
  const isFocused = useSafeIsFocused();
  const fabHide = useHideOnScroll(isFocused);
  const user = useAuthStore((s) => s.user);
  const fetchItems = useInventoryStore((s) => s.fetchItems);
  const guideOn = isFeatureEnabled('holo_guide') && isFeatureEnabled('holo_guide_v2');
  const loadGuide = useGuideStore((s) => s.load);
  const homeCards = useGuideStore((s) => s.cards.home);
  const unseen = useGuideStore((s) => hasUnseen(s, 'home'));
  const [sheetOpen, setSheetOpen] = useState(false);
  const checkinEntry = useCheckinEntry(isFocused && guideOn);
  const sheetCards = useMemo(() => withCheckinEntry(homeCards, checkinEntry), [homeCards, checkinEntry]);
  const openCheckin = useCheckinStore((s) => s.openSheet);
  const onSheetAction = useCallback(
    (card: GuideCardModel) => {
      if (card.type !== 'evening_checkin') return false;
      // iOS cannot present a Modal while the sheet's own Modal is still closing.
      setTimeout(() => openCheckin(String(card.params.day)), CHECKIN_AFTER_SHEET_MS);
      return true;
    },
    [openCheckin],
  );
  // Tap the active bottom-tab icon again to scroll back to top (same as the other tabs).
  const scrollViewRef = useRef<ScrollView>(null);
  useScrollToTop(scrollViewRef);

  // Before 06:00 the header says good night (Holo is asleep till morning).
  const hour = new Date().getHours();
  const greeting = useMemo(
    () => (hour < MORNING_FROM_HOUR ? t('home.greeting_night', { name: '' }) : t('home.greeting', { timeOfDay: t(`home.${timeOfDayKey(hour)}`), name: '' })).replace(' 🌿', ''),
    [t, hour],
  );
  // The header Holo is Holo at the person's rank (12 Oct); level 1 until the summary arrives.
  const level = useAchievementsV2((s) => s.data?.summary?.level ?? 1);
  // Reference `home-widgets.jpg` greets by first name ("Mariia"), one line.
  // The saved profile name comes first, as on Profile and in Holo chat; 'User'
  // is the store's own placeholder for "no name yet".
  const savedName = useUserStore((s) => s.profile?.fullName);
  const userName = useMemo(
    () =>
      greetingName(
        {
          fullName: savedName && savedName !== 'User' ? savedName : user?.user_metadata?.full_name,
          username: user?.user_metadata?.username,
          email: user?.email,
        },
        t('home.friend', { defaultValue: 'Friend' }),
      ),
    [savedName, user, t],
  );

  // The widgets read the inventory store; keep it fresh the way the old Home did.
  // Only when the list is older than the window: every mutation already refreshes
  // the store itself, so a tab switch within the window has nothing new to load.
  useEffect(() => {
    if (!isFocused || !user) return;
    fetchItems(user.id, { maxAgeMs: FOCUS_REFRESH_MAX_AGE_MS });
  }, [isFocused, user, fetchItems]);

  useEffect(() => {
    if (isFocused && guideOn) void loadGuide('home');
  }, [isFocused, guideOn, loadGuide]);

  // First week: notes the Inventory and Achievements visits (days 2 and 5).
  useEffect(() => installFirstWeekTracker(), []);
  // Today with Holo: notes the day's "Look inside" and brings the card back when the app is opened again.
  useEffect(() => installRitualTracker(), []);
  // The Home hand tour is for new accounts; older ones have it marked seen once.
  useHomeTourBaseline();
  // H2: a new account's empty fridge opens "What's in your fridge?" once, by itself.
  useQuickFridgeFirstMoment(isFocused);

  const openSheet = useCallback(() => {
    if (guideOn) setSheetOpen(true);
    else navigation.popTo('Main', { screen: 'Holo' });
  }, [guideOn, navigation]);

  // Today with Holo: three rituals under the header; all three make Holo glow.
  // In the first week the "Day X of 7" card is Home's one progress card.
  const rituals = useRituals(isFocused);
  const firstWeekCardOn = useFirstWeekCardOn();
  const openTonight = useCallback(() => openCheckin(dayKey(new Date())), [openCheckin]);
  // The Sunday recap takes the rituals card's place from Sunday 10:00 to the end of Monday.
  const recap = useWeekRecap(isFocused && !firstWeekCardOn);
  const closeRecap = useRecapStore((s) => s.close);
  const currencyCode = useUserCurrency();

  // Living Holo: the header Holo's glow, and his line in his own bubble. The bubble opens by itself
  // once each time the line changes; a tap shows the current line first. An urgent line (something
  // ends today, tonight's check-in) keeps an amber dot and the watchful glow until a tap shows it.
  // Holo's day: asleep 23:00–05:59 until a tap wakes him for this Home visit; brighter in the morning.
  const [awake, setAwake] = useState(false);
  const mood = useHoloMood(isFocused, (rituals?.done ?? 0) >= RITUAL_COUNT, awake);
  const asleep = mood?.mood === 'asleep';
  const moodLine = mood?.line ?? null;
  const moodLineKey = moodLine ? moodLineId(moodLine, dayKey(new Date())) : null;
  const linesShown = useMoodStore((s) => s.linesShown);
  const lineSeen = useMoodStore((s) => s.lineSeen);
  const markLineShown = useMoodStore((s) => s.markLineShown);
  const markLineSeen = useMoodStore((s) => s.markLineSeen);
  const moodAlert = isUrgentLine(moodLine) && lineSeen !== moodLineKey;
  // The watchful glow belongs to the dot; asleep, he keeps the sleeping look and only the dot shows.
  const lookMood = !mood || asleep ? (mood?.mood ?? null) : moodAlert ? 'watchful' : mood.mood === 'watchful' ? 'calm' : mood.mood;
  const look = moodLook(lookMood, colors, dayPart(new Date()));
  // Phase 5: asleep, the season or the rank. No birthday is stored yet, so that picture stays off.
  const winter = useWinterOn();
  const holoArt = headerHoloArt(level, new Date(), { asleep, birthday: null });
  const tourOnHome = useTourStore((s) => s.active?.pageId === 'home');
  // Hidden by the user, the Today with Holo card is back the next time the app is opened.
  const ritualsHiddenDay = useRitualsStore((s) => s.hiddenDay);
  const hideRitualsForDay = useRitualsStore((s) => s.hideForDay);
  // H5: on a day with something ending, Today with Holo is the item to use first, a recipe with it and
  // the next short lesson; the rituals card keeps the calm days. Hidden by the same cross, until the app is opened again.
  const homeItems = useInventoryStore((s) => s.items);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const useFirst = useMemo(() => firstToUse(homeItems ?? []), [homeItems, isFocused]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const useFirstIdea = useMemo(() => {
    if (!useFirst) return null;
    try {
      // Required lazily: the recipe rotation's graph is large (and Home's tests mock around it).
      const { cachedForYouRecipes } = require('@/recipes/rotation') as typeof import('@/recipes/rotation');
      return rescueIdea(useFirst, cachedForYouRecipes());
    } catch {
      return null;
    }
  }, [useFirst, isFocused]);
  const todayPicksOn = isFeatureEnabled('home_today_picks') && !!useFirst && !firstWeekCardOn && !recap && ritualsHiddenDay !== dayKey(new Date());
  const ritualsAllowed = !!rituals && !firstWeekCardOn && !recap && !todayPicksOn && ritualsHiddenDay !== dayKey(new Date());
  const hideRituals = useCallback(() => hideRitualsForDay(dayKey(new Date())), [hideRitualsForDay]);

  // Days in a row: flame by the name opens the streak sheet; on a milestone day
  // the header Holo opens by itself with the recipe it kept.
  const streakLastDay = useStreakStore((s) => s.lastDay);
  const streakStored = useStreakStore((s) => s.count);
  const streakRestWeek = useStreakStore((s) => s.restWeek);
  const streakDays = useStreakStore((s) => s.days);
  const streakUnlocked = useStreakStore((s) => s.unlocked);
  const streakPending = useStreakStore((s) => s.pending);
  const markStreakShown = useStreakStore((s) => s.markShown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const today = useMemo(() => dayKey(new Date()), [isFocused, streakLastDay]);
  const streakCount = currentCount({ lastDay: streakLastDay, count: streakStored, restWeek: streakRestWeek }, today);
  const pendingReward = streakPending ? rewardFor(streakPending) : null;
  const { byId: streakRecipes, avoided } = useStreakRecipes();
  // In the store, so Holo's "days in a row" line can open it from another screen.
  const streakSheetOpen = useStreakStore((s) => s.sheetOpen);
  const setStreakSheetOpen = useStreakStore((s) => s.setSheetOpen);
  const [unlock, setUnlock] = useState<{ anchor: LayoutRectangle; day: number } | null>(null);
  const unlockReward = unlock ? rewardFor(unlock.day) : null;
  const unlockRecipeId = unlockReward ? rewardRecipeId(unlockReward, avoided) : null;

  // The unlock card shows the recipe's own photo only, so it is fetched while
  // the reward still waits behind the Holo dot, and the card does not open by
  // itself until the photo is in the cache. Refocusing Home retries a failed fetch.
  const primeRecipeId = unlockRecipeId ?? (pendingReward ? rewardRecipeId(pendingReward, avoided) : null);
  const primeRecipe = primeRecipeId ? streakRecipes[primeRecipeId] : undefined;
  const primeUri = streakRecipeImageUri(primeRecipe);
  const [readyUri, setReadyUri] = useState<string | null>(null);
  const photoReady = !!primeUri && readyUri === primeUri;
  useEffect(() => {
    if (!primeUri || photoReady || !isFocused) return;
    let live = true;
    void prefetchStreakRecipeImage(primeRecipe).then((ok) => {
      if (live && ok) setReadyUri(primeUri);
    });
    return () => {
      live = false;
    };
  }, [primeRecipe, primeUri, photoReady, isFocused]);

  // Tap the header Holo: he waves, then says one real thing; the next tap says the next one.
  // "Here's what I'd do now" is the pill under the line.
  const reduceMotion = useReduceMotion();
  const inventoryItems = useInventoryStore((s) => s.items);
  const shoppingLists = useShoppingListStore((s) => s.lists);
  const fallbacks = useHoloFallbacks(isFocused && guideOn);
  const [reaction, setReaction] = useState<{ kind: HoloReaction; id: number } | null>(null);
  const [headerBubble, setHeaderBubble] = useState<HeaderBubble | null>(null);
  const lastTap = useRef<{ day: string; id: string } | null>(null);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPat = useRef(0);
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
    },
    [],
  );
  const tapItem = useCallback(
    (line: TapLine): HoloBubbleItem => ({
      key: line.id,
      icon: line.icon,
      eyebrow: t('guide.bubbles_kind.none'),
      text: tapText(t, line, i18n.language),
      detail: line.linkKey ? t(line.linkKey) : null,
      arrow: !line.linkKey && !!line.target,
      onPress: () => runFallbackTarget(line.target, navigation),
    }),
    [t, i18n.language, navigation],
  );
  const moodItem = useCallback(
    (line: MoodLine): HoloBubbleItem => {
      const item = line.params?.item;
      return {
        key: `mood:${line.key}`,
        icon: moodIcon(line),
        eyebrow: t('guide.bubbles_kind.none'),
        text: t(line.key, typeof item === 'string' ? { ...line.params, item: translateProductName(item) } : line.params),
        detail: null,
        arrow: true,
        // iOS cannot present the sheet or the check-in while the bubble's own Modal is still closing.
        onPress: () => setTimeout(line.action === 'checkin' ? openTonight : openSheet, CHECKIN_AFTER_SHEET_MS),
      };
    },
    [t, openTonight, openSheet],
  );
  const moodToldThisVisit = useRef(false);
  // A tap that wakes him tells the line he has once awake, not the sleeping one.
  const moodNow = useRef<{ line: MoodLine; id: string } | null>(null);
  moodNow.current = moodLine && moodLineKey ? { line: moodLine, id: moodLineKey } : null;
  const react = useCallback((kind: HoloReaction) => setReaction((r) => ({ kind, id: (r?.id ?? 0) + 1 })), []);

  // A ritual turns done: its circle pops, the header Holo bounces once, one light tap.
  // Compared only while Home is in view, so a ritual done on another screen plays on the way back.
  // The third one, once a day, then makes Holo glow over the page.
  const seenRituals = useRef<SeenRituals | null>(null);
  const [celebrate, setCelebrate] = useState<{ key: RitualKey; id: number } | null>(null);
  // From the third ritual's pop until Holo's glow closes (or the pop ends, when he already glowed today).
  const [celebrating, setCelebrating] = useState(false);
  const glowDay = useRitualsStore((s) => s.glowDay);
  const markGlow = useRitualsStore((s) => s.markGlow);
  const [glow, setGlow] = useState<{ day: string; line: GlowLine } | null>(null);
  const closeGlow = useCallback(() => {
    setGlow(null);
    setCelebrating(false);
  }, []);
  const glowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (glowTimer.current) clearTimeout(glowTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!isFocused || !rituals) return;
    const day = dayKey(new Date());
    const { seen, fresh } = newlyDone(seenRituals.current, rituals, day);
    seenRituals.current = seen;
    if (!fresh.length || !ritualsAllowed) return;
    setCelebrate((c) => ({ key: fresh[fresh.length - 1], id: (c?.id ?? 0) + 1 }));
    react('bounce');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (rituals.done < RITUAL_COUNT) return;
    useRitualsStore.getState().stepAside(day);
    setCelebrating(true);
    if (glowTimer.current) clearTimeout(glowTimer.current);
    if (useRitualsStore.getState().glowDay === day) {
      glowTimer.current = setTimeout(() => setCelebrating(false), reduceMotion ? 0 : RITUAL_CELEBRATE_MS);
      return;
    }
    const line = glowLine(rituals);
    glowTimer.current = setTimeout(() => setGlow({ day, line }), reduceMotion ? 0 : RITUAL_CELEBRATE_MS);
  }, [isFocused, rituals, ritualsAllowed, react, reduceMotion]);
  // Three of three done in this visit: the card stays for the pop and the glow, then steps aside
  // until the app is opened again, when it shows "3 of 3". Already done when the app opens: it shows.
  // A ritual the effect above has not seen yet keeps it up, so the pop is not skipped by a frame.
  const ritualsAsideDay = useRitualsStore((s) => s.asideDay);
  const ritualsUnseen = !!rituals && !!seenRituals.current && newlyDone(seenRituals.current, rituals, dayKey(new Date())).fresh.length > 0;
  const ritualsSettled = (rituals?.done ?? 0) >= RITUAL_COUNT && !celebrating && !glow && !ritualsUnseen;
  const ritualsCardOn = ritualsAllowed && !(ritualsSettled && ritualsAsideDay === dayKey(new Date()));
  const checkinSheetOpen = useCheckinStore((s) => s.sheetDay !== null);
  const glowOn = !!glow && isFocused && !sheetOpen && !streakSheetOpen && !unlock && !headerBubble && !checkinSheetOpen;
  useEffect(() => {
    if (glowOn && glow && glowDay !== glow.day) markGlow(glow.day);
  }, [glowOn, glow, glowDay, markGlow]);

  // Holo remembers: on the first quiet Home visit of the day the bubble opens by itself once with
  // yesterday's real thing, then today's next item. Nothing from yesterday: the day passes unsaid.
  const moodReady = useMoodHydrated();
  const rememberedDay = useMoodStore((s) => s.rememberedDay);
  const markRemembered = useMoodStore((s) => s.markRemembered);
  const yesterdayKnown = useYesterdayKnown();
  const tourActive = useTourStore((s) => s.active !== null);
  const remember = useMemo(() => rememberLine(fallbacks, inventoryItems ?? [], new Date()), [fallbacks, inventoryItems]);
  const rememberOpen =
    guideOn &&
    isFocused &&
    moodReady &&
    yesterdayKnown &&
    rememberDue({
      now: new Date(),
      rememberedDay,
      today,
      firstWeek: inFirstWeek(user?.created_at),
      tourActive,
      quiet: !pendingReward && !sheetOpen && !streakSheetOpen && !unlock && !headerBubble && !checkinSheetOpen && !glow,
    });
  useEffect(() => {
    if (rememberOpen && !remember) markRemembered(today);
  }, [rememberOpen, remember, markRemembered, today]);
  const rememberReady = rememberOpen && !!remember;
  const moodBubbleDue =
    isFocused &&
    moodReady &&
    !!moodLineKey &&
    !linesShown.includes(moodLineKey) &&
    !tourOnHome &&
    !pendingReward &&
    !rememberReady &&
    !sheetOpen &&
    !streakSheetOpen &&
    !unlock &&
    !headerBubble &&
    !checkinSheetOpen &&
    !glow;

  const onHoloPress = useCallback(
    (anchor: LayoutRectangle, info?: { auto: boolean }) => {
      const auto = !!info?.auto;
      const autoMood = auto && moodBubbleDue;
      // Asleep, he wakes first (the glow fades in) and answers without the wave. A line he opens
      // with by himself leaves him asleep.
      const waking = asleep && !autoMood;
      if (waking) setAwake(true);
      if (pendingReward) {
        setUnlock({ anchor, day: pendingReward.day });
        markStreakShown();
        return;
      }
      if (rememberReady && remember) {
        markRemembered(today);
        // One bubble by itself per visit: the line waits for a tap (an urgent one keeps its dot).
        if (moodLineKey) markLineShown(moodLineKey);
        setHeaderBubble({
          anchor,
          item: {
            key: `remember:${remember.yesterday.id}`,
            icon: FALLBACK_ICON[remember.yesterday.id],
            eyebrow: t('guide.bubbles_kind.none'),
            text: rememberText(t, remember, i18n.language),
            detail: null,
            arrow: !!remember.target,
            onPress: () => runFallbackTarget(remember.target, navigation),
          },
          footer: false,
          closeMs: REMEMBER_CLOSE_MS,
          testID: 'home-remember-bubble',
        });
        return;
      }
      if (moodLine && moodLineKey && (autoMood || (!auto && !moodToldThisVisit.current))) {
        if (autoMood) {
          markLineShown(moodLineKey);
          if (isUrgentLine(moodLine)) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          setHeaderBubble({ anchor, item: moodItem(moodLine), footer: false, closeMs: TAP_LINE_MS, testID: 'home-mood-bubble' });
          return;
        }
        moodToldThisVisit.current = true;
        if (!waking) react('wave');
        if (tapTimer.current) clearTimeout(tapTimer.current);
        tapTimer.current = setTimeout(
          () => {
            const now = moodNow.current;
            if (!now) return;
            markLineSeen(now.id);
            setHeaderBubble({ anchor, item: moodItem(now.line), footer: false, closeMs: TAP_LINE_MS, testID: 'home-mood-bubble' });
          },
          reduceMotion ? 0 : waking ? WAKE_MS : WAVE_MS,
        );
        return;
      }
      if (auto) return;
      if (!guideOn) {
        openSheet();
        return;
      }
      const now = new Date();
      const day = dayKey(now);
      const lines = tapLines({ lists: shoppingLists, userId: user?.id ?? null, items: inventoryItems, now, fallbacks });
      const line = nextTapLine(lines, lastTap.current?.day === day ? lastTap.current.id : null);
      if (!line) {
        openSheet();
        return;
      }
      lastTap.current = { day, id: line.id };
      if (!waking) react('wave');
      if (tapTimer.current) clearTimeout(tapTimer.current);
      tapTimer.current = setTimeout(
        () => setHeaderBubble({ anchor, item: tapItem(line), footer: true, closeMs: TAP_LINE_MS, testID: 'home-tap-bubble' }),
        reduceMotion ? 0 : waking ? WAKE_MS : WAVE_MS,
      );
    },
    [
      asleep,
      moodBubbleDue,
      pendingReward,
      markStreakShown,
      rememberReady,
      remember,
      markRemembered,
      today,
      t,
      i18n.language,
      navigation,
      moodLine,
      moodLineKey,
      markLineShown,
      markLineSeen,
      moodItem,
      guideOn,
      openSheet,
      shoppingLists,
      user,
      inventoryItems,
      fallbacks,
      react,
      reduceMotion,
      tapItem,
    ],
  );

  // Hold the header Holo (a pat): he squishes, hearts rise, a soft double pulse; on release "Thank you.".
  // One a minute; a hold inside that minute is an ordinary tap.
  const onHoloLongPress = useCallback(() => {
    const now = Date.now();
    if (now - lastPat.current < PAT_COOLDOWN_MS) return false;
    lastPat.current = now;
    setAwake(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => {});
    }, PAT_PULSE_GAP_MS);
    return true;
  }, []);
  const onPatEnd = useCallback(
    (anchor: LayoutRectangle) => {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      setHeaderBubble({
        anchor,
        item: { key: 'pat', icon: 'heart-outline', eyebrow: t('guide.bubbles_kind.none'), text: t('guide.pat.thanks'), detail: null, arrow: false, onPress: () => {} },
        footer: false,
        closeMs: PAT_THANKS_MS,
        testID: 'home-pat-bubble',
      });
    },
    [t],
  );

  // The sheets below are Modals, which sit above every screen: a widget link or
  // a notification that opens another screen would otherwise land under them.
  useEffect(() => {
    if (isFocused) return;
    setSheetOpen(false);
    setStreakSheetOpen(false);
    setUnlock(null);
    setHeaderBubble(null);
    setAwake(false);
    moodToldThisVisit.current = false;
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, [isFocused]);

  const openRecipe = useCallback(
    (recipeId: string) => {
      setUnlock(null);
      setStreakSheetOpen(false);
      navigation.navigate('RecipeDetail', { recipeId });
    },
    [navigation],
  );

  // Home v3: the Academy, Today with Holo and Coach blocks take their places in the
  // widget layout (Edit Home). A block with nothing to show leaves no row.
  const fabBottom = insets.bottom + TAB_BAR_HEIGHT + spacing.base + spacing.sm;
  const academy = useAcademyHomeCard();
  // The cards above the widgets, each switchable in Edit Home (14 Dec 2026).
  const hiddenCards = useHomeCards((s) => s.hidden);
  const cardOn = { winter: !hiddenCards.includes('winter'), advent: !hiddenCards.includes('advent'), tonight: !hiddenCards.includes('tonight'), fridge_check: !hiddenCards.includes('fridge_check') };
  const coachSpace = isFeatureEnabled('coach_space');
  const coach = useCoachHome(coachSpace);
  const trainer = useTrainerWidget();
  const coachOnHome = useWidgetLayoutStore((s) => onHome(s.layout).some((w) => w.widget_key === 'coach'));
  // Coach Line: the YOUR TRAINER card is the trainer's one place on Home; Sharing is in the chat header.
  const trainerCardShown = isFeatureEnabled('coach_line') && !coach && trainer != null && coachOnHome;
  const academyLesson: TodayLesson | null =
    academy?.card && (academy.card.kind === 'path' || academy.card.kind === 'lesson')
      ? {
          line:
            academy.card.kind === 'path'
              ? t('home.academy.day', { n: academy.card.day, total: academy.card.days })
              : t('home.academy.lesson', { unit: academy.card.unit, n: academy.card.n, total: academy.card.total }),
          onPress: () => openAcademyCard(navigation, academy.card),
        }
      : null;
  // From Holo's world: Free gets Holo's own content in the one promo place, never an ad.
  const layoutTier = useWidgetLayoutStore((s) => s.serverTier);
  // Read each render (Home re-renders on focus and when the layout's server tier arrives).
  const planId = useSubscriptionStore.getState().planId;
  const onFree = (layoutTier ?? normalizePlanId(planId)) === 'free';
  const blocks = {
    academy: academy ? <AcademyHomeCardView m={academy} onPress={() => openAcademyCard(navigation, academy.card)} /> : null,
    today:
      recap && !firstWeekCardOn ? (
        <View style={styles.recapInGrid}>
          <WeekRecapCard recap={recap} currency={currencyCode} onOpenJar={() => navigation.navigate('HolosJar')} onClose={() => closeRecap(recap.week.start)} />
        </View>
      ) : todayPicksOn && useFirst ? (
        <TodayWithHoloCard
          item={useFirst}
          idea={useFirstIdea}
          lesson={academyLesson}
          onItem={() => navigation.navigate('ItemDetail', { itemId: useFirst.id })}
          onRecipe={() =>
            useFirstIdea ? navigation.navigate('RecipeDetail', { recipeId: useFirstIdea.id }) : navigation.popTo('Main', { screen: 'Recipes', params: { selectedItems: [useFirst.name] } })
          }
          onHide={hideRituals}
        />
      ) : rituals && ritualsCardOn ? (
        <RitualsCard
          rituals={rituals}
          onLook={() => openInventory(navigation)}
          onRescue={() => navigation.navigate('RescueMission')}
          onCheckin={openTonight}
          onHide={hideRituals}
          celebrate={celebrate}
        />
      ) : null,
    coach: coach ? (
      <View style={styles.coachInGrid}>
        <CoachHomeCardView d={coach} onOpen={() => navigation.navigate('CoachSpace', { tab: 'today' })} onStart={(dayId) => navigation.navigate('CoachWorkout', { dayId })} />
      </View>
    ) : trainer ? (
      <View style={styles.coachInGrid}>
        <TrainerWidgetCard w={trainer} onOpen={() => navigation.navigate('TrainerThread')} />
      </View>
    ) : null,
  };

  return (
    <AnimatedTabScreen>
      <ScreenBackground>
        {/* The scroll view starts at the screen top and carries the status-bar inset itself, so the
            header Holo's glow has room above it instead of being cut by the scroll view's edge (8 Oct). */}
        <View style={styles.safeArea}>
          <TourScrollHost pageId="home" scrollRef={scrollViewRef} />
          {/* The widget Holos rest while the page moves (13 Oct: eight breathing Holos made the scroll stutter). */}
          <ScrollView
            ref={scrollViewRef}
            style={styles.scroll}
            contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.md, paddingBottom: fabBottom + QUICK_ACTIONS_FAB_SIZE + spacing.base }]}
            showsVerticalScrollIndicator={false}
            testID="home-v2"
            {...scrollActivityProps}
            onScroll={fabHide.onScroll}
            scrollEventThrottle={16}
          >
            {/* The polish mockup K (17 Nov 2026): the date, one greeting line, the streak and Edit Home under it; Holo on the right. */}
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <Text style={styles.dateLine} numberOfLines={1} testID="home-date">
                  {new Date().toLocaleDateString(intlLocale(i18n.language), { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', ' ·').toUpperCase()}
                </Text>
                <FitText style={[styles.greetingLux, { color: colors.text }]} numberOfLines={1}>
                  {userName ? `${greeting.replace(/[,\s]+$/, '')}, ${userName}.` : `${greeting.replace(/[,\s]+$/, '')}.`}
                </FitText>
                <View style={styles.subRow}>
                  {streakCount > 0 ? (
                    <FlamePill
                      count={streakCount}
                      onPress={() => setStreakSheetOpen(true)}
                      accessibilityLabel={t('streak.days_in_row', { count: streakCount })}
                      testID="home-streak"
                      tourAnchorId="home.streakChip"
                    />
                  ) : null}
                  <Text onPress={() => navigation.navigate('EditHome')} style={[styles.editHome, { color: colors.textTertiary }]} accessibilityRole="button" testID="home-edit">
                    {t('widgets.edit')}
                  </Text>
                </View>
              </View>
              <View>
                <HoloTrigger
                  size={46}
                  imageSource={holoArt}
                  hasNew={guideOn && unseen}
                  alert={moodAlert}
                  onPress={onHoloPress}
                  autoOpen={isFocused && ((!!pendingReward && photoReady && !sheetOpen && !streakSheetOpen) || rememberReady || moodBubbleDue)}
                  accessibilityLabel={t('guide.sheet_title')}
                  testID="home-holo"
                  glowColor={look.glowColor}
                  glowIntensity={look.glowIntensity}
                  desaturate={look.desaturate}
                  reaction={reaction}
                  onLongPress={onHoloLongPress}
                  onPatEnd={onPatEnd}
                  asleep={asleep && isFocused}
                />
                <TourAnchor id="home.holoButton" />
              </View>
            </View>

            {/* With guide v2 the suggestions live behind the header Holo (sheet) and the
                widget Holos (bubbles) — the reference Home has no page card. */}
            {/* 15 Dec 2026 (calmer Home): Advent is a slim line inside the Christmas card; its own row only when that card is hidden. */}
            {winter.mood && cardOn.winter ? <WinterHomeCard advent={cardOn.advent} /> : null}
            {winter.mood && cardOn.advent && !cardOn.winter ? <AdventRow /> : null}
            {isFeatureEnabled('holo_guide') && !guideOn ? <GuideCard page="home" /> : null}
            {/* 14 Dec 2026: the one question first, then Sunday's 30-second check. */}
            {cardOn.tonight ? <CookNowButton /> : null}
            {cardOn.fridge_check ? <FridgeCheckCard /> : null}
            {/* Renders nothing unless the fridge is empty. */}
            <QuickFridgeCard />
            {/* Renders nothing outside the seven days after signup. */}
            <FirstWeekCard />
            <WidgetHost blocks={blocks} showEditLink={false} editFooter />
            {/* The trainer's thread ("Sharing") stays on Home, under Analytics. */}
            <View style={styles.belowGrid}>
              {coachSpace || trainerCardShown ? null : <TrainerHomePill />}
              <TrainerPlanCard />
              {onFree ? <FromHolosWorldCard /> : null}
            </View>
          </ScrollView>

          <QuickActionsFab bottom={fabBottom} scrollHide={fabHide.controller} />
          {guideOn ? <WhatIdDoSheet visible={sheetOpen} cards={sheetCards} onClose={() => setSheetOpen(false)} onAction={onSheetAction} /> : null}
          {headerBubble ? (
            <SuggestionBubbles
              visible
              anchor={headerBubble.anchor}
              cards={[]}
              items={[headerBubble.item]}
              holoImage={holoArt}
              // iOS cannot present the sheet while the bubbles' own Modal is still closing.
              footer={headerBubble.footer ? { label: t('guide.sheet_title'), onPress: () => setTimeout(() => setSheetOpen(true), CHECKIN_AFTER_SHEET_MS) } : null}
              autoCloseMs={headerBubble.closeMs}
              onClose={() => setHeaderBubble(null)}
              testID={headerBubble.testID}
            />
          ) : null}
          <StreakSheet
            visible={streakSheetOpen && isFocused}
            count={streakCount}
            days={streakDays}
            unlocked={streakUnlocked}
            today={today}
            onOpenRecipe={openRecipe}
            onSeeAll={() => {
              setStreakSheetOpen(false);
              navigation.navigate('StreakRecipes');
            }}
            onClose={() => setStreakSheetOpen(false)}
          />
          {unlock && unlockRecipeId ? (
            <StreakUnlockBubble
              visible
              anchor={unlock.anchor}
              day={unlock.day}
              recipe={streakRecipes[unlockRecipeId]}
              nextDay={nextLockedReward(unlock.day, streakUnlocked)?.day ?? null}
              // A streak recipe unlocked is a good moment for the store rating, asked once the card is gone.
              onOpen={() => {
                openRecipe(unlockRecipeId);
                requestStoreReview();
              }}
              onClose={() => {
                setUnlock(null);
                requestStoreReview();
              }}
            />
          ) : null}
          {glow ? <HoloGlowOverlay visible={glowOn} rank={rankForLevel(level).key} line={glow.line} onClose={closeGlow} /> : null}
        </View>
        <TrainerBubbleHost page={{ place: 'home' }} />
      </ScreenBackground>
    </AnimatedTabScreen>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    // paddingTop: insets.top + spacing.md, set inline (same pixels as the former SafeAreaView top edge + md).
    // paddingBottom: the tab bar, the "+" button and a gap, set inline, so the last card scrolls clear of the button.
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.lg },
  headerLeft: { flex: 1, paddingRight: spacing.md },
  dateLine: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', color: '#8E8B83' },
  greetingLux: { fontSize: 25, lineHeight: 31, fontWeight: '600', letterSpacing: -0.5, marginTop: 6 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  editHome: { fontSize: 12 },
  // The wordmark asset is a 100 pt square whose drawing fills only the middle
  // ~38 pt; the negative margin gives that transparent padding back to the page
  // (Mariia, 7 Oct: "less empty space on Home") without touching the logo size.
  logo: { marginRight: spacing.md, marginVertical: -(spacing.lg + spacing.sm), transform: [{ scale: 0.92 }] },
  greetingWrapper: { flex: 1 },
  // Same two lines as the old Home header (InventoryScreen), Mariia 8 Oct: both 19/25, semibold, text colour.
  greeting: { ...textStyles.h3, fontSize: 19, lineHeight: 25, fontWeight: '600', letterSpacing: -0.2 },
  greetingName: { ...textStyles.h3, fontSize: 19, lineHeight: 25, fontWeight: '600', letterSpacing: -0.2, marginTop: -2 },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  nameText: { flexShrink: 1 },
  flame: { marginLeft: spacing.sm },
  // These cards bring their own bottom margin; in the widget grid the row gap already spaces them.
  recapInGrid: { marginBottom: -spacing.md },
  coachInGrid: { marginBottom: -spacing.base },
  belowGrid: { marginTop: HOME_GAP },
});
