/**
 * The glass container every Home widget renders in, with the six states from
 * A4: loading (skeleton), empty (`EmptyPrompt`: a card, one action), locked (blurred
 * preview, tier name, "See plans"), data, stale (data plus "updated … ago"),
 * error (previous data preserved with the same freshness label).
 *
 * Unknown is never rendered as zero: a widget without data shows the skeleton
 * or the empty sentence, never "0".
 */

import React, { useState } from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType, type LayoutRectangle } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { Tier, WidgetKey, WidgetSize } from './registry';
import { HoloTrigger } from '@/components/holo/HoloTrigger';
import { SuggestionBubbles, type HoloBubbleItem } from '@/components/holo/SuggestionBubbles';
import type { Card as GuideCardModel } from '@/guide/rules';
import { topicHoloImage, type ChatTopic } from '@/holo/topics';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { BASE_RECIPE_PHOTO } from './baseRecipePhotos';
import { LineIcon } from '@/components/lux/LineIcon';
import { LUX } from '@/components/lux/tokens';

export type WidgetStatus = 'loading' | 'empty' | 'locked' | 'data' | 'stale' | 'error';

export const WIDGET_ICONS: Record<WidgetKey, React.ComponentProps<typeof Ionicons>['name']> = {
  fridge: 'snow-outline',
  kcal: 'flame-outline',
  activity: 'walk-outline',
  shopping: 'cart-outline',
  recipes: 'restaurant-outline',
  meal_plan: 'calendar-outline',
  analytics: 'stats-chart-outline',
  water: 'water-outline',
  weight: 'scale-outline',
  sleep: 'moon-outline',
  coach_workout: 'barbell-outline',
  coach_meals: 'restaurant-outline',
  coach_session: 'calendar-outline',
  coach_progress: 'trending-down-outline',
  my_coach: 'person-outline',
  academy: 'school-outline',
  today: 'sunny-outline',
  coach: 'barbell-outline',
  use_soon: 'time-outline',
};

/**
 * The Holo on each widget's button and bubbles (Mariia, 12 Oct): the same one
 * as that area's topic chat; Recipes has the chef, as on the Recipes pages.
 * Widgets without one keep the default Holo.
 */
const WIDGET_TOPIC: Partial<Record<WidgetKey, ChatTopic>> = {
  fridge: 'fridge',
  kcal: 'dieting',
  meal_plan: 'meal_plan',
  shopping: 'shopping',
  analytics: 'budget',
  activity: 'activity',
};
const HOLO_CHEF = require('@/assets/holo/holo_chef.png');

export function widgetHoloImage(widgetKey: WidgetKey): number | undefined {
  if (widgetKey === 'recipes') return HOLO_CHEF;
  const topic = WIDGET_TOPIC[widgetKey];
  return topic ? topicHoloImage(topic) : undefined;
}

/**
 * What the empty card shows in place of the line icon (Mariia, 15 Oct, the
 * just-signed-in Home): Recipes a recipe picture — the For-you photo once it
 * has loaded, one of our bundled library photos before that; Fridge a few
 * product emoji; every other widget its own Holo (the one on its button and bubbles).
 */
export const FRIDGE_EMPTY_EMOJIS = ['🥛', '🍎', '🥦', '🧀'] as const;

export function emptyVisual(widgetKey: WidgetKey, image?: ImageSourcePropType): { image?: ImageSourcePropType; emojis?: readonly string[]; holoImage?: number } {
  if (widgetKey === 'recipes') return { image: image ?? BASE_RECIPE_PHOTO };
  if (widgetKey === 'fridge') return { emojis: FRIDGE_EMPTY_EMOJIS };
  return { holoImage: widgetHoloImage(widgetKey) };
}

