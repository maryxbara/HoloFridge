/**
 * The free Holo chat's pieces (mockups docs/screens/redesign/free chat,
 * free-01..04), drawn with the chat v2 primitives so Free and Standard read as
 * the same chat as Premium: the topic tiles under the greeting, and one card
 * per deterministic answer. Presentational: every tap is handed to `onAction`.
 */
import React from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { borderRadius, spacing, textStyles } from '@/theme';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { getProductEnglishName } from '@/utils/productDetection';
import { translateProductName } from '@/utils/productNameTranslation';
import { getCoverThumbnailImageUrl, resolveImageUrl } from '@/services/api';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { topicHoloImage } from '@/holo/topics';
import type { Recipe } from '@/store/useRecipeStore';
import { AnswerActions, AnswerLink, AnswerNote, AnswerRow, useChatV2Palette } from '@/components/holo/chatV2/AnswerPrimitives';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { ExpiringAnswerCard, expiryLabel } from '@/components/holo/chatV2/ExpiringAnswerCard';
import { ProductRuleAnswerCard } from '@/components/holo/chatV2/ProductRuleAnswerCard';
import { TourAnchor } from '@/features/tour/TourAnchor';
import type { FreeTopic } from '@/holo/freeChat/intents';
import { upgradeSentence, type FreeAnswer, type UpgradeTarget, type WeekMealRow } from '@/holo/freeChat/answers';

const NS = 'holoFreeChat.v2';

export type FreeAction =
  | { type: 'topic'; topic: FreeTopic; label: string }
  | { type: 'storage_for'; productKey: string; label: string }
  | { type: 'open_inventory' }
  | { type: 'open_shopping' }
  | { type: 'open_recipes' }
  | { type: 'open_recipe'; recipe: Recipe }
  | { type: 'open_week_meal'; meal: WeekMealRow }
  | { type: 'upgrade'; target: UpgradeTarget; feature: string }
  /** Open Product rules with this product's editor on "Always at home". */
  | { type: 'add_product_rule'; productKey: string | null; name: string };

/** Answers that are their sentence alone; the bubble then has no card to draw under it. */
export function freeAnswerHasCard(answer: FreeAnswer): boolean {
  if (answer.kind === 'always_have') return answer.name != null;
  return answer.kind !== 'storage_prompt' && answer.kind !== 'storage_unknown' && answer.kind !== 'week_unavailable';
}

type T = (key: string, opts?: Record<string, unknown>) => string;

/** A product's name in the app language, lower-cased mid-sentence where the language allows it. */
export function productLabel(productKey: string, t: T, language: string | undefined): string {
  const name = t(`products.${productKey}`, { defaultValue: getProductEnglishName(productKey) ?? productKey });
  const lang = (language ?? 'en').slice(0, 2);
  return lang === 'en' || lang === 'ua' || lang === 'uk' ? name.toLocaleLowerCase() : name;
}

/* ------------------------------------------------------------------ tiles */


/**
 * Each tile's Holo (Mariia, 15 Oct: the Holo pictures instead of line icons,
 * matched by what the tile is about, as on the Home widgets): the fridge Holo
 * for the fridge, the calendar one for the week, the chef for cooking, the
 * shopping one for the list; "use first" the piggy-bank Holo (nothing wasted),
 * and the storage row the plain Holo, since it is about any product.
 */
const HOLO_PLAIN = require('@/assets/holo/holo.png');
const HOLO_CHEF = require('@/assets/holo/holo_chef.png');
export const FREE_TILE_HOLO: Record<FreeTopic, number> = {
  fridge: topicHoloImage('fridge'),
  use_first: topicHoloImage('budget'),
  cook: HOLO_CHEF,
  list: topicHoloImage('shopping'),
  week: topicHoloImage('meal_plan'),
  storage: HOLO_PLAIN,
};

interface TilesProps {
  showWeek: boolean;
  showDates: boolean;
  onPick: (topic: FreeTopic, label: string) => void;
  tourAnchorId?: string;
}

/**
 * 27 Nov 2026 (Mariia, mockup "Чат v2"): the topics are one quiet row of chips under Holo's
 * opening messages, each with its small Holo, instead of the two-column tiles. Same topics,
 * same order and test ids; a tap still asks with the full title.
 */
