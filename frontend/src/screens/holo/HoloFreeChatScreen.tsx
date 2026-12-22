/**
 * Holo chat for Free and Standard (mockups docs/screens/redesign/free chat,
 * free-01..04). Deterministic: every answer comes from the fridge, the list,
 * the recipe library and the storage guide on the device, worded by fixed
 * i18n templates. Typed text is matched on the device; nothing a user types
 * here is sent anywhere, and no model is ever asked.
 *
 * The one server call is Standard's "This week's meals", which the server
 * assembles from the recipe base (`planMode: 'from_base'`, no model).
 *
 * The exception is a new Free account's three welcome messages (backend
 * utils/welcomeAllowance.ts): while the server says some are left, typed text
 * goes to the premium chat after AI consent, and a refused or failed message
 * is answered on the device as above. Once they are spent this is the chat
 * described above.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation, useScrollToTop } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';
import { layout, spacing, textStyles } from '@/theme';
import { useTheme } from '@/hooks/useTheme';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useRecipeStore, type Recipe } from '@/store/useRecipeStore';
import { useUserStore } from '@/store/useUserStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { chatService } from '@/services/chatService';
import { chatV2Palette } from '@/components/holo/chatV2/palette';
import { MessageBubbleV2, type ChatV2Message } from '@/components/holo/chatV2/MessageBubbleV2';
import { ChatComposerV2 } from '@/components/holo/chatV2/ChatComposerV2';
import { FollowUpChips } from '@/components/holo/chatV2/FollowUpChips';

import { HolidayChatCard } from '@/components/season/HolidayChatCard';
import { useWinterOn } from '@/season/winter';
import { FreeAnswerCard, FreeOpeningBubble, FreeTopicTiles, WelcomeChatCard, freeAnswerHasCard, type FreeAction } from '@/components/holo/freeChat/FreeChatCards';
import { productRuleRoute } from '@/components/holo/chatV2/ProductRuleAnswerCard';
import { resolveFreeIntent, type FreeIntent, type FreeTopic } from '@/holo/freeChat/intents';
import {
  answerHasUpgrade,
  answerSentence,
  answerTopic,
  buildFreeAnswer,
  openingFact,
  planHasWeek,
  planShowsDates,
  weekMeals,
  type FreeAnswer,
  type FreeChatSession,
  type FreeChatSnapshot,
  type WeekMealRow,
} from '@/holo/freeChat/answers';
import { resolveImageUrl } from '@/services/api';
import { parseIngredientAmount } from '@/utils/ingredientAmount';
import type { Line } from '@/holo/topics';
import { fetchWelcome } from '@/onboarding/wow';
import { greetingPart } from '@/mood/holoMood';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const HOLO_WINTER: number = require('@/assets/holo/holo_winter.png');

const NS = 'holoFreeChat.v2';

/** What the server's plan detector reads; the user never sees it. No "for me", so the base answers. */
export const WEEK_PLAN_PROMPT = 'meal plan for the week';

const CHIP_TOPICS: readonly FreeTopic[] = ['fridge', 'use_first', 'cook', 'list', 'storage'];

let messageSeq = 0;
const nextId = (prefix: string) => `${prefix}_${Date.now()}_${(messageSeq += 1)}`;

/**
 * A week meal as the recipe it came from, the way the premium week card opens
 * one: the detail screen shows this at once and then fills in the full library
 * recipe by id.
 */
function weekMealRecipe(meal: WeekMealRow): Recipe {
  return {
    id: meal.recipeId ?? '',
    title: meal.title,
    description: '',
    image_url: meal.imageUrl ? resolveImageUrl(meal.imageUrl) || '' : '',
    servings: meal.servings,
    prep_time: meal.minutes,
    cook_time: 0,
    ingredients: meal.ingredients.map(parseIngredientAmount),
    steps: meal.steps.map((description, index) => ({ number: index + 1, description })),
    instructions: meal.steps,
    tags: [],
  } as unknown as Recipe;
}

function partOfDay(now: Date): ReturnType<typeof greetingPart> {
  return greetingPart(now.getHours());
}