export interface WidgetFrameProps {
  /** The registry widget; Home's fixed Today with Holo card has none and passes `title`. */
  widgetKey?: WidgetKey;
  /** Shown instead of the registry name. */
  title?: string;
  size: WidgetSize;
  status: WidgetStatus;
  /** For stale / error: when the data shown was last fresh. */
  updatedAt?: number | null;
  /** Nothing to show yet: a bold `title`, one line (`text`) and the first step; `image`: a food photo instead of the icon tile. */
  empty?: { title?: string; text: string; actionLabel?: string; onAction?: () => void; image?: ImageSourcePropType };
  /** `line`: shown instead of the tier sentence and "See plans", and the whole card opens the plans. */
  locked?: { requiredPlan: Tier; onSeePlans: () => void; line?: string };
  onPress?: () => void;
  /**
   * S15: this widget's Holo suggestions (≤ 3, from the guide store). When set,
   * the title row ends with the small Holo button that opens the bubbles; a
   * red dot marks cards not opened yet. `autoOpen` opens the bubbles without a
   * tap; `onOpen` hears every opening, tapped or not. `items`: bubbles the
   * widget writes itself, shown before the cards (Analytics). `tourAnchorId`:
   * a TourAnchor on the Holo button (Home passes it for one widget only).
   */
  holo?: { cards: readonly GuideCardModel[]; hasNew: boolean; autoOpen?: boolean; onOpen?: () => void; items?: readonly HoloBubbleItem[]; tourAnchorId?: string };
  /** Appended to the title label: "ANALYTICS · THIS WEEK". */
  titleSuffix?: string;
  /** Ends the title row where the Holo button would sit ("1 of 3" on Today with Holo). */
  headerRight?: React.ReactNode;
  /** Shown while loading instead of the spinner: a skeleton the size of the loaded content. */
  loadingBody?: React.ReactNode;
  testID?: string;
  children?: React.ReactNode;
}

/** "updated 5 min ago" — coarse on purpose; widgets are glanced at, not read. */
export function formatAgo(t: (k: string, o?: Record<string, unknown>) => string, updatedAt: number, now: number = Date.now()): string {
  const minutes = Math.max(1, Math.round((now - updatedAt) / 60_000));
  if (minutes < 60) return t('widgets.stale', { time: t('widgets.minutes', { count: minutes }) });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t('widgets.stale', { time: t('widgets.hours', { count: hours }) });
  return t('widgets.stale', { time: t('widgets.days', { count: Math.round(hours / 24) }) });
}

/**
 * Every widget's "nothing yet" (references `analytics/widget idea/00-overview-*`,
 * Mariia 12 Oct): a soft card with the widget's icon tile (the Holo bubble tile
 * tint), a bold title and one line; tapping the card takes the first step
 * (Mariia, 12 Oct: no button, the card opens what it used to). With `image` (food
 * widgets, once the example photos load) the photo with the "+" badge takes the
 * tile's place. `compact` (half-width widgets): the tile above the title, the
 * line left out.
 */
