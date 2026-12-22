/**
 * Profile → Settings → Trainer. Where the client's consent lives.
 *
 * Two states in one screen: no link, so a code field and the scopes that will be
 * granted with it; or a link, so the same scopes read-only plus Disconnect.
 *
 * Scopes are shown, not hidden behind "connect and see". The client picks what the
 * trainer may do before the link exists, because that is the only moment where
 * saying no costs nothing.
 *
 * Four of the toggles in the contract are real but have no data behind them in
 * Holo yet — activity, nutrition, sleep, weight. They are rendered disabled rather
 * than omitted, so the client can see the shape of the thing they have not agreed
 * to, and so the list does not silently change under them when Holo Sport lands.
 * The server refuses those scopes too: the screen is not the only gate.
 */

import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
  ActivityIndicator,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { borderRadius } from '@/theme/borderRadius';
import { holoAlert, holoPrompt } from '@/store/useHoloPromptStore';
import { useProfileV2 } from '@/hooks/useProfileV2';
import { useUserStore } from '@/store/useUserStore';
import { useTrainerBubbleStore } from '@/store/useTrainerBubbleStore';
import { GroupCard, GroupEyebrow, GroupRow } from '@/components/profile/ProfileGroup';
import { NoteCard, SettingsPageHeader, useSheetFrames } from '@/components/profile/SettingsSheet';
import {
  fetchLinkInfo,
  linkTrainer,
  unlinkTrainer,
  type LinkInfo,
  type TrainerScope,
} from '@/services/trainerApi';
import { trainerLinkShareName } from './trainerLinkShareName';
import { isFeatureEnabled } from '@/services/featureFlags';
import { useCoachStore } from '@/coach/useCoachStore';
import { trackFeature } from '@/services/insightEventTracker';

/**
 * One row per thing the client can agree to, in the order they will read them.
 *
 * `scopes` is what the row grants — "Meal plans" is one decision that grants two
 * scopes, because a meal plan whose recipes cannot come with it is not a meal plan.
 */
type ToggleRow = {
  key: string;
  labelKey: string;
  bodyKey: string;
  icon: string;
  scopes: TrainerScope[];
  defaultOn?: boolean;
};

const ROWS: ToggleRow[] = [
  {
    key: 'training',
    labelKey: 'trainer.scopes.trainingPlans',
    bodyKey: 'trainer.scopes.trainingPlansBody',
    icon: 'barbell-outline',
    scopes: ['training_plan.write'],
    defaultOn: true,
  },
  {
    key: 'meal',
    labelKey: 'trainer.scopes.mealPlans',
    bodyKey: 'trainer.scopes.mealPlansBody',
    icon: 'restaurant-outline',
    scopes: ['meal_plan.write', 'recipe.write'],
    defaultOn: true,
  },
  {
    key: 'shopping',
    labelKey: 'trainer.scopesExtra.shoppingList',
    bodyKey: 'trainer.scopesExtra.shoppingListBody',
    icon: 'cart-outline',
    scopes: ['shopping_list.write'],
    defaultOn: true,
  },
  {
    key: 'nutrition',
    labelKey: 'trainer.sharing.meals',
    bodyKey: 'trainer.sharing.mealsBody',
    icon: 'flame-outline',
    scopes: ['nutrition.daily_summary'],
  },
  {
    key: 'mealPlanRead',
    labelKey: 'trainer.scopesExtra.mealPlanRead',
    bodyKey: 'trainer.scopesExtra.mealPlanReadBody',
    icon: 'calendar-outline',
    scopes: ['meal_plan.read'],
  },
  {
    key: 'feedback',
    labelKey: 'trainer.sharing.feedback',
    bodyKey: 'trainer.sharing.feedbackBody',
    icon: 'chatbubble-ellipses-outline',
    scopes: ['feedback.read'],
  },
];

/** Coach space: offered only while the server lists it as grantable (coach_space on). Off until the client turns it on. */
const WEIGHT_ROW: ToggleRow = {
  key: 'coach_weight',
  labelKey: 'coach.sharing.weight',
  bodyKey: 'coach.sharing.weight_body',
  icon: 'scale-outline',
  scopes: ['weight.daily'],
  defaultOn: false,
};