export const HoloFreeChatScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const p = useMemo(() => chatV2Palette(colors), [colors]);

  const planId = useSubscriptionStore((s) => s.planId);
  const profile = useUserStore((s) => s.profile);
  const userId = useAuthStore((s) => s.user?.id);
  const allItems = useInventoryStore((s) => s.items);
  const lists = useShoppingListStore((s) => s.lists);
  const currentListId = useShoppingListStore((s) => s.currentListId);

  const [messages, setMessages] = useState<ChatV2Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastTopic, setLastTopic] = useState<FreeTopic | null>(null);
  // Welcome messages the server still holds for this account, and whether the last one was answered here.
  const [welcomeLeft, setWelcomeLeft] = useState(0);
  const [welcomeSpent, setWelcomeSpent] = useState(false);
  const consentAskedRef = useRef(false);
  const sessionRef = useRef<FreeChatSession>({ upgradeShown: false });
  const recipesRequestedRef = useRef(false);
  const inputRef = useRef<TextInput>(null);
  const scrollRef = useRef<any>(null);
  // Tap the active bottom-tab icon again to scroll back to top (same as the premium chat).
  useScrollToTop(scrollRef);

  const showWeek = planHasWeek(planId);
  const showDates = planShowsDates(planId);

  // Home and the fridge usually loaded these already; only fill an empty store.
  const fetchedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (fetchedRef.current) return;
      fetchedRef.current = true;
      const id = useAuthStore.getState().user?.id;
      if (id && useInventoryStore.getState().items.length === 0) void useInventoryStore.getState().fetchItems(id);
    }, [])
  );

  // Free only, read once: the server decides whether any welcome messages are left.
  const welcomeFetchedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (planId !== 'free' || welcomeFetchedRef.current) return;
      const token = useAuthStore.getState().session?.access_token;
      if (!token) return;
      welcomeFetchedRef.current = true;
      void fetchWelcome(token).then((welcome) => {
        if (welcome?.tier === 'free') setWelcomeLeft(welcome.chat);
      });
    }, [planId])
  );
  const welcomeActive = planId === 'free' && welcomeLeft > 0;

  const ownItems = useMemo(
    () => (allItems ?? []).filter((item) => !userId || item.user_id === userId),
    [allItems, userId]
  );

  const snapshot = useCallback((): FreeChatSnapshot => {
    const list = lists.find((l) => l.id === currentListId) ?? lists[0];
    return {
      planId,
      items: ownItems,
      listItems: list?.items ?? [],
      recipes: useRecipeStore.getState().recipes ?? [],
      now: new Date(),
    };
  }, [planId, ownItems, lists, currentListId]);

  const greeting = useMemo<Line>(() => {
    const part = partOfDay(new Date());
    const name = (profile?.fullName ?? '').trim().split(/\s+/)[0];
    return name && name !== 'User' ? { key: `holoChatV2.greeting.${part}`, params: { name } } : { key: `${NS}.greeting_plain.${part}` };
  }, [profile?.fullName]);
  const fact = useMemo(() => openingFact(snapshot(), t), [snapshot, t]);

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd?.({ animated: true }));
  }, []);

  const answerMessage = useCallback(
    (answer: FreeAnswer): ChatV2Message => ({
      id: nextId('holo'),
      role: 'assistant',
      content: answerSentence(answer, t),
      metadata: { type: 'free_chat', data: { answer } },
      deterministic: true,
    }),
    [t]
  );

  const deliver = useCallback(
    (answer: FreeAnswer, replaceId?: string) => {
      if (answerHasUpgrade(answer)) sessionRef.current.upgradeShown = true;
      const message = answerMessage(answer);
      setMessages((prev) => (replaceId ? prev.map((m) => (m.id === replaceId ? message : m)) : [...prev, message]));
      const topic = answerTopic(answer);
      if (topic) setLastTopic(topic);
      if (answer.kind === 'storage_prompt') inputRef.current?.focus();
      scrollToEnd();
    },
    [answerMessage, scrollToEnd]
  );

  const addPending = useCallback((): string => {
    const id = nextId('pending');
    setMessages((prev) => [...prev, { id, role: 'assistant', content: '', pending: true, deterministic: true }]);
    scrollToEnd();
    return id;
  }, [scrollToEnd]);

  /** Standard: the week from the recipe base. The server is asked for `from_base` directly, so no model is involved. */
  const askWeek = useCallback(async () => {
    const pendingId = addPending();
    setBusy(true);
    let answer: FreeAnswer = { kind: 'week_unavailable' };
    try {
      const response = await chatService.sendMessage({ message: WEEK_PLAN_PROMPT, screenContext: { screen: 'holo' }, planMode: 'from_base' });
      const weekPlan = response.structuredData?.type === 'week_plan' ? response.structuredData.data?.weekPlan : null;
      const meals = weekMeals(weekPlan);
      if (meals.length > 0) answer = { kind: 'week', meals };
    } catch (error) {
      console.warn('[HoloFreeChat] Could not fetch the week:', error);
    } finally {
      setBusy(false);
    }
    deliver(answer, pendingId);
  }, [addPending, deliver]);

  const ask = useCallback(
    async (intent: FreeIntent, userText: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setMessages((prev) => [...prev, { id: nextId('user'), role: 'user', content: userText }]);
      scrollToEnd();

      if (intent.kind === 'topic' && intent.topic === 'week') {
        if (showWeek) await askWeek();
        else deliver(buildFreeAnswer({ kind: 'open', productKey: null }, snapshot(), sessionRef.current));
        return;
      }

      // The library is read once (a database list, no model) when the store
      // has nothing yet; the matching itself runs here.
      if (intent.kind === 'topic' && intent.topic === 'cook' && !recipesRequestedRef.current && (useRecipeStore.getState().recipes ?? []).length === 0) {
        recipesRequestedRef.current = true;
        const pendingId = addPending();
        setBusy(true);
        try {
          await useRecipeStore.getState().fetchRecipes();
        } catch {
          // The example recipes are the store's own fallback.
        } finally {
          setBusy(false);
        }
        deliver(buildFreeAnswer(intent, snapshot(), sessionRef.current), pendingId);
        return;
      }

      deliver(buildFreeAnswer(intent, snapshot(), sessionRef.current));
    },
    [addPending, askWeek, deliver, scrollToEnd, showWeek, snapshot]
  );

  const askTopic = useCallback(
    (topic: FreeTopic, label: string) => {
      const intent: FreeIntent = topic === 'storage' ? { kind: 'storage', productKey: null } : { kind: 'topic', topic };
      void ask(intent, label);
    },
    [ask]
  );

  /** Whether AI may be used; the gate is required here so it loads only for a welcome message. */
  const aiConsentGiven = useCallback(async (): Promise<boolean> => {
    const { hasAiConsent } = require('@/services/aiConsentGate') as typeof import('@/services/aiConsentGate');
    return hasAiConsent();
  }, []);

  /**
   * One welcome message, answered by the premium chat on the server. Without
   * AI consent the consent sheet opens instead, once a session, and the text
   * stays typed; after that the device answers. An answer the server did not
   * count (a refusal, a failure, Holo's limit line) is replaced by the
   * device's own answer.
   */
  const askWelcome = useCallback(
    async (text: string) => {
      if (!(await aiConsentGiven())) {
        if (!consentAskedRef.current) {
          consentAskedRef.current = true;
          navigation.navigate('AIConsent');
          return;
        }
        setInput('');
        const intent = resolveFreeIntent(text, { allowWeek: showWeek });
        if (intent) await ask(intent, text);
        return;
      }
      setInput('');
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const userMessageId = nextId('user');
      setMessages((prev) => [...prev, { id: userMessageId, role: 'user', content: text }]);
      const pendingId = addPending();
      setBusy(true);
      let answered = false;
      try {
        const response = await chatService.sendWelcomeChatMessage(text);
        const left = response.welcomeChatLeft;
        if (typeof left === 'number') {
          const reply: ChatV2Message = {
            id: nextId('holo'),
            role: 'assistant',
            content: response.assistantMessage.content,
            metadata: response.assistantMessage.metadata,
          };
          setMessages((prev) => prev.map((m) => (m.id === pendingId ? reply : m)));
          setWelcomeLeft(left);
          if (left === 0) setWelcomeSpent(true);
          scrollToEnd();
          answered = true;
        }
      } catch (error) {
        const refusal = error as { status?: number; code?: string };
        if (refusal?.status === 403 && refusal.code !== 'AI_CONSENT_REQUIRED') setWelcomeLeft(0);
      } finally {
        setBusy(false);
      }
      if (answered) return;
      setMessages((prev) => prev.filter((m) => m.id !== userMessageId && m.id !== pendingId));
      const intent = resolveFreeIntent(text, { allowWeek: showWeek });
      if (intent) await ask(intent, text);
    },
    [addPending, aiConsentGiven, ask, navigation, scrollToEnd, showWeek]
  );

  const winterMood = useWinterOn().mood;
  /* 25 Nov 2026 (Mariia): in winter mood the chat's Holo wears the scarf too. */
  const holoImage: number | undefined = winterMood ? HOLO_WINTER : undefined;

  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text || busy) return;
    if (welcomeActive) {
      void askWelcome(text);
      return;
    }
    setInput('');
    const intent = resolveFreeIntent(text, { allowWeek: showWeek });
    if (intent) void ask(intent, text);
  }, [ask, askWelcome, busy, input, showWeek, welcomeActive]);

  const handleWelcomeCard = useCallback(async () => {
    if (welcomeSpent && !welcomeActive) {
      navigation.navigate('Pricing', { source: 'chat_welcome' });
      return;
    }
    if (!(await aiConsentGiven())) {
      consentAskedRef.current = true;
      navigation.navigate('AIConsent');
      return;
    }
    inputRef.current?.focus();
  }, [aiConsentGiven, navigation, welcomeActive, welcomeSpent]);

  const handleAction = useCallback(
    (action: FreeAction) => {
      switch (action.type) {
        case 'topic':
          askTopic(action.topic, action.label);
          return;
        case 'storage_for':
          void ask({ kind: 'storage', productKey: action.productKey }, action.label);
          return;
        case 'open_inventory':
          navigation.navigate('Inventory');
          return;
        case 'open_shopping':
          navigation.navigate('ShoppingList');
          return;
        case 'open_recipes':
          navigation.navigate('Recipes');
          return;
        case 'open_recipe': {
          const recipe: Recipe = action.recipe;
          useRecipeStore.getState().setCurrentRecipe(recipe);
          navigation.navigate('RecipeDetail', { recipeId: recipe.id, imageUrl: recipe.image_url, source: 'chat' });
          return;
        }
        case 'open_week_meal': {
          if (!action.meal.recipeId) return;
          const recipe = weekMealRecipe(action.meal);
          useRecipeStore.getState().setCurrentRecipe(recipe);
          navigation.navigate('RecipeDetail', { recipeId: recipe.id, source: 'chat' });
          return;
        }
        case 'upgrade':
          navigation.navigate('Pricing', {
            source: 'locked_feature',
            sourceFeature: action.feature,
            ...(action.target === 'premium' ? { requiredPlan: 'premium' } : action.feature === 'inventory.expiry_dates' ? { requiredPlan: 'standard' } : {}),
          });
          return;
        case 'add_product_rule': {
          const [screen, params] = productRuleRoute(action.productKey, action.name);
          navigation.navigate(screen, params);
          return;
        }
      }
    },
    [ask, askTopic, navigation]
  );

  const renderCard = useCallback(
    (message: ChatV2Message) => {
      const answer = message.metadata?.data?.answer as FreeAnswer | undefined;
      return answer && freeAnswerHasCard(answer) ? <FreeAnswerCard answer={answer} onAction={handleAction} /> : null;
    },
    [handleAction]
  );

  const handleClear = useCallback(() => {
    setMessages([]);
    setInput('');
    setLastTopic(null);
  }, []);

  // The topic just answered moves to the end, so the next one is first.
  const chips = useMemo(() => {
    const topics = showWeek ? [...CHIP_TOPICS, 'week' as const] : [...CHIP_TOPICS];
    const ordered = lastTopic ? [...topics.filter((x) => x !== lastTopic), ...topics.filter((x) => x === lastTopic)] : topics;
    return ordered.map((topic) => ({ id: topic, label: t(`${NS}.chips.${topic}`) }));
  }, [lastTopic, showWeek, t]);

  const started = messages.length > 0;

  return (
    <AnimatedTabScreen>
      <ScreenBackground variant="hero">
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
          <KeyboardAwareScrollView
            ref={scrollRef}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            bounces={Platform.OS === 'ios'}
            overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onContentSizeChange={() => {
              if (started) scrollRef.current?.scrollToEnd?.({ animated: true });
            }}
          >
            <View style={styles.header}>
              <View>
                <Text style={[styles.kicker, { color: colors.mintTeal }]}>{t('holo.kicker')}</Text>
                <Text style={[styles.title, { color: colors.text }]}>{t('holo.title')}</Text>
              </View>
              <View style={styles.headerRight}>
                <View style={[styles.planPill, { borderColor: p.surfaceBorder }]} testID="free-plan-pill">
                  <Text style={[styles.planPillText, { color: p.muted }]}>{t(`subscription.planName.${planId}`)}</Text>
                </View>
                {started ? (
                  <TouchableOpacity
                    style={[styles.headerButton, { backgroundColor: p.surface, borderColor: p.surfaceBorder }]}
                    onPress={handleClear}
                    accessibilityRole="button"
                    accessibilityLabel={t(`${NS}.clear`)}
                    testID="free-clear"
                  >
                    <Ionicons name="trash-outline" size={20} color={colors.text} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {started ? (
              <View style={styles.transcript} testID="free-transcript">
                {messages.map((message) => (
                  <MessageBubbleV2 key={message.id} message={message} renderLegacyCard={renderCard} holoImage={holoImage} />
                ))}
              </View>
            ) : (
              <View testID="free-opening">
                <FreeOpeningBubble title={t(greeting.key, greeting.params)} subtitle={t(fact.key, fact.params)} holoImage={holoImage} testID="free-greeting" />
                {winterMood ? <HolidayChatCard /> : null}
                <FreeTopicTiles showWeek={showWeek} showDates={showDates} onPick={askTopic} tourAnchorId="chat.topics" />
              </View>
            )}

            <View style={styles.spacer} />

            <View style={styles.footer}>
              {welcomeActive ? (
                <WelcomeChatCard label={t(`${NS}.welcome.ask`, { count: welcomeLeft })} onPress={handleWelcomeCard} testID="free-welcome" />
              ) : planId === 'free' && welcomeSpent ? (
                <WelcomeChatCard label={t(`${NS}.welcome.keep_going`)} onPress={handleWelcomeCard} testID="free-welcome-premium" />
              ) : null}
              {started && !busy ? (
                <FollowUpChips
                  chips={chips}
                  onPress={(chip) => askTopic(chip.id as FreeTopic, chip.label)}
                  testID="free-chips"
                />
              ) : null}
              <ChatComposerV2
                value={input}
                onChangeText={setInput}
                onSend={handleSend}
                placeholder={t(`${NS}.composer`)}
                inputRef={inputRef}
                isSending={busy}
                sendDisabled={!input.trim() || busy}
                tourAnchorId="chat.input"
                inputStyle={styles.composerInput}
                testID="free-composer"
              />
            </View>
          </KeyboardAwareScrollView>
        </SafeAreaView>
      </ScreenBackground>
    </AnimatedTabScreen>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  kicker: {
    ...textStyles.caption,
    textTransform: 'uppercase',
    letterSpacing: 2.5,
    marginBottom: spacing.xs / 2,
    fontWeight: '600',
    opacity: 0.85,
  },
  title: { ...textStyles.h2, fontSize: 22 },
  planPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2 },
  planPillText: { fontSize: 13, fontWeight: '500' },
  // 40 pt like the premium chat's header buttons.
  headerButton: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  transcript: { width: '100%', paddingVertical: spacing.sm },
  spacer: { flex: 1 },
  // Same clearance above the floating tab bar as the premium composer.
  footer: { marginBottom: 100 },
  // Typed text at the premium chat composer's size (HoloChatComposer).
  composerInput: { fontSize: 15 },
});