export const EmptyPrompt: React.FC<{
  icon: React.ComponentProps<typeof Ionicons>['name'];
  image?: ImageSourcePropType;
  /** Product emoji drawn in the tile instead of the icon (Fridge). */
  emojis?: readonly string[];
  /** The widget's Holo drawn in the tile instead of the icon (Kcal, Activity, Shopping…). */
  holoImage?: number;
  title?: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  testID?: string;
}> = ({ icon, image, emojis, holoImage, title, text, actionLabel, onAction, compact = false, testID }) => {
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const heading = title ?? text;
  const line = title && !compact ? text : null;
  const place = compact ? styles.emptyTileAbove : styles.emptyTileBeside;
  const tileColors = { backgroundColor: isLight ? 'rgba(50, 192, 181, 0.08)' : 'rgba(50, 192, 181, 0.10)', borderColor: isLight ? 'rgba(50, 192, 181, 0.22)' : 'rgba(64, 224, 208, 0.22)' };
  const card = (
    <>
      {image ? (
        <View style={[styles.emptyPhotoWrap, place]} testID={testID ? `${testID}-photo` : undefined}>
          <Image source={image} style={[styles.emptyPhoto, { backgroundColor: colors.surface }]} resizeMode="cover" accessibilityIgnoresInvertColors />
          <View style={[styles.plusBadge, { backgroundColor: colors.deepTurquoise, borderColor: colors.card }]}>
            <Ionicons name="add" size={14} color="#FFFFFF" />
          </View>
        </View>
      ) : emojis && emojis.length > 0 ? (
        <View style={[styles.emptyTile, styles.emptyEmojiGrid, place, tileColors]} testID={testID ? `${testID}-emojis` : undefined}>
          {emojis.slice(0, 4).map((emoji) => (
            <HoloEmoji key={emoji} emoji={emoji} size={15} />
          ))}
        </View>
      ) : holoImage ? (
        <View style={[styles.emptyTile, place, tileColors]} testID={testID ? `${testID}-holo` : undefined}>
          <Image source={holoImage} style={styles.emptyHolo} resizeMode="contain" accessibilityIgnoresInvertColors />
        </View>
      ) : (
        <View style={[styles.emptyTile, place, tileColors]}>
          <Ionicons name={icon} size={20} color={colors.mintTeal} />
        </View>
      )}
      <View style={compact ? null : styles.emptyBodyText}>
        <FitText style={[title ? styles.emptyTitle : styles.emptyOnly, { color: colors.text }]} numberOfLines={2}>
          {heading}
        </FitText>
        {line ? (
          <FitText style={[styles.emptyLine, { color: colors.textSecondary }]} numberOfLines={2}>
            {line}
          </FitText>
        ) : null}
      </View>
    </>
  );
  const cardStyle = [styles.emptyCard, !compact && styles.emptyCardRow, { backgroundColor: isLight ? 'rgba(0, 0, 0, 0.03)' : 'rgba(255, 255, 255, 0.04)', borderColor: colors.cardBorder }];
  return (
    // The card keeps its own size, centred in the widget's free height: even space above and below, no larger grey.
    <View style={styles.emptyFill} testID={testID ? `${testID}-area` : undefined}>
      {onAction ? (
        <TouchableOpacity onPress={onAction} activeOpacity={0.8} accessibilityRole="button" accessibilityHint={actionLabel} style={cardStyle} testID={testID}>
          {card}
        </TouchableOpacity>
      ) : (
        <View style={cardStyle} testID={testID}>
          {card}
        </View>
      )}
    </View>
  );
};

