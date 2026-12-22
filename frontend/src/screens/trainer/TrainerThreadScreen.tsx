import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  AppState,
  Animated,
  Alert,
  ScrollView,
} from 'react-native';
import { Image } from 'expo-image';
import { ThreadAttachments, attachmentsOf } from '@/components/trainer/thread/ThreadAttachments';
import { MAX_FILES, MAX_FILE_BYTES, pdfPickerAvailable, pickPdfs, pickPhotos, uploadAttachment, type LocalAttachment } from '@/services/trainerAttachments';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { borderRadius } from '@/theme/borderRadius';
import { getChatBubbleStyle } from '@/utils/glassmorphism';
import {
  fetchTrainerThread,
  markTrainerThreadRead,
  sendTrainerMessage,
  type ThreadMessage,
  type ThreadState,
} from '@/services/trainerApi';
import { TrainerThreadCard } from '@/components/trainer/thread/TrainerThreadCard';
import { TrainerCardPreviewModal } from '@/components/trainer/thread/TrainerCardPreviewModal';
import { TrainerLineCard } from '@/components/trainer/thread/TrainerLineCard';
import { MacroGoalCard } from '@/components/trainer/challenge/MacroGoalCard';
import { TrainerAvatar } from '@/components/trainer/TrainerAvatar';
import { dayBucket, formatClock, groupMessages, parseBody, trainerInitials } from '@/components/trainer/thread/trainerThreadFormat';
import { holoAlert } from '@/store/useHoloPromptStore';
import { isFeatureEnabled } from '@/services/featureFlags';
import { intlLocale } from '@/i18n/intlLocale';

/** How often the open thread refetches while it is focused and the app is active. */
export const THREAD_POLL_MS = 15_000;

/** What a reply quotes: the card's title, or the start of the message. */
function quoteTitle(message: ThreadMessage): string {
  const body = parseBody(message);
  const title = body.title?.trim();
  if (title) return title;
  const text = body.text?.trim() ?? body.note?.trim() ?? '';
  return text.length > 40 ? `${text.slice(0, 40)}…` : text;
}

type Row =
  | { kind: 'separator'; id: string; label: string }
  | { kind: 'message'; id: string; message: ThreadMessage };

/** Coach Line send button: shown only while there is text, fading in over 150 ms. */
const SendButton: React.FC<{ onPress: () => void; disabled: boolean; label: string; color: string; iconColor: string; reduceMotion: boolean }> = ({
  onPress,
  disabled,
  label,
  color,
  iconColor,
  reduceMotion,
}) => {
  const fade = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: true }).start();
  }, [fade, reduceMotion]);
  return (
    <Animated.View style={{ opacity: fade }}>
      <TouchableOpacity
        onPress={onPress}
        disabled={disabled}
        style={[styles.lineSend, { backgroundColor: color }]}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={label}
        testID="trainer-thread-send"
      >
        <Ionicons name="arrow-up" size={20} color={iconColor} />
      </TouchableOpacity>
    </Animated.View>
  );
};