/** Coach space: the sets logged for the trainer's plan go to the trainer (training.sets). Off until turned on. */
const SETS_ROW: ToggleRow = {
  key: 'coach_sets',
  labelKey: 'coach.sharing.sets',
  bodyKey: 'coach.sharing.sets_body',
  icon: 'barbell-outline',
  scopes: ['training.sets'],
  defaultOn: false,
};

/** Coach space: the weekly check-in goes to the trainer (checkin.weekly). Off until turned on. */
const CHECKIN_ROW: ToggleRow = {
  key: 'coach_checkin',
  labelKey: 'coach.sharing.checkin',
  bodyKey: 'coach.sharing.checkin_body',
  icon: 'heart-outline',
  scopes: ['checkin.weekly'],
  defaultOn: false,
};

/**
 * One section of the page. Legacy = a Card with its title inside; Profile v2 =
 * the title as an eyebrow above a group card. Module-level so the code field
 * inside keeps focus across renders.
 */
const Section: React.FC<{ v2: boolean; title: string; titleColor: string; children: React.ReactNode }> = ({ v2, title, titleColor, children }) =>
  v2 ? (
    <View>
      <GroupEyebrow label={title} />
      <GroupCard>{children}</GroupCard>
    </View>
  ) : (
    <Card style={styles.card} padding={spacing.lg}>
      <Text style={[styles.cardTitle, { color: titleColor }]}>{title}</Text>
      {children}
    </Card>
  );

const defaultChoices = () =>
  ROWS.reduce<Record<string, boolean>>((acc, row) => {
    acc[row.key] = row.defaultOn === true;
    return acc;
  }, {});

