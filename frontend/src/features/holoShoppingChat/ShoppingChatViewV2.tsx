/**
 * The list chat in chat v2 (mockups `docs/mockups/chats/ctx-04..06`, 9 Oct),
 * shown by ShoppingChatPanel under the `chat_topics` flag. The panel keeps the
 * session (messages, goals, sending, apply, history, voice); this file lays it
 * out: LIST CHAT header, the list card with "5 items · about €9.40", Holo's
 * opening question and the MAKE IT chips, then the transcript where a proposal
 * is a card of toggled changes and an applied one a check with Undo.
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
import { AppliedChangesBubble, ListChangesCard } from '@/components/holo/chatV2/ListChangesCard';
import { proposalChanges, type ListChange, type PriceMinor } from '@/components/holo/chatV2/listChanges';
import { layout, spacing } from '@/theme';
import type { ShoppingChatListItem, ShoppingProposal, ShoppingProposalItem } from './types';

const HOLO_SHOPPING = require('@/assets/holo/holo_shopping.png');

/** The five goals as MAKE IT chips, in the mockup's order with its icons. */
export const GOAL_CHIPS: ReadonlyArray<{ id: 'cheaper' | 'balanced' | 'premium' | 'essentials' | 'weekly'; icon: TryChip['icon'] }> = [
  { id: 'cheaper', icon: 'card-outline' },
  { id: 'balanced', icon: 'scale-outline' },
  { id: 'premium', icon: 'diamond-outline' },
  { id: 'essentials', icon: 'basket-outline' },
  { id: 'weekly', icon: 'calendar-outline' },
];

/** Metadata of the confirmation message the panel appends after an apply. */
export interface AppliedChangesMeta {
  count: number;
  /** The proposal items that put the rows back (Undo). */
  inverse: ShoppingProposalItem[];
}

export interface ShoppingChatViewV2Props {
  items: ShoppingChatListItem[];
  /** "€9.40" or '' when unknown. */
  estimatedTotalText: string;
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
  sendText: (text: string) => void | Promise<void>;
  runQuickAction: (action: HoloQuickAction) => void | Promise<void>;
  onGoal: (goalId: string) => void;
  translateProductName: (name: string) => string;
  sameProduct: (a: string, b: string) => boolean;
  priceMinor: PriceMinor;
  formatMinor: (minor: number) => string;
  /** The footnote under a changes card. */
  priceNote: string;
  /** Applies the changes left on; the panel appends the confirmation. */
  onApplyChanges: (messageId: string, enabled: ListChange[]) => void | Promise<void>;
  onKeepList: (messageId: string) => void;
  onUndo: (messageId: string) => void | Promise<void>;
  appliedMessageIds: ReadonlySet<string>;
  keptMessageIds: ReadonlySet<string>;
  undoneMessageIds: ReadonlySet<string>;
  applyingMessageId: string | null;
  expanded: boolean;
  onToggleExpanded: () => void;
}