export const FreeTopicTiles: React.FC<TilesProps> = ({ showWeek, onPick, tourAnchorId }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const topics: FreeTopic[] = ['fridge', 'use_first', 'cook', 'list', ...(showWeek ? (['week'] as FreeTopic[]) : []), 'storage'];
  const titleKey: Record<FreeTopic, string> = {
    fridge: 'tiles.fridge.title', use_first: 'tiles.use_first.title', cook: 'tiles.cook.title',
    list: 'tiles.list.title', week: 'tiles.week.title', storage: 'tiles.storage.title',
  };
  return (
    <View testID="free-tiles" style={styles.topicWrap}>
      {topics.map((topic) => {
        const title = t(`${NS}.${titleKey[topic]}`);
        return (
          <TouchableOpacity
            key={topic}
            onPress={() => onPick(topic, title)}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={title}
            style={[styles.topicChip, { backgroundColor: p.rowSurface, borderColor: p.surfaceBorder }]}
            testID={`free-tile-${topic}`}
          >
            <Image source={FREE_TILE_HOLO[topic]} style={styles.topicHolo} resizeMode="contain" accessibilityIgnoresInvertColors testID={`free-tile-${topic}-holo`} />
            <Text style={[styles.topicText, { color: p.text }]} numberOfLines={1}>{t(`${NS}.chips.${topic}`)}</Text>
          </TouchableOpacity>
        );
      })}
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </View>
  );
};

/** Holo's opening message: the greeting and today's fact, as a bubble from Holo (no card). */
export const FreeOpeningBubble: React.FC<{ title: string; subtitle: string; holoImage?: number; testID?: string }> = ({ title, subtitle, holoImage, testID }) => {
  const p = useChatV2Palette();
  return (
    <View style={styles.openRow} testID={testID}>
      <HoloDisc size={32} imageSource={holoImage} />
      <View style={[styles.openBubble, { backgroundColor: p.holoBubble, borderColor: p.holoBubbleBorder }]}>
        <Text style={[styles.openTitle, { color: p.text }]}>{title}</Text>
        <Text style={[styles.openSub, { color: p.muted }]}>{subtitle}</Text>
      </View>
    </View>
  );
};

/* ------------------------------------------------------------------ cards */

interface CardProps {
  answer: FreeAnswer;
  onAction: (action: FreeAction) => void;
}

const CountTiles: React.FC<{ counts: { fridge: number; freezer: number; pantry: number } }> = ({ counts }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const boxes = [
    { key: 'fridge', icon: <MaterialCommunityIcons name="fridge-outline" size={18} color={p.primary} />, count: counts.fridge },
    { key: 'freezer', icon: <Ionicons name="snow-outline" size={18} color={p.primary} />, count: counts.freezer },
    { key: 'pantry', icon: <Ionicons name="cube-outline" size={18} color={p.primary} />, count: counts.pantry },
  ] as const;
  return (
    <View style={styles.counts}>
      {boxes.map((b) => (
        <View key={b.key} style={[styles.countBox, { backgroundColor: p.rowSurface }]} testID={`free-count-${b.key}`}>
          {b.icon}
          <Text style={[styles.countValue, { color: p.text }]}>{b.count}</Text>
          <FitText style={[styles.countLabel, { color: p.muted }]} numberOfLines={1}>
            {t(`${NS}.fridge.${b.key}`)}
          </FitText>
        </View>
      ))}
    </View>
  );
};