export const TrainerThreadScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<any>();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const reduceMotion = useReduceMotion();
  const [lux] = useState(() => isFeatureEnabled('coach_line'));

  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<ThreadState | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [preview, setPreview] = useState<ThreadMessage | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const listRef = useRef<FlatList<Row>>(null);
  const inputRef = useRef<TextInput>(null);
  const [replyTo, setReplyTo] = useState<ThreadMessage | null>(null);
  /** Dec 2026: photos and PDFs waiting to go with the next message. */
  const [pending, setPending] = useState<LocalAttachment[]>([]);

  const linked = Boolean(state?.link);
  const readOnly = !linked && (state?.messages.length ?? 0) > 0;
  const trainerName = state?.link?.trainerName?.trim() ?? null;
  const canSend = linked && !sending;

  const reload = useCallback(async () => {
    const next = await fetchTrainerThread();
    // A failed background refresh keeps what is on screen.
    setState((prev) => next ?? prev);
    setLoading(false);
    if (next && next.unreadCount > 0) {
      const ids = next.messages.filter((m) => m.sender === 'trainer' && !m.readAt).map((m) => m.btMessageId);
      if (ids.length) await markTrainerThreadRead(ids);
      const after = await fetchTrainerThread();
      if (after) setState(after);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      reload();
      let timer: ReturnType<typeof setInterval> | null = null;
      const start = () => {
        if (timer === null) timer = setInterval(() => { reload(); }, THREAD_POLL_MS);
      };
      const stop = () => {
        if (timer !== null) { clearInterval(timer); timer = null; }
      };
      if (AppState.currentState === 'active') start();
      const sub = AppState.addEventListener('change', (next) => {
        if (next === 'active') { reload(); start(); } else stop();
      });
      return () => { stop(); sub.remove(); };
    }, [reload]),
  );

  // Reply from an opened message: quote it above the composer and focus the field.
  const replyParam: string | undefined = route.params?.replyTo;
  useEffect(() => {
    if (!replyParam || !state) return;
    const quoted = state.messages.find((m) => m.btMessageId === replyParam);
    if (quoted) {
      setReplyTo(quoted);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
    (navigation as unknown as { setParams: (p: Record<string, unknown>) => void }).setParams({ replyTo: undefined });
  }, [replyParam, state, navigation]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await reload(); } finally { setRefreshing(false); }
  }, [reload]);

  useEffect(() => {
    if ((state?.messages.length ?? 0) > 0) {
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: !reduceMotion }));
    }
  }, [state?.messages.length, reduceMotion]);

  const rows: Row[] = useMemo(() => {
    const msgs = state?.messages ?? [];
    const out: Row[] = [];
    if (lux) {
      for (const group of groupMessages(msgs)) {
        const clock = formatClock(group.startedAt);
        let label = clock;
        if (group.firstOfDay) {
          const bucket = dayBucket(group.startedAt);
          const day =
            bucket === 'today' ? t('trainer.thread.today')
              : bucket === 'yesterday' ? t('trainer.thread.yesterday')
                : new Date(group.startedAt).toLocaleDateString(intlLocale(i18n?.language), { day: 'numeric', month: 'short' });
          label = `${day.toUpperCase()} · ${clock}`;
        }
        out.push({ kind: 'separator', id: `time-${group.id}`, label });
        for (const m of group.messages) out.push({ kind: 'message', id: m.id, message: m });
      }
      return out;
    }
    let lastSep: string | null = null;
    for (const m of msgs) {
      const bucket = dayBucket(m.createdAt);
      const label =
        bucket === 'today' ? t('trainer.thread.today').toUpperCase()
          : bucket === 'yesterday' ? t('trainer.thread.yesterday').toUpperCase()
            : new Date(m.createdAt).toLocaleDateString();
      if (label !== lastSep) {
        out.push({ kind: 'separator', id: `sep-${m.id}`, label });
        lastSep = label;
      }
      out.push({ kind: 'message', id: m.id, message: m });
    }
    return out;
  }, [state?.messages, t, lux, i18n?.language]);

  const lastMineId = useMemo(() => {
    const msgs = state?.messages ?? [];
    for (let i = msgs.length - 1; i >= 0; i -= 1) if (msgs[i]?.sender === 'client') return msgs[i]!.id;
    return null;
  }, [state?.messages]);

  // 18 Dec 2026 (Mariia): the coach spoke last, so one tap answers. Sent as the client's own words.
  const showQuick = useMemo(() => {
    const msgs = state?.messages ?? [];
    const last = msgs[msgs.length - 1];
    return Boolean(last && last.sender === 'trainer' && last.kind === 'text');
  }, [state?.messages]);
  const QUICK = ['ok', 'move', 'unwell'] as const;

  const addFiles = (from: 'library' | 'camera' | 'pdf') => {
    const room = MAX_FILES - pending.length;
    if (room <= 0) { holoAlert(t('trainer.thread.attach.limit', { count: MAX_FILES })); return; }
    void (async () => {
      const got = from === 'pdf' ? await pickPdfs(room) : await pickPhotos(from === 'camera', room);
      if (got === 'denied') { holoAlert(t('trainer.thread.attach.denied')); return; }
      const tooBig = got.filter((a) => a.size > MAX_FILE_BYTES);
      if (tooBig.length) holoAlert(t('trainer.thread.attach.tooBig'));
      setPending((p) => [...p, ...got.filter((a) => a.size <= MAX_FILE_BYTES)].slice(0, MAX_FILES));
    })();
  };
  const openAttach = () => {
    const buttons: { text: string; onPress?: () => void; style?: 'cancel' }[] = [
      { text: t('trainer.thread.attach.library'), onPress: () => addFiles('library') },
      { text: t('trainer.thread.attach.camera'), onPress: () => addFiles('camera') },
    ];
    if (pdfPickerAvailable()) buttons.push({ text: t('trainer.thread.attach.pdf'), onPress: () => addFiles('pdf') });
    buttons.push({ text: t('common.cancel'), style: 'cancel' });
    Alert.alert(t('trainer.thread.attach.title'), undefined, buttons);
  };

  const handleSend = async (quick?: string) => {
    const text = (quick ?? draft).trim();
    const files = quick ? [] : pending;
    if ((!text && files.length === 0) || !canSend) return;
    setSending(true);
    if (!quick) { setDraft(''); setPending([]); }
    const optimistic: ThreadMessage = {
      id: `local-${Date.now()}`,
      btMessageId: `local-${Date.now()}`,
      sender: 'client',
      kind: 'text',
      cardType: null,
      body: { text, ...(files.length ? { attachments: files.map((f) => ({ kind: f.kind, name: f.name, mime: f.mime, size: f.size, url: f.uri, width: f.width, height: f.height })) } : {}) },
      replyToBtId: replyTo?.btMessageId ?? null,
      clientAction: null,
      delivery: 'queued',
      createdAt: new Date().toISOString(),
      readAt: null,
    };
    setState((prev) =>
      prev
        ? { ...prev, messages: [...prev.messages, optimistic] }
        : { link: null, threadId: null, btThreadId: null, unreadCount: 0, messages: [optimistic] },
    );
    const quoted = replyTo?.btMessageId ?? null;
    setReplyTo(null);
    const uploaded: NonNullable<Awaited<ReturnType<typeof uploadAttachment>>>[] = [];
    for (const f of files) {
      const up = await uploadAttachment(f);
      if (!up) {
        setSending(false);
        setPending(files);
        setState((prev) => prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== optimistic.id) } : prev);
        holoAlert(t('trainer.thread.attach.failed'));
        return;
      }
      uploaded.push(up);
    }
    const res = await sendTrainerMessage(text, quoted, uploaded);
    setSending(false);
    if (!res.ok) {
      setState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          messages: prev.messages.map((m) =>
            m.id === optimistic.id ? { ...m, delivery: 'failed' as const } : m,
          ),
        };
      });
      holoAlert(t('trainer.thread.failed'), res.message);
      return;
    }
    await reload();
  };

  const renderLineBubble = (message: ThreadMessage) => {
    if (message.kind === 'card' && message.sender === 'trainer' && message.cardType === 'macro_goal') {
      return <MacroGoalCard message={message} trainerName={trainerName} onDone={reload} />;
    }
    if (message.kind === 'card' && message.sender === 'trainer') {
      return (
        <View style={[styles.bubbleRow, styles.rowStart, styles.lineCardRow]}>
          <TrainerLineCard message={message} onPreview={() => setPreview(message)} />
        </View>
      );
    }
    const isClient = message.sender === 'client';
    const body = parseBody(message);
    const text = typeof body.text === 'string' ? body.text : '';
    const files = attachmentsOf(body);
    let status: string | null = null;
    if (isClient) {
      if (message.delivery === 'failed') status = t('trainer.thread.failed');
      else if (message.delivery === 'queued') // 18 Dec 2026: the server delivers within a minute; the phone is online, so no "when you are online".
        status = t('trainer.thread.sending');
      else if (message.id === lastMineId && message.readAt) status = t('trainer.thread.seen');
    }
    return (
      <View style={[styles.bubbleRow, isClient ? styles.rowEnd : styles.rowStart]}>
        {files.length ? <ThreadAttachments items={files} mine={isClient} /> : null}
        {text ? <View
          testID={isClient ? 'trainer-bubble-client' : 'trainer-bubble-trainer'}
          style={[
            styles.bubble,
            isClient
              ? { backgroundColor: isLight ? 'rgba(248, 246, 240, 0.98)' : 'rgba(248, 246, 240, 0.92)' }
              : [getChatBubbleStyle(isLight), { borderColor: colors.cardBorder }],
          ]}
        >
          <Text style={[styles.bubbleText, { color: isClient && !isLight ? '#1a1a1a' : colors.text }]}>{text}</Text>
        </View> : null}
        {status ? (
          <Text style={[styles.metaLine, { color: colors.textTertiary }]} testID="trainer-thread-status">{status}</Text>
        ) : null}
        {isClient && message.delivery === 'failed' ? (
          <TouchableOpacity onPress={() => handleSend()} accessibilityRole="button" accessibilityLabel={t('trainer.thread.retry')}>
            <Text style={{ color: colors.textSecondary, fontSize: typography.fontSize.caption }} testID="trainer-thread-retry">{t('trainer.thread.retry')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  const renderBubble = (message: ThreadMessage) => {
    if (lux) return renderLineBubble(message);
    if (message.kind === 'card' && message.sender === 'trainer' && message.cardType === 'macro_goal') {
      return <MacroGoalCard message={message} trainerName={trainerName} onDone={reload} />;
    }
    if (message.kind === 'card' && message.sender === 'trainer') {
      return (
        <TrainerThreadCard message={message} onPreview={() => setPreview(message)} />
      );
    }

    const isClient = message.sender === 'client';
    const body = parseBody(message);
    const text = typeof body.text === 'string' ? body.text : '';
    const files = attachmentsOf(body);
    const trainerGlow = !isLight && !reduceMotion
      ? {
          shadowColor: colors.glowTurquoise,
          shadowOpacity: 0.45,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 0 },
        }
      : {};

    return (
      <View style={[styles.bubbleRow, isClient ? styles.rowEnd : styles.rowStart]}>
        {files.length ? <ThreadAttachments items={files} mine={isClient} /> : null}
        {text ? <View
          style={[
            styles.bubble,
            isClient
              ? {
                  backgroundColor: isLight ? 'rgba(248, 246, 240, 0.98)' : 'rgba(248, 246, 240, 0.92)',
                }
              : [
                  getChatBubbleStyle(isLight),
                  {
                    borderColor: isLight ? 'rgba(50, 192, 181, 0.35)' : 'rgba(50, 192, 181, 0.45)',
                  },
                  trainerGlow,
                ],
          ]}
        >
          <Text style={[styles.bubbleText, { color: isClient && !isLight ? '#1a1a1a' : colors.text }]}>{text}</Text>
        </View> : null}
        <Text style={[styles.metaLine, { color: colors.textTertiary }]}>
          {formatClock(message.createdAt)}
          {isClient && message.delivery === 'queued' ? ` · ${t('trainer.thread.sending')}` : ''}
          {isClient && message.delivery === 'failed' ? ` · ${t('trainer.thread.failed')}` : ''}
          {isClient && message.delivery === 'sent' && message.readAt ? ` · ${t('trainer.thread.read')}` : ''}
          {isClient && message.delivery === 'queued' && message.id.startsWith('local-') ? ` · ${t('trainer.thread.sending')}` : ''}
        </Text>
        {isClient && message.delivery === 'failed' ? (
          <TouchableOpacity onPress={() => handleSend()} accessibilityRole="button" accessibilityLabel={t('trainer.thread.retry')}>
            <Text style={{ color: colors.deepTurquoise, fontSize: typography.fontSize.caption }}>{t('trainer.thread.retry')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  const empty = !loading && rows.length === 0;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={12}>
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.headerMid}>
            {lux ? (
              <TrainerAvatar name={trainerName} size={44} testID="trainer-thread-avatar" />
            ) : (
              <View style={[styles.avatar, { borderColor: colors.deepTurquoise }]}>
                <Text style={[styles.avatarText, { color: colors.text }]}>{trainerInitials(trainerName)}</Text>
              </View>
            )}
            <View style={lux ? styles.flex : undefined}>
              <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={lux ? 1 : undefined}>
                {t('trainer.thread.title', { name: trainerName ?? t('trainer.plan.yourTrainer') })}
              </Text>
              <Text style={[styles.headerSub, { color: lux ? colors.textSecondary : colors.deepTurquoise }]} numberOfLines={lux ? 1 : undefined}>
                {t('trainer.thread.subtitle')}
              </Text>
            </View>
          </View>
          {lux ? (
            <TouchableOpacity
              onPress={() => (navigation as { navigate: (s: string) => void }).navigate('TrainerSharing')}
              style={[styles.shareIcon, getChatBubbleStyle(isLight), { borderColor: colors.cardBorder }]}
              accessibilityRole="button"
              accessibilityLabel={t('trainer.thread.sharing_a11y')}
              testID="trainer-thread-sharing"
            >
              <Ionicons name="shield-outline" size={20} color={colors.text} />
            </TouchableOpacity>
          ) : (
          <TouchableOpacity
            onPress={() => (navigation as { navigate: (s: string) => void }).navigate('TrainerSharing')}
            style={[styles.shareBtn, getChatBubbleStyle(isLight)]}
            accessibilityRole="button"
            accessibilityLabel={t('trainer.thread.sharing')}
          >
            <Text style={[styles.shareText, { color: colors.text }]}>{t('trainer.thread.sharing')}</Text>
          </TouchableOpacity>
          )}
        </View>

        {loading ? (
          <View style={styles.centre}>
            <ActivityIndicator color={lux ? colors.textSecondary : colors.deepTurquoise} testID="trainer-thread-loading" />
          </View>
        ) : (
          <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={8}>
            <FlatList
              ref={listRef}
              data={rows}
              keyExtractor={(r) => r.id}
              refreshing={refreshing}
              onRefresh={onRefresh}
              contentContainerStyle={[styles.list, empty && styles.listEmpty]}
              renderItem={({ item }) => {
                if (item.kind === 'separator') {
                  return (
                    <Text style={[styles.sep, { color: colors.textTertiary }]} accessibilityRole="header">
                      {item.label}
                    </Text>
                  );
                }
                return renderBubble(item.message);
              }}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                    {readOnly ? t('trainer.thread.unlinked') : t('trainer.thread.empty')}
                  </Text>
                  {!linked && !readOnly ? (
                    <TouchableOpacity
                      onPress={() => (navigation as { navigate: (s: string) => void }).navigate('Trainer')}
                      accessibilityRole="button"
                    >
                      <Text style={{ color: colors.deepTurquoise, marginTop: spacing.md }}>{t('trainer.connect.kicker')}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              }
            />

            {readOnly ? (
              <View style={[styles.readOnlyBar, { borderColor: colors.cardBorder }]}>
                <Text style={{ color: colors.textSecondary }}>{t('trainer.thread.unlinked')}</Text>
              </View>
            ) : (
              <View>
              {showQuick && canSend && !draft ? (
                <View style={styles.quickRow} testID="trainer-quick-replies">
                  {QUICK.map((k) => (
                    <TouchableOpacity
                      key={k}
                      onPress={() => handleSend(t(`trainer.thread.quick.${k}`))}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      style={[styles.quickChip, { borderColor: colors.cardBorder }]}
                      testID={`trainer-quick-${k}`}
                    >
                      <Text style={[styles.quickText, { color: colors.text }]}>{t(`trainer.thread.quick.${k}`)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              {replyTo ? (
                <View style={styles.quote} testID="trainer-thread-quote">
                  <View style={[styles.quoteBar, { backgroundColor: colors.mintTeal }]} />
                  <Ionicons name="return-down-forward" size={14} color={colors.mintTeal} />
                  <Text style={[styles.quoteText, { color: colors.textSecondary }]} numberOfLines={1}>
                    {t('trainer.sheet.replyingTo', { title: quoteTitle(replyTo) })}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setReplyTo(null)}
                    accessibilityRole="button"
                    accessibilityLabel={t('trainer.sheet.cancelReply')}
                    hitSlop={10}
                  >
                    <Ionicons name="close" size={16} color={colors.textTertiary} />
                  </TouchableOpacity>
                </View>
              ) : null}
              {pending.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pendingRow} testID="trainer-pending-files">
                  {pending.map((f) => (
                    <View key={f.key} style={[styles.pendingItem, { borderColor: colors.cardBorder }]}>
                      {f.kind === 'image'
                        ? <Image source={{ uri: f.uri }} style={styles.pendingThumb} contentFit="cover" />
                        : <View style={[styles.pendingThumb, styles.pendingPdf]}><Ionicons name="document-text" size={22} color="#1E9C93" /><Text numberOfLines={1} style={[styles.pendingPdfName, { color: colors.textSecondary }]}>{f.name}</Text></View>}
                      <TouchableOpacity onPress={() => setPending((p) => p.filter((x) => x.key !== f.key))} style={styles.pendingX} accessibilityRole="button" accessibilityLabel={t('trainer.thread.attach.remove')} hitSlop={8}>
                        <Ionicons name="close" size={13} color="#fff" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              ) : null}
              {lux ? (
                <View style={styles.lineComposer}>
                  <View style={[styles.linePill, getChatBubbleStyle(isLight), { borderColor: colors.cardBorder }]}>
                    <TouchableOpacity onPress={openAttach} disabled={!canSend} style={styles.attachBtn} accessibilityRole="button" accessibilityLabel={t('trainer.thread.attach.title')} testID="trainer-attach" hitSlop={8}>
                      <Ionicons name="add" size={22} color={colors.deepTurquoise} />
                    </TouchableOpacity>
                    <TextInput
                      ref={inputRef}
                      value={draft}
                      onChangeText={setDraft}
                      editable={canSend}
                      placeholder={trainerName ? t('trainer.thread.placeholder_name', { name: trainerName }) : t('trainer.thread.placeholder')}
                      placeholderTextColor={colors.textSecondary}
                      style={[styles.lineInput, { color: colors.text }]}
                      accessibilityLabel={t('trainer.thread.placeholder')}
                      multiline
                    />
                    {draft.trim() || pending.length ? (
                      <SendButton
                        onPress={() => handleSend()}
                        disabled={!canSend}
                        label={t('trainer.thread.send')}
                        color={colors.deepTurquoise}
                        iconColor={isLight ? '#0a0a0a' : colors.background}
                        reduceMotion={reduceMotion}
                      />
                    ) : null}
                  </View>
                </View>
              ) : (
              <View style={[styles.composer, { borderColor: colors.cardBorder }]}>
                <TouchableOpacity onPress={openAttach} disabled={!canSend} style={styles.attachBtn} accessibilityRole="button" accessibilityLabel={t('trainer.thread.attach.title')} hitSlop={8}>
                  <Ionicons name="add" size={24} color={colors.deepTurquoise} />
                </TouchableOpacity>
                <TextInput
                  ref={inputRef}
                  value={draft}
                  onChangeText={setDraft}
                  editable={canSend}
                  placeholder={t('trainer.thread.placeholder')}
                  placeholderTextColor={colors.textSecondary}
                  style={[styles.input, { color: colors.text, backgroundColor: isLight ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.06)' }]}
                  accessibilityLabel={t('trainer.thread.placeholder')}
                />
                <TouchableOpacity
                  onPress={() => handleSend()}
                  disabled={!canSend || (!draft.trim() && !pending.length)}
                  style={[
                    styles.send,
                    { backgroundColor: colors.deepTurquoise, opacity: !canSend || (!draft.trim() && !pending.length) ? 0.45 : 1 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t('trainer.thread.send')}
                >
                  <Ionicons name="arrow-forward" size={22} color={isLight ? '#0a0a0a' : colors.background} />
                </TouchableOpacity>
              </View>
              )}
              </View>
            )}
          </KeyboardAvoidingView>
        )}
      </SafeAreaView>

      <TrainerCardPreviewModal
        visible={preview != null}
        message={preview}
        trainerName={trainerName}
        onClose={() => setPreview(null)}
        onActionDone={reload}
      />
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  quickChip: { paddingHorizontal: 14, height: 36, borderRadius: 18, borderWidth: 1, justifyContent: 'center' },
  quickText: { fontSize: 14 },
  container: { flex: 1 },
  quote: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.base, paddingTop: spacing.sm },
  quoteBar: { width: 2, alignSelf: 'stretch', borderRadius: 1 },
  quoteText: { flex: 1, fontSize: typography.fontSize.caption },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  headerMid: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '600', fontSize: typography.fontSize.caption },
  headerTitle: { fontSize: typography.fontSize.body, fontWeight: typography.fontWeight.semiBold },
  headerSub: { fontSize: typography.fontSize.micro },
  shareBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.round,
  },
  shareText: { fontSize: typography.fontSize.caption, fontWeight: typography.fontWeight.semiBold },
  list: { paddingHorizontal: spacing.base, paddingBottom: spacing.md, gap: spacing.md },
  listEmpty: { flexGrow: 1, justifyContent: 'center' },
  sep: {
    textAlign: 'center',
    fontSize: typography.fontSize.micro,
    fontWeight: typography.fontWeight.semiBold,
    letterSpacing: 0.8,
    marginVertical: spacing.sm,
  },
  bubbleRow: { marginBottom: spacing.sm, maxWidth: '100%' },
  rowStart: { alignSelf: 'flex-start' },
  rowEnd: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  bubble: {
    maxWidth: '88%',
    borderRadius: borderRadius.large,
    borderWidth: 1,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  bubbleText: { fontSize: typography.fontSize.body, lineHeight: typography.lineHeight.body },
  metaLine: { fontSize: typography.fontSize.micro, marginTop: 4 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyWrap: { padding: spacing.xl, alignItems: 'center' },
  emptyText: { textAlign: 'center', fontSize: typography.fontSize.body },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    borderRadius: borderRadius.round,
    paddingHorizontal: spacing.base,
    paddingVertical: Platform.OS === 'ios' ? spacing.sm : spacing.xs,
    fontSize: typography.fontSize.body,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineCardRow: { width: '100%' },
  lineComposer: { paddingHorizontal: spacing.base, paddingVertical: spacing.sm },
  attachBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(50,192,181,0.10)', marginRight: 6, alignSelf: 'center' },
  pendingRow: { gap: 8, paddingHorizontal: spacing.base, paddingTop: spacing.sm },
  pendingItem: { borderRadius: 16, borderWidth: 1, overflow: 'visible' },
  pendingThumb: { width: 64, height: 64, borderRadius: 15 },
  pendingPdf: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(50,192,181,0.08)', paddingHorizontal: 4 },
  pendingPdfName: { fontSize: 10, marginTop: 2, maxWidth: 58 },
  pendingX: { position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(12,18,20,0.78)' },
  linePill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    minHeight: 44,
    borderRadius: 22,
    paddingLeft: spacing.base,
    paddingRight: 4,
    paddingVertical: 4,
  },
  lineInput: {
    flex: 1,
    maxHeight: 120,
    paddingVertical: Platform.OS === 'ios' ? 8 : 4,
    fontSize: typography.fontSize.body,
  },
  lineSend: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readOnlyBar: {
    padding: spacing.base,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
});