export const ShoppingChatViewV2: React.FC<ShoppingChatViewV2Props> = (props) => {
  const {
    items, estimatedTotalText, messages, isSending, input, onChangeInput, onSend, inputRef, isRecording, recordingDuration, onVoicePress, onCameraPress,
    photoAttachment = null, onClose, onHistory, sendText, runQuickAction, onGoal, translateProductName, sameProduct, priceMinor, formatMinor, priceNote,
    onApplyChanges, onKeepList, onUndo, appliedMessageIds, keptMessageIds, undoneMessageIds, applyingMessageId, expanded, onToggleExpanded,
  } = props;
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const scrollRef = React.useRef<ScrollView>(null);

  React.useEffect(() => {
    if (messages.length > 0) requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, [messages.length, isSending]);

  // Bold line: the list in numbers; quiet line: the question.
  const opening = items.length === 0
    ? { title: t('holoChatV2.listChat.opening.empty'), subtitle: t('holoChatV2.listChat.opening.empty_hint') }
    : {
        title: estimatedTotalText
          ? t('holoChatV2.listChat.opening.total', { count: items.length, total: estimatedTotalText })
          : t('holoChatV2.listChat.opening.no_total', { count: items.length }),
        subtitle: t('holoChatV2.listChat.opening.question'),
      };

  const chips = React.useMemo<TryChip[]>(() => GOAL_CHIPS.map((g) => ({ id: g.id, icon: g.icon, label: t(`holoChatV2.listChat.goals.${g.id}`) })), [t]);

  // The newest answer's follow-ups, once, above the composer.
  const lastAnswer = [...messages].reverse().find((m) => m.role === 'assistant' && !m.pending);
  const lastGoal = React.useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const goal = (messages[i].metadata as any)?.goalId as string | undefined;
      if (goal) return goal;
    }
    return null;
  }, [messages]);
  const followUps = React.useMemo<HoloQuickAction[]>(() => {
    if (!lastAnswer) return [];
    const derived = deriveQuickActions({ message: lastAnswer, scope: 'shopping', isLast: true, t }).filter((a) => a.run.kind !== 'navigate');
    const fixed: HoloQuickAction[] = [
      { id: 'list:open', label: t('holoChatV2.listChat.open_list'), run: { kind: 'navigate', target: 'shopping' } },
      ...(lastGoal !== 'cheaper' ? [{ id: 'list:cheaper', label: t('holoChatV2.listChat.cheaper_instead'), run: { kind: 'send' as const, text: 'goal:cheaper' } }] : []),
    ];
    const seen = new Set<string>();
    return [...fixed, ...derived].filter((a) => (seen.has(a.label) ? false : (seen.add(a.label), true))).slice(0, 4);
  }, [lastAnswer, lastGoal, t]);

  const onFollowUp = (action: HoloQuickAction) => {
    if (action.run.kind === 'send' && action.run.text.startsWith('goal:')) return onGoal(action.run.text.slice(5));
    if (action.id === 'list:open') return onClose();
    return void runQuickAction(action);
  };

  const renderAssistant = (msg: ChatMessage) => {
    const id = String(msg.id);
    const meta = (msg.metadata ?? {}) as Record<string, any>;
    const pending = !!msg.pending && !msg.content.trim();

    if (meta.type === 'changes_applied') {
      return (
        <HoloAnswerBubble key={id} messageId={id} reportText={msg.content} holoImage={HOLO_SHOPPING} testID={`bubble-holo-${id}`}>
          <AppliedChangesBubble text={msg.content} onUndo={() => void onUndo(id)} undone={undoneMessageIds.has(id)} testID={`applied-${id}`} />
        </HoloAnswerBubble>
      );
    }

    const proposal = meta.shoppingProposal as ShoppingProposal | undefined;
    if (proposal?.items?.length) {
      // Applied or kept: the card folds back to its sentence (`ctx-06`). A
      // proposal that changes nothing against the list says so.
      const settled = appliedMessageIds.has(id) || keptMessageIds.has(id);
      const changes = settled ? [] : proposalChanges(proposal, items, sameProduct, priceMinor);
      const summary = (proposal.summary || msg.content || '').trim();
      if (settled || changes.length === 0) {
        return (
          <HoloAnswerBubble key={id} messageId={id} reportText={msg.content} holoImage={HOLO_SHOPPING} testID={`bubble-holo-${id}`}>
            {summary ? <Text style={[styles.holoText, { color: p.text }]}>{summary}</Text> : null}
            {!settled ? <Text style={[styles.holoMuted, { color: p.muted }]}>{t('holoChatV2.listChat.no_changes')}</Text> : null}
          </HoloAnswerBubble>
        );
      }
      return (
        <HoloAnswerBubble key={id} messageId={id} reportText={msg.content} holoImage={HOLO_SHOPPING} wide testID={`bubble-holo-${id}`}>
          {summary ? <Text style={[styles.holoText, { color: p.text }]}>{summary}</Text> : null}
          <ListChangesCard
            changes={changes}
            displayName={translateProductName}
            formatMinor={formatMinor}
            busy={applyingMessageId === id}
            note={priceNote}
            onApply={(enabled) => void onApplyChanges(id, enabled)}
            onKeep={() => onKeepList(id)}
            testID={`list-changes-${id}`}
          />
        </HoloAnswerBubble>
      );
    }

    const answer = meta.shoppingAnswer as ScopedAnswerData | undefined;
    if (answer) {
      return (
        <HoloAnswerBubble key={id} messageId={id} reportText={msg.content} holoImage={HOLO_SHOPPING} testID={`bubble-holo-${id}`}>
          <ScopedAnswerV2 content={msg.content} answer={answer} />
        </HoloAnswerBubble>
      );
    }
    return <MessageBubbleV2 key={id} message={{ id, role: 'assistant', content: msg.content, metadata: msg.metadata, pending }} holoImage={HOLO_SHOPPING} />;
  };

  const meta = [
    { text: t('holoChatV2.listChat.items_count', { count: items.length }) },
    ...(estimatedTotalText ? [{ text: t('holoChatV2.listChat.about', { total: estimatedTotalText }) }] : []),
  ];

  // Cards that leave the chat close this modal first (see ChatPanelContext).
  const panelNav = React.useMemo(() => ({ beforeNavigate: onClose }), [onClose]);

  return (
    <ChatPanelNavigationProvider value={panelNav}>
    <ScreenBackground>
      <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
        <View style={styles.headerWrap}>
          <ScopedChatHeader kicker={t('holoChatV2.listChat.kicker')} title={t('holoChatV2.listChat.title')} onBack={onClose} onHistory={onHistory} testID="list-chat" />
        </View>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView ref={scrollRef} style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <ScopedAttachmentCard iconName="cart-outline" title={t('holoChatV2.listChat.your_list')} meta={meta} expanded={expanded} onToggle={onToggleExpanded} testID="list-chat-attachment" />
            {expanded && items.length > 0 ? (
              <View style={[styles.fullList, { backgroundColor: p.surface, borderColor: p.surfaceBorder }]} testID="list-chat-full">
                {items.map((item, i) => (
                  <View key={`${item.name}_${i}`} style={styles.fullRow}>
                    <Text style={[styles.line, { color: p.text }]} numberOfLines={1}>{item.displayName}</Text>
                    <Text style={[styles.line, { color: p.muted }]}>{item.quantityText}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {messages.length === 0 ? (
              <>
                <OpeningBubble title={opening.title} subtitle={opening.subtitle} holoImage={HOLO_SHOPPING} thinking={isSending} testID="list-chat-opening" />
                <TryChips kicker={t('holoChatV2.listChat.make_it')} chips={chips} onPress={(chip) => onGoal(chip.id)} note={t('holoChatV2.listChat.apply_note')} testID="list-chat-goals" />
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
                  if (action) onFollowUp(action);
                }}
              />
            ) : null}
            <ChatComposerV2
              value={input}
              onChangeText={onChangeInput}
              onSend={onSend}
              placeholder={t('holoChatV2.listChat.placeholder')}
              inputRef={inputRef}
              isSending={isSending}
              sendDisabled={isSending || (input.trim().length === 0 && !photoAttachment)}
              isRecording={isRecording}
              recordingDuration={recordingDuration}
              onVoicePress={onVoicePress}
              onCameraPress={onCameraPress}
              attachment={photoAttachment}
              testID="list-chat"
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
  fullList: { borderRadius: 24, borderWidth: 1, paddingHorizontal: spacing.base, paddingVertical: spacing.sm, marginBottom: spacing.md },
  fullRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.sm },
  line: { fontSize: 15, lineHeight: 22 },
  holoText: { fontSize: 16, lineHeight: 23 },
  holoMuted: { fontSize: 14, lineHeight: 20, marginTop: spacing.xs },
});