export const TrainerScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  // Profile v2 look (9 Oct): header, eyebrow + group cards, GroupRow toggles, note card.
  const v2 = useProfileV2();
  const ps = v2 ? { ...styles, ...stylesV2 } : styles;
  const { inputFrame } = useSheetFrames(v2);
  const shareName = trainerLinkShareName(useUserStore((s) => s.profile?.fullName));
  const trainerLabel = t('trainer.plan.yourTrainer');

  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [loading, setLoading] = useState(true);
  // A read that failed is not a disconnect: the last known link stays on screen,
  // and with nothing known yet the page says so instead of offering a new code.
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [choices, setChoices] = useState<Record<string, boolean>>(defaultChoices);

  const load = useCallback(async () => {
    const next = await fetchLinkInfo();
    if (next) {
      setInfo(next);
      setLoadFailed(false);
    } else {
      setLoadFailed(true);
    }
    setLoading(false);
  }, []);

  // Read again whenever the page comes back into view, so a link made or ended
  // elsewhere (the thread, the trainer's side) is what the page shows.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const linked = info?.link ?? null;
  const coachRows = [
    ...(info?.grantable?.includes('weight.daily') || linked?.scopesGranted.includes('weight.daily') ? [WEIGHT_ROW] : []),
    ...(info?.grantable?.includes('training.sets') || linked?.scopesGranted.includes('training.sets') ? [SETS_ROW] : []),
    ...(info?.grantable?.includes('checkin.weekly') || linked?.scopesGranted.includes('checkin.weekly') ? [CHECKIN_ROW] : []),
  ];
  const rows = [...ROWS, ...coachRows];
  const chosenScopes = rows.filter((row) => choices[row.key]).flatMap((row) => row.scopes);

  /** Reverse loop: a client whose coach is not on LEGRAM yet sends them one calm link. */
  const handleInviteCoach = useCallback(async () => {
    try {
      const res = await Share.share({ message: t('trainer.invite.message') });
      if (res.action === Share.sharedAction) trackFeature('coach_invite', 'shared');
    } catch {
      // The share sheet closed or failed: nothing to undo.
    }
  }, [t]);

  const handleConnect = useCallback(async () => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      holoAlert(t('trainer.link.codeMissing'));
      return;
    }
    // The server enforces this too; saying it here saves a round trip and reads
    // as guidance rather than rejection.
    if (chosenScopes.length === 0) {
      holoAlert(t('trainer.link.scopeMissing'));
      return;
    }

    setBusy(true);
    const outcome = await linkTrainer(trimmed, chosenScopes);
    setBusy(false);

    if (outcome.ok) {
      setCode('');
      await load();
      // My Coach (L5): with the Coach space on, the first thing after linking is the calm My Coach page.
      if (isFeatureEnabled('coach_space')) {
        void useCoachStore.getState().load(true);
        (navigation as { navigate: (name: 'MyCoach', params: { welcome: boolean }) => void }).navigate('MyCoach', { welcome: true });
        return;
      }
      holoAlert(t('trainer.link.connected'));
      return;
    }
    // A code that is the wrong shape and a code nobody has are the same problem to
    // the person holding it: check it with your trainer. Anything else is ours.
    const badCode =
      outcome.code === 'bad_trainer_code' || outcome.code === 'unknown_trainer_code';
    holoAlert(badCode ? t('trainer.link.codeInvalid') : t('trainer.link.failed'));
  }, [chosenScopes, code, load, navigation, t]);

  const handleDisconnect = useCallback(async () => {
    const confirmed = await holoPrompt.confirm({
      title: t('trainer.disconnect.title'),
      message: t('trainer.disconnect.body'),
      confirmText: t('trainer.disconnect.confirm'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!confirmed) return;

    setBusy(true);
    const outcome = await unlinkTrainer();
    setBusy(false);

    if (outcome.ok) {
      useTrainerBubbleStore.getState().clearThread();
      setChoices(defaultChoices());
      await load();
      holoAlert(t('trainer.disconnect.done'));
      return;
    }
    holoAlert(t('trainer.disconnect.failed'));
  }, [load, t]);

  const renderRow = (row: ToggleRow, index: number) => {
    // Once linked the grant is a fact, not a preference: changing it means
    // disconnecting and connecting again, which is an explicit act.
    const granted = linked
      ? row.scopes.every((scope) => linked.scopesGranted.includes(scope))
      : choices[row.key];
    const locked = linked !== null || busy;
    const toggle = (
      <Switch
        value={granted}
        onValueChange={(value) =>
          setChoices((prev) => ({ ...prev, [row.key]: value }))
        }
        disabled={locked}
        thumbColor={granted ? colors.deepTurquoise : isLight ? '#f4f3f4' : '#666'}
        trackColor={{
          false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
          true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
        }}
        ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
        testID={`trainer-scope-${row.key}`}
      />
    );

    if (v2) {
      return (
        <GroupRow
          key={row.key}
          label={t(row.labelKey)}
          subtitle={t(row.bodyKey)}
          icon={row.icon as any}
          control={toggle}
          first={index === 0}
        />
      );
    }

    return (
      <View key={row.key} style={styles.row}>
        <Ionicons
          name={row.icon as any}
          size={20}
          color={colors.deepTurquoise}
          style={styles.rowIcon}
        />
        <View style={styles.rowBody}>
          <Text
            style={[
              styles.rowLabel,
              { color: colors.text },
            ]}
          >
            {t(row.labelKey)}
          </Text>
          <Text style={[styles.rowHint, { color: colors.textSecondary }]}>
            {t(row.bodyKey)}
          </Text>
        </View>
        {toggle}
      </View>
    );
  };


  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        {v2 ? (
          <View style={stylesV2.headerWrap}>
            <SettingsPageHeader eyebrow={t('profile.settings')} title={t('trainer.title')} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="trainer" />
          </View>
        ) : (
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
          >
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {t('trainer.title')}
          </Text>
        </View>
        )}

        {loading ? (
          <View style={styles.centre}>
            <ActivityIndicator color={colors.deepTurquoise} />
          </View>
        ) : !info && loadFailed ? (
          <ScrollView style={ps.scroll} contentContainerStyle={ps.content}>
            <Section v2={v2} titleColor={colors.text} title={t('trainer.title')}>
              <Text style={[ps.cardBody, { color: colors.textSecondary }]} testID="trainer-load-failed">
                {t('trainer.link.loadFailed')}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setLoading(true);
                  load();
                }}
                accessibilityRole="button"
                style={{ marginTop: spacing.sm }}
              >
                <Text style={{ color: colors.deepTurquoise, fontWeight: typography.fontWeight.semiBold }}>
                  {t('common.retry')}
                </Text>
              </TouchableOpacity>
            </Section>
          </ScrollView>
        ) : (
          <ScrollView
            style={ps.scroll}
            contentContainerStyle={ps.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {linked ? (
              <Section v2={v2} titleColor={colors.text} title={linked.trainerName?.trim() || t('trainer.link.connectedTo')}>
                <Text style={[ps.cardBody, { color: colors.textSecondary }]}>
                  {t('trainer.link.codeLabel', { code: linked.trainerCode })}
                </Text>
                <TouchableOpacity
                  onPress={() => navigation.navigate('TrainerThread' as never)}
                  accessibilityRole="button"
                  style={{ marginTop: spacing.sm }}
                >
                  <Text style={{ color: colors.deepTurquoise, fontWeight: typography.fontWeight.semiBold }}>
                    {t('trainer.thread.title', { name: linked.trainerName?.trim() || t('trainer.plan.yourTrainer') })}
                  </Text>
                </TouchableOpacity>
              </Section>
            ) : (
              <Section v2={v2} titleColor={colors.text} title={t('trainer.connect.title')}>
                <Text style={[ps.cardBody, { color: colors.textSecondary }]}>
                  {t('trainer.connect.body')}
                </Text>
                <TextInput
                  value={code}
                  onChangeText={setCode}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={16}
                  editable={!busy}
                  placeholder={t('trainer.link.placeholder')}
                  placeholderTextColor={colors.textSecondary}
                  style={[
                    ps.codeInput,
                    {
                      color: colors.text,
                      backgroundColor: isLight ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.06)',
                      borderColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.10)',
                    },
                    inputFrame,
                  ]}
                  testID="trainer-code"
                />
              </Section>
            )}

            <Section v2={v2} titleColor={colors.text} title={t('trainer.scopes.title')}>
              {linked ? (
                // 18 Dec 2026 (Mariia): sharing is changed in place, not by reconnecting.
                <TouchableOpacity
                  onPress={() => navigation.navigate('TrainerSharing' as never)}
                  accessibilityRole="button"
                  testID="trainer-change-sharing"
                >
                  <Text style={[ps.cardBody, { color: colors.deepTurquoise, fontWeight: typography.fontWeight.semiBold }]}>
                    {t('trainer.sharing.title', { name: linked.trainerName?.trim() || t('trainer.plan.yourTrainer') })} →
                  </Text>
                </TouchableOpacity>
              ) : (
                <Text style={[ps.cardBody, { color: colors.textSecondary }]}>
                  {t('trainer.scopes.chooseBody')}
                </Text>
              )}
              {!linked ? (
                <Text style={[ps.cardBody, { color: colors.textSecondary }]}>
                  {t('trainer.scopesExtra.offersDefaultNote')}
                </Text>
              ) : null}
              {rows.map(renderRow)}
            </Section>

            {/* Said once, plainly, rather than repeated on each row. */}
            {v2 ? (
              <NoteCard icon="eye-off-outline" text={t('trainer.privacyNote')} testID="trainer-note" />
            ) : (
            <View
              style={[
                styles.notice,
                {
                  backgroundColor: isLight ? 'rgba(50, 192, 181, 0.10)' : 'rgba(50, 192, 181, 0.14)',
                  borderColor: isLight ? 'rgba(50, 192, 181, 0.28)' : 'rgba(50, 192, 181, 0.32)',
                },
              ]}
            >
              <Ionicons name="eye-off-outline" size={16} color={colors.deepTurquoise} />
              <Text style={[styles.noticeText, { color: colors.text }]}>
                {t('trainer.privacyNote')}
              </Text>
            </View>
            )}

            {linked ? (
              <Button
                title={t('trainer.disconnect.action')}
                onPress={handleDisconnect}
                variant="ghost"
                size="medium"
                loading={busy}
                disabled={busy}
              />
            ) : (
              <>
                {shareName ? (
                  <Text
                    style={[ps.cardBody, { color: colors.textSecondary, marginBottom: spacing.sm }]}
                    testID="trainer-name-consent"
                  >
                    {t('trainer.connect.nameConsent', { name: trainerLabel, fullName: shareName })}
                  </Text>
                ) : null}
                <Button
                  title={t('trainer.connect.action', { name: trainerLabel })}
                  onPress={handleConnect}
                  variant="primary"
                  size="large"
                  loading={busy}
                  disabled={busy}
                />
                <TouchableOpacity
                  onPress={handleInviteCoach}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={t('trainer.invite.action')}
                  style={[
                    styles.invite,
                    {
                      backgroundColor: isLight ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.04)',
                      borderColor: isLight ? 'rgba(50, 192, 181, 0.22)' : 'rgba(50, 192, 181, 0.26)',
                    },
                  ]}
                  testID="trainer-invite-coach"
                >
                  <Ionicons name="paper-plane-outline" size={18} color={colors.deepTurquoise} />
                  <View style={styles.inviteBody}>
                    <Text style={[styles.inviteTitle, { color: colors.text }]}>{t('trainer.invite.title')}</Text>
                    <Text style={[styles.inviteText, { color: colors.textSecondary }]}>{t('trainer.invite.body')}</Text>
                    <Text style={[styles.inviteAction, { color: colors.deepTurquoise }]}>{t('trainer.invite.action')}</Text>
                  </View>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  invite: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginTop: spacing.lg,
    padding: spacing.base,
    borderRadius: borderRadius.medium,
    borderWidth: StyleSheet.hairlineWidth,
  },
  inviteBody: { flex: 1, gap: 4 },
  inviteTitle: { fontSize: typography.fontSize.body, fontWeight: typography.fontWeight.semiBold },
  inviteText: { fontSize: typography.fontSize.caption, lineHeight: 19 },
  inviteAction: { fontSize: typography.fontSize.caption, fontWeight: typography.fontWeight.semiBold, marginTop: 4 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  headerTitle: {
    flex: 1,
    fontSize: typography.fontSize.h2,
    fontWeight: typography.fontWeight.bold,
  },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing['2xl'],
    gap: spacing.md,
  },
  card: { marginBottom: 0 },
  cardTitle: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semiBold,
  },
  cardBody: {
    fontSize: typography.fontSize.caption,
    lineHeight: typography.lineHeight.caption,
    marginTop: spacing.xs,
  },
  codeInput: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semiBold,
    letterSpacing: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.base,
  },
  rowIcon: { width: 20 },
  rowBody: { flex: 1 },
  rowLabel: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.medium,
  },
  rowHint: {
    fontSize: typography.fontSize.micro,
    lineHeight: typography.lineHeight.micro,
    marginTop: 2,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  noticeText: {
    flex: 1,
    fontSize: typography.fontSize.caption,
    lineHeight: typography.lineHeight.caption,
  },
});

// Profile v2 (9 Oct): page padding, the body line as a row inside the card,
// the code field in the Profile input shape.
const stylesV2 = StyleSheet.create({
  headerWrap: { paddingHorizontal: spacing.base, paddingTop: spacing.sm },
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing['2xl'], gap: 0 },
  cardBody: {
    fontSize: typography.fontSize.caption,
    lineHeight: typography.lineHeight.caption,
    paddingVertical: spacing.md,
  },
  codeInput: {
    marginBottom: spacing.base,
    borderWidth: 1,
    borderRadius: borderRadius.large,
    paddingHorizontal: spacing.md,
    height: 46,
    paddingVertical: 0,
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semiBold,
    letterSpacing: 2,
  },
});