const RecipeTiles: React.FC<{ answer: Extract<FreeAnswer, { kind: 'cook' }>; onAction: CardProps['onAction'] }> = ({ answer, onAction }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const [failed, setFailed] = React.useState<Record<string, boolean>>({});
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recipeRow}>
      {answer.matches.map(({ recipe, matched }) => {
        const id = String(recipe.id);
        const uri = recipe.image_url ? resolveImageUrl(recipe.image_url) : '';
        const minutes = recipe.prep_time || recipe.prepTime || 0;
        return (
          <TouchableOpacity
            key={id}
            onPress={() => onAction({ type: 'open_recipe', recipe })}
            activeOpacity={0.85}
            accessibilityRole="button"
            style={[styles.recipeTile, { backgroundColor: p.rowSurface }]}
            testID={`free-recipe-${id}`}
          >
            <Image
              source={uri && !failed[id] ? { uri } : getHoloChefImage(id)}
              style={styles.recipeImage}
              resizeMode="cover"
              onError={() => setFailed((f) => ({ ...f, [id]: true }))}
            />
            <View style={styles.recipeBody}>
              <FitText style={[styles.recipeTitle, { color: p.text }]} numberOfLines={2}>
                {(recipe as Recipe & { title_localized?: string }).title_localized || recipe.title}
              </FitText>
              {minutes > 0 ? <Text style={[styles.recipeMeta, { color: p.muted }]}>{t('holoChatV2.recipe.minutes', { count: minutes })}</Text> : null}
              <Text style={[styles.recipeUses, { color: p.primary }]}>{t('holoChatV2.recipe.uses_yours', { count: matched })}</Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
};

/** A week meal's photo, or the Holo chef art the planner shows for the same recipe. */
const MealThumb: React.FC<{ meal: WeekMealRow }> = ({ meal }) => {
  const p = useChatV2Palette();
  const [failed, setFailed] = React.useState(false);
  const uri = meal.imageUrl && !failed ? getCoverThumbnailImageUrl(meal.imageUrl, MEAL_THUMB) : '';
  return (
    <Image
      source={uri ? { uri } : getHoloChefImage(meal.recipeId ?? meal.title)}
      style={[styles.mealThumb, { backgroundColor: p.rowSurface }]}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
};

/** The honest "only Premium answers that" card, and Free's expiry-date card: one upgrade button per session. */
const UpgradeCard: React.FC<{ answer: Extract<FreeAnswer, { kind: 'open' | 'use_first_locked' }>; onAction: CardProps['onAction'] }> = ({ answer, onAction }) => {
  const { t, i18n } = useTranslation();
  const p = useChatV2Palette();

  const related: FreeAction =
    answer.kind === 'use_first_locked'
      ? { type: 'topic', topic: 'fridge', label: t(`${NS}.chips.fridge`) }
      : answer.productKey
        ? { type: 'storage_for', productKey: answer.productKey, label: t(`${NS}.storage.for`, { name: productLabel(answer.productKey, t, i18n?.language) }) }
        : { type: 'topic', topic: 'cook', label: t(`${NS}.chips.cook`) };
  const feature = answer.kind === 'use_first_locked' ? 'inventory.expiry_dates' : 'chat.premium_holo';
  const upgradeLabel = answer.target === 'plans' ? t(`${NS}.upgrade.see_plans`) : t(`${NS}.upgrade.see_premium`);

  return (
    <View testID={`free-upgrade-${answer.kind}`}>
      <View style={styles.upgradeHead}>
        <HoloDisc size={32} testID="free-upgrade-holo" />
        <Text style={[styles.upgradeText, { color: p.text }]}>{upgradeSentence(answer, t)}</Text>
      </View>
      <View style={styles.upgradeActions}>
        <TouchableOpacity
          onPress={() => onAction(related)}
          activeOpacity={0.85}
          accessibilityRole="button"
          style={[styles.upgradeButton, { backgroundColor: p.rowSurfaceStrong }]}
          testID="free-upgrade-related"
        >
          <Text style={[styles.upgradeButtonText, { color: p.text }]} numberOfLines={1}>
            {related.type === 'topic' || related.type === 'storage_for' ? related.label : ''}
          </Text>
        </TouchableOpacity>
        {answer.showUpgrade ? (
          <TouchableOpacity
            onPress={() => onAction({ type: 'upgrade', target: answer.target, feature })}
            activeOpacity={0.85}
            accessibilityRole="button"
            style={[styles.upgradeButton, { backgroundColor: p.rowSurfaceStrong }]}
            testID="free-upgrade-cta"
          >
            <Text style={[styles.upgradeButtonText, { color: p.primary }]} numberOfLines={1}>
              {upgradeLabel}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

export const FreeAnswerCard: React.FC<CardProps> = ({ answer, onAction }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();

  switch (answer.kind) {
    case 'fridge': {
      if (answer.total === 0) {
        return (
          <View testID="free-answer-fridge">
            <AnswerActions primary={{ label: t(`${NS}.fridge.open`), onPress: () => onAction({ type: 'open_inventory' }), testID: 'free-fridge-open' }} />
          </View>
        );
      }
      return (
        <View testID="free-answer-fridge">
          <CountTiles counts={answer.counts} />
          {answer.attention.map((row, index) => (
            <AnswerRow
              key={row.id}
              emoji={resolveProductEmoji(row.name, undefined, row.emoji)}
              title={translateProductName(row.name)}
              detail={expiryLabel(row.daysUntil, t)}
              detailColor={row.daysUntil < 0 ? p.critical : p.warn}
              divider={index < answer.attention.length - 1}
              testID={`free-fridge-row-${index}`}
            />
          ))}
          <AnswerActions
            primary={{ label: t(`${NS}.fridge.open`), onPress: () => onAction({ type: 'open_inventory' }), testID: 'free-fridge-open' }}
            secondary={
              answer.attentionCount > 0
                ? { label: t(`${NS}.fridge.check`, { count: answer.attentionCount }), onPress: () => onAction({ type: 'topic', topic: 'use_first', label: t(`${NS}.chips.use_first`) }), testID: 'free-fridge-check' }
                : null
            }
          />
          <AnswerNote text={t(`${NS}.fridge.note`, { count: answer.total })} />
        </View>
      );
    }
    case 'use_first':
      return (
        <ExpiringAnswerCard
          items={answer.rows.map((r) => ({ id: r.id, name: r.name, emoji: r.emoji, quantity: r.quantity, unit: r.unit, days_until_expiry: r.daysUntil }))}
          testID="free-answer-use-first"
        />
      );
    case 'use_first_no_dates':
      return (
        <View testID="free-answer-no-dates">
          <AnswerLink label={t(`${NS}.use_first.add_dates`)} onPress={() => onAction({ type: 'open_inventory' })} testID="free-add-dates" />
          <AnswerNote text={t(`${NS}.fridge.note`, { count: answer.total })} />
        </View>
      );
    case 'use_first_locked':
    case 'open':
      return <UpgradeCard answer={answer} onAction={onAction} />;
    case 'cook':
      return (
        <View testID="free-answer-cook">
          <RecipeTiles answer={answer} onAction={onAction} />
          <AnswerActions
            primary={{ label: t(`${NS}.cook.open`), onPress: () => onAction({ type: 'open_recipe', recipe: answer.matches[0].recipe }), testID: 'free-cook-open' }}
            secondary={{ label: t(`${NS}.cook.more`), onPress: () => onAction({ type: 'open_recipes' }), testID: 'free-cook-more' }}
          />
          <AnswerNote text={t(answer.samples ? `${NS}.cook.note_samples` : `${NS}.cook.note`)} />
        </View>
      );
    case 'cook_none':
      return (
        <View testID="free-answer-cook-none">
          <AnswerActions
            primary={
              answer.hasProducts
                ? { label: t(`${NS}.cook.more`), onPress: () => onAction({ type: 'open_recipes' }), testID: 'free-cook-more' }
                : { label: t(`${NS}.fridge.open`), onPress: () => onAction({ type: 'open_inventory' }), testID: 'free-fridge-open' }
            }
          />
        </View>
      );
    case 'list':
      return (
        <View testID="free-answer-list">
          {answer.rows.map((row, index) => (
            <AnswerRow
              key={`${row.name}-${index}`}
              emoji={resolveProductEmoji(row.name)}
              title={translateProductName(row.name)}
              divider={index < answer.rows.length - 1}
              testID={`free-list-row-${index}`}
            />
          ))}
          <AnswerActions primary={{ label: t(`${NS}.list.open`), onPress: () => onAction({ type: 'open_shopping' }), testID: 'free-list-open' }} />
          <AnswerNote text={t(`${NS}.list.note`)} />
        </View>
      );
    case 'storage': {
      const englishName = getProductEnglishName(answer.tip.productKey) ?? answer.tip.productKey;
      return (
        <View testID="free-answer-storage">
          <AnswerRow
            emoji={resolveProductEmoji(englishName)}
            title={t(`${NS}.storage.row`, {
              place: t(`${NS}.storage.place.${answer.tip.place}`),
              condition: t(`${NS}.storage.condition.${answer.tip.condition}`),
            })}
            divider={false}
            testID="free-storage-row"
          />
          <AnswerNote text={t(`${NS}.storage.note`)} />
        </View>
      );
    }
    case 'always_have':
      if (!answer.name) return null;
      return (
        <ProductRuleAnswerCard
          productKey={answer.productKey}
          name={answer.name}
          onAddRule={() => onAction({ type: 'add_product_rule', productKey: answer.productKey, name: answer.name as string })}
          testID="free-answer-always-have"
        />
      );
    case 'week':
      return (
        <View testID="free-answer-week">
          {answer.meals.map((meal, index) => {
            const slot = meal.slot ? t(`holoCards.mealPlan.${meal.slot}`, { defaultValue: '' }) : '';
            const day = t(`recipesScreen.mealPlan.days.${meal.day}`);
            return (
              <AnswerRow
                key={`${meal.day}-${meal.slot}-${index}`}
                thumbnail={<MealThumb meal={meal} />}
                eyebrow={slot ? `${day} · ${slot}` : day}
                title={meal.title}
                divider={index < answer.meals.length - 1}
                onPress={meal.recipeId ? () => onAction({ type: 'open_week_meal', meal }) : undefined}
                testID={`free-week-row-${meal.day}-${index}`}
              />
            );
          })}
          <AnswerNote text={t(`${NS}.week.note`)} />
        </View>
      );
    default:
      return null;
  }
};

/** The quiet welcome chat card above the composer: the messages left, then the way on to Premium. */
/** The AI allowance as one quiet line under the topics (27 Nov 2026, mockup "Чат v2"), not a card. */
export const WelcomeChatCard: React.FC<{ label: string; onPress: () => void; testID: string }> = ({ label, onPress, testID }) => {
  const p = useChatV2Palette();
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button" style={styles.quiet} testID={testID}>
      <HoloDisc size={20} testID={`${testID}-holo`} />
      <Text style={[styles.quietText, { color: p.muted }]} numberOfLines={2}>{label}</Text>
      <Ionicons name="arrow-forward" size={14} color={p.primary} />
    </TouchableOpacity>
  );
};

const MEAL_THUMB = 44;

const styles = StyleSheet.create({
  topicWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginLeft: 40, marginTop: spacing.xs, marginBottom: spacing.md },
  topicChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingLeft: 9, paddingRight: 13, paddingVertical: 7 },
  topicHolo: { width: 18, height: 18 },
  topicText: { fontSize: 13, fontWeight: '500' },
  openRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginBottom: spacing.md },
  openBubble: { flexShrink: 1, maxWidth: '88%', borderWidth: 1, borderRadius: 22, borderBottomLeftRadius: 7, paddingHorizontal: spacing.base, paddingVertical: spacing.md },
  openTitle: { fontSize: 15, fontWeight: '600', lineHeight: 21 },
  openSub: { fontSize: 13.5, lineHeight: 19, marginTop: 3 },
  quiet: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 40, marginBottom: spacing.md, paddingVertical: 4 },
  quietText: { fontSize: 12.5, flexShrink: 1, letterSpacing: 0.1 },
  mealThumb: { width: MEAL_THUMB, height: MEAL_THUMB, borderRadius: borderRadius.medium - 4 },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase', marginBottom: spacing.sm, marginLeft: spacing.xs },
  gridRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md },
  tile: { borderRadius: borderRadius.large - 4, borderWidth: 1, padding: spacing.base },
  tileGrid: { flex: 1, minHeight: 104, justifyContent: 'space-between' },
  tileGridText: { marginTop: spacing.md },
  // TopicGrid `disc` / `holo` / `holoDefault`, unchanged.
  tileDisc: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  tileHolo: { width: 28, height: 28 },
  // holo.png is landscape with wide margins; a square box would draw it a quarter smaller.
  tileHoloPlain: { width: 35 },
  tileWide: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md, paddingVertical: spacing.md },
  tileWideText: { flex: 1, minWidth: 0 },
  tileTitle: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  tileSubtitle: { ...textStyles.caption, marginTop: 2 },
  counts: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs },
  countBox: { flex: 1, alignItems: 'center', borderRadius: borderRadius.medium - 4, paddingVertical: spacing.md, gap: 2 },
  countValue: { fontSize: 20, fontWeight: '700', marginTop: 2 },
  countLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase' },
  recipeRow: { gap: spacing.sm },
  recipeTile: { width: 150, borderRadius: borderRadius.medium, overflow: 'hidden' },
  recipeImage: { width: '100%', height: 96 },
  recipeBody: { padding: spacing.md },
  recipeTitle: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  recipeMeta: { fontSize: 12, marginTop: 3 },
  recipeUses: { fontSize: 12, fontWeight: '600', marginTop: 3 },
  upgradeHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  upgradeText: { flex: 1, fontSize: 16, lineHeight: 23 },
  upgradeActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.base },
  upgradeButton: { minHeight: 44, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  upgradeButtonText: { fontSize: 15, fontWeight: '600' },
  // TopicOpening `card` + `questions`, unchanged.
  welcomeCard: { borderRadius: borderRadius.large, borderWidth: 1, paddingHorizontal: spacing.base, marginBottom: spacing.sm },
});