export const WidgetFrame: React.FC<WidgetFrameProps> = ({
  widgetKey,
  title: titleOverride,
  size,
  status,
  updatedAt,
  empty,
  locked,
  onPress,
  holo,
  titleSuffix,
  headerRight,
  loadingBody,
  testID,
  children,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const title = titleOverride ?? (widgetKey ? t(`widgets.names.${widgetKey}`) : '');
  const minHeight = size === 'large' ? 168 : 132;
  const [bubbles, setBubbles] = useState<LayoutRectangle | null>(null);

  const showFreshness = (status === 'stale' || status === 'error') && !!updatedAt;
  const holoImage = widgetKey ? widgetHoloImage(widgetKey) : undefined;
  const header = (
    <View style={styles.header}>
      <View style={styles.headerText}>
        {/* Reference `home-widgets.jpg`: a small letter-spaced label, no icon (the icon stays in Edit Home). */}
        <FitText style={[styles.title, !isLight && styles.titleLux, { color: isLight ? colors.textTertiary : LUX.muted }]} numberOfLines={1}>
          {titleSuffix ? `${title} · ${titleSuffix}` : title}
        </FitText>
        {showFreshness ? (
          <FitText style={[styles.freshness, { color: colors.textTertiary }]} numberOfLines={1}>
            {formatAgo(t, updatedAt as number)}
          </FitText>
        ) : null}
      </View>
      {/* Polish pass (17 Nov 2026): no Holo on every card. He shows here only with something new to say; otherwise the card's own "Open ›". */}
      {holo && status !== 'locked' && status !== 'loading' && (holo.hasNew || holo.autoOpen || (holo.items?.length ?? 0) > 0) ? (
        <HoloTrigger
          size={32}
          hasNew={holo.hasNew}
          autoOpen={!!holo.autoOpen && holo.cards.length > 0}
          onPress={(anchor) => {
            setBubbles(anchor);
            holo.onOpen?.();
          }}
          accessibilityLabel={t('guide.widget_trigger_a11y', { widget: title })}
          style={[styles.holo, showFreshness && styles.holoAfterFreshness]}
          imageSource={holoImage}
          testID={testID ? `${testID}-holo` : undefined}
          tourAnchorId={holo.tourAnchorId}
        />
      ) : (
        (headerRight ??
        (onPress && status !== 'locked' && status !== 'loading' ? (
          <View style={styles.open} pointerEvents="none">
            <Text style={[styles.openText, { color: colors.textTertiary }]}>{t('widgets.open')}</Text>
            <LineIcon name="chev" size={11} color={colors.textTertiary} strokeWidth={2} />
          </View>
        ) : null))
      )}
    </View>
  );

  const suggestions = holo ? (
    <SuggestionBubbles
      visible={bubbles != null}
      anchor={bubbles}
      cards={holo.cards}
      items={holo.items}
      holoImage={holoImage}
      onClose={() => setBubbles(null)}
      testID={testID ? `${testID}-bubbles` : undefined}
    />
  ) : null;

  let body: React.ReactNode;
  if (status === 'loading' && loadingBody) {
    body = (
      <View style={styles.dataBody} accessibilityLabel={t('widgets.loading')}>
        {loadingBody}
      </View>
    );
  } else if (status === 'loading') {
    body = (
      <View style={styles.center} accessibilityLabel={t('widgets.loading')}>
        <ActivityIndicator color={colors.deepTurquoise} />
      </View>
    );
  } else if (status === 'empty') {
    const visual: ReturnType<typeof emptyVisual> = widgetKey ? emptyVisual(widgetKey, empty?.image) : { image: empty?.image };
    body = (
      <EmptyPrompt
        icon={widgetKey ? WIDGET_ICONS[widgetKey] : 'ellipse-outline'}
        image={visual.image}
        emojis={visual.emojis}
        holoImage={visual.holoImage}
        title={empty?.title}
        text={empty?.text ?? ''}
        actionLabel={empty?.actionLabel}
        onAction={empty?.onAction}
        compact={size === 'small'}
        testID={testID ? `${testID}-empty` : undefined}
      />
    );
  } else if (status === 'locked') {
    const tierName = t(`widgets.tier.${locked?.requiredPlan ?? 'premium'}`);
    const overlay = (
      <View style={styles.lockOverlayInner}>
        <Ionicons name="lock-closed-outline" size={18} color={colors.textSecondary} />
        <Text style={[styles.lockText, { color: colors.text }]}>{locked?.line ?? t('widgets.locked', { tier: tierName })}</Text>
        {locked?.line ? null : (
          <TouchableOpacity onPress={locked?.onSeePlans} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={[styles.action, { color: colors.deepTurquoise }]}>{t('widgets.see_plans')}</Text>
          </TouchableOpacity>
        )}
      </View>
    );
    body = (
      <View style={styles.lockedBody}>
        <View style={styles.lockedPreview} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {children}
        </View>
        {Platform.OS === 'ios' ? (
          <BlurView intensity={30} tint={isLight ? 'light' : 'dark'} style={styles.lockOverlay}>
            {overlay}
          </BlurView>
        ) : (
          <View style={[styles.lockOverlay, { backgroundColor: isLight ? 'rgba(255,255,255,0.85)' : 'rgba(18,18,18,0.85)' }]}>{overlay}</View>
        )}
      </View>
    );
  } else {
    body = <View style={styles.dataBody}>{children}</View>;
  }

  const content = (
    <Card style={[styles.card, !isLight && styles.cardLux, { minHeight }]} padding={spacing.base}>
      {header}
      {body}
    </Card>
  );

  if (onPress && status !== 'locked' && status !== 'loading') {
    return (
      <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={title} testID={testID} style={styles.touch}>
        {content}
        {suggestions}
      </TouchableOpacity>
    );
  }
  if (status === 'locked' && locked?.line) {
    return (
      <TouchableOpacity onPress={locked.onSeePlans} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`${title}, ${locked.line}`} testID={testID} style={styles.touch}>
        {content}
      </TouchableOpacity>
    );
  }
  return (
    <View testID={testID} style={styles.touch} accessibilityLabel={title}>
      {content}
      {suggestions}
    </View>
  );
};

