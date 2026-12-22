/**
 * The recipe chat in chat v2 (mockups `docs/mockups/chats/ctx-01..03`, 9 Oct),
 * shown by RecipeChatPanel under the `chat_topics` flag. The panel keeps the
 * session (messages, sending, history, voice); this file only lays it out:
 * RECIPE CHAT header, the recipe card with "8 of 9 at home", Holo's opening
 * sentence and the TRY chips, then the transcript with the swap picker and
 * the servings card, follow-ups and the pinned composer.
 */
import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, type TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import type { ChatMessage } from '@/store/useChatStore';
import type { ScopedAnswerData } from '@/components/holo/ScopedAnswerCard';
import { deriveQuickActions, type HoloQuickAction } from '@/components/holo/HoloQuickActions';
import { ChatComposerV2, ChatPanelNavigationProvider, FollowUpChips, MessageBubbleV2, useChatV2Palette } from '@/components/holo/chatV2';
import { HoloAnswerBubble, OpeningBubble, ScopedAnswerV2, ScopedAttachmentCard, ScopedChatHeader, TryChips, type TryChip } from '@/components/holo/chatV2/ScopedChatParts';
import { SwapOptionsCard } from '@/components/holo/chatV2/SwapOptionsCard';
import { ServingsScaleCard } from '@/components/holo/chatV2/ServingsScaleCard';
import { scaleIngredients, servingsShortfall, type StockLike } from '@/components/holo/chatV2/servingsScale';
import { namesMatch, type Swap, type SwapOption, type SwapsResult } from '@/recipes/swapApi';
import { layout, spacing } from '@/theme';
import type { RecipeChatAttachment } from './types';

const HOLO_CHEF = require('@/assets/holo/holo_chef.png');

/** The servings a "4 servings" chip offers: double, or four when the recipe does not say. */
export function suggestedServings(current: number | null | undefined): number {
  return current && current > 0 ? current * 2 : 4;
}

export interface SwapChoice {
  ingName: string;
  missing: string;
  option: SwapOption;
}

export interface RecipeChatViewV2Props {
  attachment: RecipeChatAttachment;
  messages: ChatMessage[];
  isSending: boolean;
  input: string;
  onChangeInput: (text: string) => void;
  onSend: () => void;
  inputRef: React.RefObject<TextInput | null>;
  isRecording: boolean;
  recordingDuration: number;
  onVoicePress: () => void;
  onCameraPress?: () => void;
  /** The photo waiting in the composer to go with the next message. */
  photoAttachment?: { uri: string; onRemove: () => void } | null;
  onClose: () => void;
  onHistory: () => void;
  /** Sends a chip or a follow-up as the user's message. */
  sendText: (text: string) => void | Promise<void>;
  runQuickAction: (action: HoloQuickAction) => void | Promise<void>;
  /** Recipe ingredient names the fridge does not have. */
  missingIngredients: string[];
  stock: StockLike[];
  sameProduct: (a: string, b: string) => boolean;
  /** Fridge-based swap plan from the recipe screen; null when none. */
  swapPlan?: SwapsResult | null;
  onApplySwap?: (choice: SwapChoice, mode: 'save' | 'today') => void;
  swapBusy?: boolean;
  onUseServings?: (servings: number) => void;
  usedServings?: number | null;
  expanded: boolean;
  onToggleExpanded: () => void;
}

export const RecipeChatViewV2: React.FC<RecipeChatViewV2Props> = (props) => {
  const {
    attachment, messages, isSending, input, onChangeInput, onSend, inputRef, isRecording, recordingDuration, onVoicePress, onCameraPress,
    photoAttachment = null, onClose, onHistory, sendText, runQuickAction, missingIngredients, stock, sameProduct, swapPlan, onApplySwap, swapBusy = false,
    onUseServings, usedServings = null, expanded, onToggleExpanded,
  } = props;
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const scrollRef = React.useRef<ScrollView>(null);
  const [appliedSwapByMessage, setAppliedSwapByMessage] = React.useState<Record<string, number>>({});

  const details = attachment.details;
  const servings = details?.servings && details.servings > 0 ? details.servings : null;
  const minutes = details?.timeMinutes && details.timeMinutes > 0 ? details.timeMinutes : null;
  const total = details?.ingredients.length ?? 0;
  const have = Math.max(0, total - missingIngredients.length);

  React.useEffect(() => {
    if (messages.length > 0) requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, [messages.length, isSending]);

  // Bold line: what the fridge covers; quiet line: the time.
  const opening = React.useMemo(() => {
    const key = missingIngredients.length === 0 ? 'all' : missingIngredients.length === 1 ? 'except' : 'some';
    return {
      title: t(`holoChatV2.recipeChat.opening.${key}`, { name: missingIngredients[0] ?? '', have, total }),
      subtitle: minutes ? t('holoChatV2.recipeChat.opening.ready_in', { minutes }) : undefined,
    };
  }, [have, minutes, missingIngredients, t, total]);

  const tryChips = React.useMemo<TryChip[]>(() => {
    const chips: TryChip[] = [
      { id: 'swap', icon: 'swap-horizontal-outline', label: t('holoChatV2.recipeChat.try.swap') },
      { id: 'servings', icon: 'people-outline', label: t('holoChatV2.recipeChat.try.servings', { count: suggestedServings(servings) }) },
      { id: 'lighter', icon: 'leaf-outline', label: t('holoChatV2.recipeChat.try.lighter') },
      { id: 'steps', icon: 'list-outline', label: t('holoChatV2.recipeChat.try.steps') },
    ];
    if (missingIngredients.length === 1) chips.push({ id: 'add', icon: 'cart-outline', label: t('holoChatV2.recipeChat.try.add_single', { name: missingIngredients[0] }) });
    else if (missingIngredients.length > 1) chips.push({ id: 'add', icon: 'cart-outline', label: t('holoChatV2.recipeChat.try.add_missing', { count: missingIngredients.length }) });
    return chips;
  }, [missingIngredients, servings, t]);

  const addMissingAction = React.useCallback(
    (items: string[]): HoloQuickAction => ({
      id: 'shopping:add',
      label: t('holo.quickActions.addMissingToList'),
      run: { kind: 'add_to_shopping', items, recipeId: attachment.recipeId, recipeTitle: attachment.title },
    }),
    [attachment.recipeId, attachment.title, t]
  );

  const onTryChip = React.useCallback(
    (chip: TryChip) => {
      switch (chip.id) {
        case 'swap':
          return void sendText(t('holoChatV2.recipeChat.ask.swap'));
        case 'servings':
          return void sendText(t('holoChatV2.recipeChat.ask.servings', { count: suggestedServings(servings) }));
        case 'lighter':
          return void sendText(t('holoChatV2.recipeChat.ask.lighter'));
        case 'steps':
          return void sendText(t('holoChatV2.recipeChat.ask.steps'));
        case 'add':
          return void runQuickAction(addMissingAction(missingIngredients));
        default:
          return undefined;
      }
    },
    [addMissingAction, missingIngredients, runQuickAction, sendText, servings, t]
  );

  // The newest answer's follow-ups, once, above the composer.
  const lastAnswer = [...messages].reverse().find((m) => m.role === 'assistant' && !m.pending);
  const followUps = React.useMemo<HoloQuickAction[]>(() => {
    if (!lastAnswer) return [];
    const extra = missingIngredients.length ? [addMissingAction(missingIngredients)] : [];
    const derived = deriveQuickActions({ message: lastAnswer, scope: 'recipe', isLast: true, t, extra });
    // Always offer the two recipe moves the mockups keep at hand.
    const fixed: HoloQuickAction[] = [
      { id: 'recipe:lighter', label: t('holoChatV2.recipeChat.try.lighter'), run: { kind: 'send', text: t('holoChatV2.recipeChat.ask.lighter') } },
      { id: 'recipe:servings', label: t('holoChatV2.recipeChat.try.servings', { count: suggestedServings(servings) }), run: { kind: 'send', text: t('holoChatV2.recipeChat.ask.servings', { count: suggestedServings(servings) }) } },
    ];
    const seen = new Set<string>();
    return [...derived, ...fixed].filter((a) => (seen.has(a.label) ? false : (seen.add(a.label), true))).slice(0, 4);
  }, [addMissingAction, lastAnswer, missingIngredients, servings, t]);

  const renderAssistant = (msg: ChatMessage) => {
    const id = String(msg.id);
    const meta = (msg.metadata ?? {}) as Record<string, any>;
    const answer = meta.recipeAnswer as ScopedAnswerData | undefined;
    const pending = !!msg.pending && !msg.content.trim();

    if (meta.type === 'servings_scale' && details && typeof meta.data?.to === 'number') {
      const scale = scaleIngredients(details.ingredients, servings ?? 1, meta.data.to);
      const shortfall = servingsShortfall(scale, stock, sameProduct);
      return (
        <HoloAnswerBubble key={id} messageId={id} reportText={msg.content} holoImage={HOLO_CHEF} wide testID={`bubble-holo-${id}`}>
          <Text style={[styles.holoText, { color: p.text }]}>{msg.content}</Text>
          <ServingsScaleCard
            scale={scale}
            shortfall={shortfall}
            caloriesPerServing={details.calories}
            onUse={onUseServings}
            used={usedServings === meta.data.to}
            onAddShortfall={(s) => void runQuickAction(addMissingAction([s.name]))}
          />
        </HoloAnswerBubble>
      );
    }

    const swap = answer?.swap;
    if (swap && swap.options.length > 0) {
      const plan: Swap | null = swapPlan?.swaps.find((sw) => namesMatch(sw.missing, swap.ingredient)) ?? null;
      const atHome = new Set<number>();
      const applicable = new Set<number>();
      const planOptionFor = (i: number) => plan?.options.find((o) => namesMatch(o.name, swap.options[i].name)) ?? null;
      swap.options.forEach((o, i) => {
        if (stock.some((s) => sameProduct(s.name, o.name) || namesMatch(s.name, o.name))) atHome.add(i);
        if (plan && onApplySwap && planOptionFor(i)) applicable.add(i);
      });
      return (
        <HoloAnswerBubble key={id} messageId={id} reportText={msg.content} holoImage={HOLO_CHEF} wide testID={`bubble-holo-${id}`}>
          <ScopedAnswerV2 content={msg.content} answer={answer} hideBullets hideNote />
          <SwapOptionsCard
            options={swap.options}
            atHome={atHome}
            applicable={applicable}
            appliedIndex={appliedSwapByMessage[id] ?? null}
            busy={swapBusy}
            onApply={(index, mode) => {
              const option = planOptionFor(index);
              if (!plan || !option || !onApplySwap) return;
              setAppliedSwapByMessage((prev) => ({ ...prev, [id]: index }));
              onApplySwap({ ingName: swap.ingredient, missing: plan.missing, option }, mode);
            }}
          />
        </HoloAnswerBubble>
      );
    }

    if (answer) {
      return (
        <HoloAnswerBubble key={id} messageId={id} reportText={msg.content} holoImage={HOLO_CHEF} testID={`bubble-holo-${id}`}>
          <ScopedAnswerV2 content={msg.content} answer={answer} />
        </HoloAnswerBubble>
      );
    }
    return <MessageBubbleV2 key={id} message={{ id, role: 'assistant', content: msg.content, metadata: msg.metadata, pending }} holoImage={HOLO_CHEF} />;
  };

  const meta = [
    ...(minutes ? [{ text: `${minutes} ${t('recipeDetailScreen.units.min')}` }] : []),
    ...(servings ? [{ text: t('recipeDetailScreen.servingsCount', { count: servings }) }] : []),
    ...(total > 0 ? [{ text: t('holoChatV2.recipeChat.at_home_count', { have, total }), accent: true }] : []),
  ];

  // Cards that leave the chat close this modal first (see ChatPanelContext).
  const panelNav = React.useMemo(() => ({ beforeNavigate: onClose }), [onClose]);

  return (
    <ChatPanelNavigationProvider value={panelNav}>
    <ScreenBackground>
      <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
        <View style={styles.headerWrap}>
          <ScopedChatHeader kicker={t('holoChatV2.recipeChat.kicker')} title={t('holoChatV2.recipeChat.title')} onBack={onClose} onHistory={onHistory} testID="recipe-chat" />
        </View>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView ref={scrollRef} style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <ScopedAttachmentCard imageUrl={attachment.imageUrl} iconName="restaurant-outline" title={attachment.title} meta={meta} expanded={expanded} onToggle={onToggleExpanded} testID="recipe-chat-attachment" />
            {expanded && details ? (
              <View style={[styles.fullRecipe, { backgroundColor: p.surface, borderColor: p.surfaceBorder }]} testID="recipe-chat-full">
                {details.ingredients.length > 0 ? (
                  <>
                    <Text style={[styles.sectionLabel, { color: p.kicker }]}>{t('recipeDetailScreen.ingredients')}</Text>
                    {details.ingredients.map((line, i) => (
                      <Text key={`ing_${i}`} style={[styles.line, { color: p.text }]}>{`• ${line}`}</Text>
                    ))}
                  </>
                ) : null}
                {details.steps.length > 0 ? (
                  <>
                    <Text style={[styles.sectionLabel, styles.sectionLabelGap, { color: p.kicker }]}>{t('recipeDetailScreen.instructions')}</Text>
                    {details.steps.map((step, i) => (
                      <Text key={`step_${i}`} style={[styles.line, { color: p.text }]}>{`${i + 1}. ${step}`}</Text>
                    ))}
                  </>
                ) : null}
              </View>
            ) : null}

            {messages.length === 0 ? (
              <>
                <OpeningBubble title={opening.title} subtitle={opening.subtitle} holoImage={HOLO_CHEF} thinking={isSending} testID="recipe-chat-opening" />
                <TryChips kicker={t('holoChatV2.recipeChat.try_kicker')} chips={tryChips} onPress={onTryChip} testID="recipe-chat-try" />
              </>
            ) : null}

            {messages.map((msg) =>
              msg.role === 'assistant' ? renderAssistant(msg) : <MessageBubbleV2 key={String(msg.id)} message={{ id: String(msg.id), role: 'user', content: msg.content, metadata: msg.metadata }} />
            )}
          </ScrollView>

          <View style={styles.footer}>
            {followUps.length > 0 && !isSending ? (
              <FollowUpChips
                chips={followUps.map((a) => ({ id: a.id, label: a.label }))}
                onPress={(chip) => {
                  const action = followUps.find((a) => a.id === chip.id);
                  if (action) void runQuickAction(action);
                }}
              />
            ) : null}
            <ChatComposerV2
              value={input}
              onChangeText={onChangeInput}
              onSend={onSend}
              placeholder={t('holoChatV2.recipeChat.placeholder')}
              inputRef={inputRef}
              isSending={isSending}
              sendDisabled={isSending || (input.trim().length === 0 && !photoAttachment)}
              isRecording={isRecording}
              recordingDuration={recordingDuration}
              onVoicePress={onVoicePress}
              onCameraPress={onCameraPress}
              attachment={photoAttachment}
              testID="recipe-chat"
            />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ScreenBackground>
    </ChatPanelNavigationProvider>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerWrap: { paddingHorizontal: layout.screenPaddingLarge },
  content: { paddingHorizontal: layout.screenPaddingLarge, paddingTop: spacing.sm, paddingBottom: spacing.base },
  footer: { paddingHorizontal: layout.screenPaddingLarge, paddingBottom: spacing.sm },
  fullRecipe: { borderRadius: 24, borderWidth: 1, padding: spacing.base, marginBottom: spacing.md },
  sectionLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase', marginBottom: spacing.sm },
  sectionLabelGap: { marginTop: spacing.base },
  line: { fontSize: 15, lineHeight: 22 },
  holoText: { fontSize: 16, lineHeight: 23 },
});