const styles = StyleSheet.create({
  touch: { flex: 1 },
  card: { flex: 1, borderRadius: borderRadius.large },
  // The polish mockups: a quiet glass card, one hairline, 24 radius.
  cardLux: { borderRadius: 24, backgroundColor: LUX.card, borderColor: LUX.cardBorder, borderWidth: 1 },
  titleLux: { fontSize: 11, letterSpacing: 2.5 },
  open: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3 },
  openText: { fontSize: 12 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm },
  // "Updated … ago" sits under the title, starting at its left edge, so it
  // never pushes the Holo button past the card's right edge. Two micro lines
  // (30pt) stay within the 32pt Holo button, so the header keeps its height.
  headerText: { flex: 1, minWidth: 0 },
  title: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', flexShrink: 1 },
  freshness: { ...textStyles.micro },
  holo: { marginLeft: 'auto' },
  holoAfterFreshness: { marginLeft: spacing.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyFill: { flexGrow: 1, justifyContent: 'center' },
  emptyCard: { borderWidth: 1, borderRadius: borderRadius.medium, padding: spacing.md },
  emptyCardRow: { flexDirection: 'row', alignItems: 'center' },
  emptyTile: { width: 40, height: 40, borderRadius: borderRadius.small + 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  // Four product emoji in a 2×2 grid inside the same 40pt tile (Fridge).
  emptyEmojiGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 3, paddingVertical: 3, columnGap: 2, rowGap: 2, alignContent: 'center' },
  // The widget's Holo inside the same tile (Kcal, Activity, Shopping…).
  emptyHolo: { width: 34, height: 34 },
  // The photo and "+" badge of the earlier empty state (Mariia, 8 Oct).
  emptyPhotoWrap: { width: 44, height: 44 },
  emptyPhoto: { width: 44, height: 44, borderRadius: borderRadius.medium },
  plusBadge: { position: 'absolute', right: -5, bottom: -5, width: 20, height: 20, borderRadius: borderRadius.round, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  emptyTileBeside: { marginRight: spacing.md },
  emptyTileAbove: { marginBottom: spacing.sm },
  emptyBodyText: { flex: 1, minWidth: 0 },
  emptyTitle: { ...textStyles.caption, fontWeight: '700' },
  emptyOnly: { ...textStyles.caption },
  emptyLine: { ...textStyles.micro, marginTop: 2 },
  action: { ...textStyles.action, marginTop: spacing.sm },
  dataBody: { flex: 1 },
  lockedBody: { flex: 1 },
  lockedPreview: { flex: 1, opacity: 0.35 },
  lockOverlay: { ...StyleSheet.absoluteFill, borderRadius: borderRadius.medium, overflow: 'hidden' },
  lockOverlayInner: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.sm },
  lockText: { ...textStyles.caption, fontWeight: '600', marginTop: spacing.xs, textAlign: 'center' },
});
