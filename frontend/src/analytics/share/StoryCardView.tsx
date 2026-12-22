/**
 * One share story drawn at its design size, 360 × 640 pt (9:16), and captured
 * at 1080 × 1920. The frame is the same on every story (mockups
 * `docs/shares`): the wordmark top left, the period top right, the brand line
 * at the foot, the app's gradient and the two glow orbs behind — light or
 * dark by the `scheme` prop, not the app theme, so the person can pick either
 * for the picture.
 *
 * Nothing here is interactive and nothing animates: the view is drawn once and
 * read back as pixels.
 */

import React, { forwardRef } from 'react';
import { Image, StyleSheet, Text, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { getHoloChefImage } from '@/utils/holoChefImages';
import type { Line } from '../report';
import type {
  BadgeCard,
  BeforeAfterCard,
  ChallengeCard,
  DinnersCard,
  FridgeCard,
  FromFridgeCard,
  HaulCard,
  HoloSaysCard,
  KitchenTypeCard,
  PlateCard,
  StatementCard,
  StoryCard,
  StoryScheme,
} from './storyCards';

export const STORY_WIDTH = 360;
export const STORY_HEIGHT = 640;

const WORDMARK = require('../../../assets/splash-icon.png');
const HOLO = require('@/assets/holo/holo.png');

type T = (key: string, opts?: Record<string, unknown>) => string;
/** Recipe id → picture, from `useRecipePhotos`. */
export type StoryPhotos = Record<string, ImageSourcePropType | undefined>;
/**
 * Recipe id → title in the app language, from `useRecipePhotos`. A cook keeps
 * the name it was logged with (Lithuanian in September, Ukrainian today), so
 * library recipes are named afresh for the picture; a recipe without a library
 * row keeps its own name (13 Oct).
 */
export type StoryTitles = Record<string, string | undefined>;
const NO_PHOTOS: readonly ImageSourcePropType[] = [];

interface Palette {
  /** Holo as he is at the person's rank (12 Oct); the plain Holo when no rank is known. */
  holo: ImageSourcePropType;
  gradient: [string, string, string];
  orbTop: string;
  orbBottom: string;
  text: string;
  muted: string;
  accent: string;
  card: string;
  cardBorder: string;
  tile: string;
  tileBorder: string;
  tileOn: string;
  tileOnBorder: string;
  disc: string;
  discGlow: string;
  divider: string;
}

// The gradient and orb colours are ScreenBackground's, so the picture reads
// as the app; text colours are the theme's text / textTertiary / deepTurquoise.
const PALETTES: Record<StoryScheme, Omit<Palette, 'holo'>> = {
  light: {
    gradient: ['#F8FCFF', '#ECF5F7', '#F5F7FA'],
    orbTop: 'rgba(166, 245, 232, 0.55)',
    orbBottom: 'rgba(126, 183, 191, 0.35)',
    text: '#262626',
    muted: '#6B7280',
    accent: '#32C0B5',
    card: 'rgba(255, 255, 255, 0.92)',
    cardBorder: 'rgba(0, 0, 0, 0.06)',
    tile: 'rgba(255, 255, 255, 0.7)',
    tileBorder: 'rgba(0, 0, 0, 0.08)',
    tileOn: 'rgba(50, 192, 181, 0.10)',
    tileOnBorder: 'rgba(50, 192, 181, 0.55)',
    disc: 'rgba(50, 192, 181, 0.35)',
    discGlow: 'rgba(50, 192, 181, 0.12)',
    divider: 'rgba(0, 0, 0, 0.08)',
  },
  dark: {
    gradient: ['#0A0A0A', '#0F0F0F', '#121212'],
    orbTop: 'rgba(255, 215, 0, 0.15)',
    orbBottom: 'rgba(50, 192, 181, 0.12)',
    text: '#FFFFFF',
    muted: 'rgba(255, 255, 255, 0.55)',
    accent: '#32C0B5',
    card: 'rgba(255, 255, 255, 0.06)',
    cardBorder: 'rgba(255, 255, 255, 0.10)',
    tile: 'rgba(255, 255, 255, 0.04)',
    tileBorder: 'rgba(255, 255, 255, 0.12)',
    tileOn: 'rgba(50, 192, 181, 0.10)',
    tileOnBorder: 'rgba(50, 192, 181, 0.55)',
    disc: 'rgba(50, 192, 181, 0.30)',
    discGlow: 'rgba(50, 192, 181, 0.10)',
    divider: 'rgba(255, 255, 255, 0.10)',
  },
};

const line = (t: T, l: Line) => t(l.key, l.params);

/* ----------------------------------------------------------------- disc */

/** Holo on his turquoise disc, drawn from the card's palette (HoloDisc follows the app theme). */
const Disc: React.FC<{ size: number; p: Palette; glow?: boolean }> = ({ size, p, glow }) => (
  <View style={[styles.center, glow && { width: size * 1.3, height: size * 1.3, borderRadius: size * 0.65, backgroundColor: p.discGlow }]}>
    <View style={[styles.center, { width: size, height: size, borderRadius: size / 2, backgroundColor: p.disc, overflow: 'hidden' }]}>
      {/* The rank renders share one canvas with the body centred, so Holo sits in the middle of the disc. */}
      <Image source={p.holo} style={{ width: Math.round(size * 0.8), height: Math.round(size * 0.86) }} resizeMode="contain" />
    </View>
  </View>
);

/** The quiet Holo line that closes a story: small disc, one sentence. */
const HoloLine: React.FC<{ text: string; p: Palette; style?: StyleProp<ViewStyle> }> = ({ text, p, style }) => (
  <View style={[styles.holoLine, style]}>
    <Disc size={28} p={p} />
    <Text style={[styles.holoLineText, { color: p.text }]}>{text}</Text>
  </View>
);

/* -------------------------------------------------------------- bodies */

const Statement: React.FC<{ card: StatementCard; p: Palette; t: T; titles: StoryTitles }> = ({ card, p, t, titles }) => (
  <View>
    <Text style={[styles.eyebrow, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
    <Text style={[styles.statement, { color: p.text }]} testID="story-statement-top">
      {line(t, card.top)}
    </Text>
    <Text style={[styles.statement, { color: p.accent }]} testID="story-statement-big">
      {line(t, card.big)}
    </Text>
    <Text style={[styles.statement, { color: p.text }]} testID="story-statement-bottom">
      {line(t, card.bottom)}
    </Text>
    {card.sub ? (
      <Text style={[styles.sub, { color: p.muted }]} testID="story-statement-sub">
        {line(t, card.sub)}
      </Text>
    ) : null}
    <Chips
      names={card.names.map((name, i) => (card.recipeIds?.[i] ? titles[card.recipeIds[i]] ?? name : name))}
      more={card.more}
      p={p}
      t={t}
      style={styles.statementChips}
      testID="story-statement-names"
    />
    <HoloLine text={line(t, card.holoLine)} p={p} style={styles.statementHolo} />
  </View>
);

/** The names behind a number — "Feta · Spinach · Tomatoes · +6" as small pills. */
const Chips: React.FC<{ names: string[]; more: number; p: Palette; t: T; style?: StyleProp<ViewStyle>; testID?: string }> = ({ names, more, p, t, style, testID }) => {
  if (!names.length) return null;
  return (
    <View style={[styles.chips, style]} testID={testID}>
      {names.map((name) => (
        <View key={name} style={[styles.chip, { backgroundColor: p.tile, borderColor: p.tileBorder }]}>
          <Text style={[styles.chipText, { color: p.text }]} numberOfLines={1}>
            {name}
          </Text>
        </View>
      ))}
      {more > 0 ? (
        <View style={[styles.chip, { borderColor: p.tileOnBorder }]}>
          <Text style={[styles.chipText, { color: p.accent }]}>{t('analytics.share.more', { count: more })}</Text>
        </View>
      ) : null}
    </View>
  );
};

/** A small stat tile: value over a label; accented when `on`. */
const Stat: React.FC<{ value: string | number; label: string; on?: boolean; p: Palette; testID?: string }> = ({ value, label, on, p, testID }) => (
  <View style={[styles.stat, { backgroundColor: on ? p.tileOn : p.tile, borderColor: on ? p.tileOnBorder : p.tileBorder }]} testID={testID}>
    {/* No adjustsFontSizeToFit: on the new architecture it shrank "1" and "64" to a few pixels in these centred tiles (13 Oct). */}
    <Text style={[styles.statValue, { color: on ? p.accent : p.text }]} numberOfLines={1}>
      {value}
    </Text>
    <Text style={[styles.statLabel, { color: p.muted }]} numberOfLines={1}>
      {label.toUpperCase()}
    </Text>
  </View>
);

const seedOf = (s: string): number => {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

/**
 * A cook's picture: the library photo when the share page resolved one, else
 * one of our own recipe photos — "my recipe" or a dish Holo wrote has no
 * library row, and the Holo chef art read as a dark empty box (Mariia, 13 Oct:
 * "for my recipe, always some photo from our base"). `slot` keeps two such
 * rows in one story from showing the same photo. The Holo chef art is left
 * only for when no recipe photo has loaded.
 */
const recipePicture = (photos: StoryPhotos, fallbacks: readonly ImageSourcePropType[], recipeId: string, name: string, slot = 0): ImageSourcePropType => {
  const photo = recipeId ? photos[recipeId] : undefined;
  if (photo != null) return photo;
  if (fallbacks.length) return fallbacks[(seedOf(recipeId || name) + slot) % fallbacks.length];
  return getHoloChefImage(recipeId || name || 'holo');
};

/* v3 — the latest recipe, its photo, three tiles. */
const FromFridge: React.FC<{ card: FromFridgeCard; p: Palette; t: T; photos: StoryPhotos; fallbacks: readonly ImageSourcePropType[]; titles: StoryTitles }> = ({ card, p, t, photos, fallbacks, titles }) => (
  <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
    <View style={styles.cardHead}>
      <Text style={[styles.eyebrow, styles.eyebrowInCard, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
      <Disc size={36} p={p} />
    </View>
    <View style={[styles.photo, { backgroundColor: p.tile }]}>
      <Image source={recipePicture(photos, fallbacks, card.recipeId, card.name)} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors testID="story-recipe-photo" />
    </View>
    <FitText style={[styles.cardTitle, styles.recipeTitle, { color: p.text }]} numberOfLines={2} testID="story-recipe-name">
      {titles[card.recipeId] ?? card.name}
    </FitText>
    <View style={styles.tileRow}>
      {card.tiles.map((tile, i) => (
        <Stat key={tile.key} value={tile.value} label={line(t, tile.label)} on={i === 1} p={p} testID={`story-recipe-${tile.key}`} />
      ))}
    </View>
    <View style={[styles.divider, { backgroundColor: p.divider }]} />
    <HoloLine text={line(t, card.holoLine)} p={p} />
  </View>
);

/* n2 — a row per dinner: day, the recipe's rounded-square photo, its name, a dot when it came from the fridge. */
const Dinners: React.FC<{ card: DinnersCard; p: Palette; t: T; photos: StoryPhotos; fallbacks: readonly ImageSourcePropType[]; titles: StoryTitles }> = ({ card, p, t, photos, fallbacks, titles }) => (
  <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
    <View style={styles.cardHead}>
      <Text style={[styles.eyebrow, styles.eyebrowInCard, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
      <Disc size={36} p={p} />
    </View>
    <View style={styles.rows}>
      {card.rows.map((row, i) => (
        <View key={`${row.recipeId}-${i}`} style={[styles.row, i > 0 && { borderTopColor: p.divider, borderTopWidth: StyleSheet.hairlineWidth }]} testID={`story-dinner-${i}`}>
          <Text style={[styles.rowDay, { color: p.muted }]} numberOfLines={1}>
            {row.day.toUpperCase()}
          </Text>
          <Image source={recipePicture(photos, fallbacks, row.recipeId, row.name, i)} style={[styles.rowPhoto, { backgroundColor: p.tile }]} resizeMode="cover" accessibilityIgnoresInvertColors testID={`story-dinner-${i}-photo`} />
          <Text style={[styles.rowName, { color: p.text }]} numberOfLines={1}>
            {titles[row.recipeId] ?? row.name}
          </Text>
          <View style={[styles.rowDot, { backgroundColor: row.fromFridge ? p.accent : p.tileBorder }]} />
        </View>
      ))}
    </View>
    <View style={[styles.divider, { backgroundColor: p.divider }]} />
    <HoloLine text={line(t, card.holoLine)} p={p} />
  </View>
);

/* n5 — money and count tiles, then the products that came home. */
const Haul: React.FC<{ card: HaulCard; p: Palette; t: T }> = ({ card, p, t }) => (
  <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
    <View style={styles.cardHead}>
      <Text style={[styles.eyebrow, styles.eyebrowInCard, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
      <Disc size={36} p={p} />
    </View>
    <View style={styles.haulTop}>
      {card.spent ? (
        <View style={[styles.haulRing, { borderColor: p.accent }]} testID="story-haul-spent">
          <Text style={[styles.haulMoney, { color: p.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {card.spent}
          </Text>
          <Text style={[styles.statLabel, { color: p.muted }]}>{line(t, card.spentLabel).toUpperCase()}</Text>
        </View>
      ) : null}
      <View style={styles.haulText}>
        <Text style={[styles.haulBought, { color: p.text }]} testID="story-haul-bought">
          {line(t, card.bought)}
        </Text>
        {card.fromList ? <Text style={[styles.sub, styles.haulSub, { color: p.muted }]}>{line(t, card.fromList)}</Text> : null}
      </View>
    </View>
    <View style={styles.chips} testID="story-haul-chips">
      {card.chips.map((name) => (
        <View key={name} style={[styles.chip, styles.chipWithIcon, { backgroundColor: p.tile, borderColor: p.tileBorder }]}>
          <HoloEmoji name={name} size={16} />
          <Text style={[styles.chipText, { color: p.text }]} numberOfLines={1}>
            {name}
          </Text>
        </View>
      ))}
      {card.more > 0 ? (
        <View style={[styles.chip, { borderColor: p.tileOnBorder }]}>
          <Text style={[styles.chipText, { color: p.accent }]}>{t('analytics.share.more', { count: card.more })}</Text>
        </View>
      ) : null}
    </View>
    <View style={[styles.divider, { backgroundColor: p.divider }]} />
    <HoloLine text={line(t, card.holoLine)} p={p} />
  </View>
);

/** A thin ring filled to `share` (0–1); turquoise is allowed on rings. */
const Ring: React.FC<{ size: number; share: number; p: Palette; children?: React.ReactNode }> = ({ size, share, p, children }) => {
  const stroke = Math.max(4, Math.round(size / 12));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const fill = Math.max(0, Math.min(1, share));
  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={p.divider} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={p.accent} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - fill)} rotation={-90} origin={`${size / 2}, ${size / 2}`} />
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        {children}
      </View>
    </View>
  );
};

/* n6 — the photo, kcal of target, three macro rings. */
const Plate: React.FC<{ card: PlateCard; p: Palette; t: T }> = ({ card, p, t }) => (
  <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
    <View style={styles.cardHead}>
      <Text style={[styles.eyebrow, styles.eyebrowInCard, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
      <Disc size={36} p={p} />
    </View>
    {card.photo ? (
      <View style={[styles.photo, { backgroundColor: p.tile }]}>
        <Image source={{ uri: card.photo }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
      </View>
    ) : card.items.length ? (
      <Text style={[styles.plateItems, { color: p.text }]} numberOfLines={2} testID="story-plate-items">
        {card.items.join(' · ')}
      </Text>
    ) : null}
    <View style={styles.plateKcalRow}>
      <Text style={[styles.plateKcal, { color: p.text }]} testID="story-plate-kcal">
        {card.kcal}
      </Text>
      {card.ofTarget ? <Text style={[styles.plateTarget, { color: p.muted }]}>{line(t, card.ofTarget)}</Text> : null}
    </View>
    <View style={styles.macros}>
      {card.macros.map((m) => (
        <View key={m.key} style={styles.macro} testID={`story-plate-${m.key}`}>
          <Ring size={64} share={m.share / 100} p={p}>
            <Text style={[styles.macroValue, { color: p.text }]}>{`${m.grams} ${t('inventory.units.g')}`}</Text>
          </Ring>
          <Text style={[styles.statLabel, styles.macroLabel, { color: p.muted }]}>{line(t, m.label).toUpperCase()}</Text>
        </View>
      ))}
    </View>
    <View style={[styles.divider, { backgroundColor: p.divider }]} />
    <HoloLine text={line(t, card.holoLine)} p={p} />
  </View>
);

/* n1 — up to six fridge tiles: emoji, name, amount. */
const Fridge: React.FC<{ card: FridgeCard; p: Palette; t: T }> = ({ card, p, t }) => (
  <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
    <View style={styles.cardHead}>
      <Text style={[styles.eyebrow, styles.eyebrowInCard, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
      <Disc size={36} p={p} />
    </View>
    <View style={styles.grid}>
      {card.items.map((item, i) => (
        <View key={`${item.name}-${i}`} style={[styles.gridTile, { backgroundColor: p.tile, borderColor: p.tileBorder }]} testID={`story-fridge-${i}`}>
          <HoloEmoji name={item.name} emoji={item.emoji ?? undefined} size={30} />
          <Text style={[styles.gridName, { color: p.text }]} numberOfLines={1}>
            {item.name}
          </Text>
          {item.amount ? (
            <Text style={[styles.gridAmount, { color: p.muted }]} numberOfLines={1}>
              {item.amount}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
    <View style={[styles.divider, { backgroundColor: p.divider }]} />
    <HoloLine text={line(t, card.holoLine)} p={p} />
  </View>
);

/* n4 — the medal, its rarity, the badge's name and what it stands for. */
const BadgeStory: React.FC<{ card: BadgeCard; p: Palette; t: T }> = ({ card, p, t }) => (
  <View style={styles.centered}>
    <Text style={[styles.eyebrow, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
    <View style={[styles.center, styles.medalGlow, { backgroundColor: p.discGlow }]}>
      <View style={[styles.center, styles.medal, { borderColor: card.badge.rim, backgroundColor: p.card }]}>
        <Ionicons name={card.badge.icon as keyof typeof Ionicons.glyphMap} size={48} color={card.badge.rim} />
      </View>
    </View>
    <Text style={[styles.eyebrow, styles.rarity, { color: card.badge.rim }]}>{line(t, card.rarity).toUpperCase()}</Text>
    <Text style={[styles.typeTitle, { color: p.text }]} testID="story-badge-title">
      {line(t, card.title)}
    </Text>
    <Text style={[styles.typeBody, { color: p.muted }]}>{line(t, card.body)}</Text>
    <Text style={[styles.typeFooter, { color: p.muted }]}>{line(t, card.footer)}</Text>
  </View>
);

/* v5 — the run: a ring at day N of M, one sentence, the invitation. */
const Challenge: React.FC<{ card: ChallengeCard; p: Palette; t: T }> = ({ card, p, t }) => (
  <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
    <View style={styles.cardHead}>
      <Text style={[styles.eyebrow, styles.eyebrowInCard, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
      <Disc size={36} p={p} />
    </View>
    <View style={styles.challengeRow}>
      <Ring size={96} share={card.day / Math.max(1, card.total)} p={p}>
        <Text style={[styles.challengeDay, { color: p.text }]} testID="story-challenge-day">
          {card.day}
        </Text>
        <Text style={[styles.statLabel, { color: p.muted }]}>{`/ ${card.total}`}</Text>
      </Ring>
      <Text style={[styles.cardTitle, styles.challengeTitle, { color: p.text }]}>{line(t, card.title)}</Text>
    </View>
    <Text style={[styles.sub, styles.challengeBody, { color: p.muted }]}>{line(t, card.body)}</Text>
    <View style={[styles.divider, { backgroundColor: p.divider }]} />
    <HoloLine text={line(t, card.invite)} p={p} />
  </View>
);

const BeforeAfter: React.FC<{ card: BeforeAfterCard; p: Palette; t: T }> = ({ card, p, t }) => {
  const tile = (label: Line, value: number, caption: Line, on: boolean, key: string) => (
    <View key={key} style={[styles.tile, { backgroundColor: on ? p.tileOn : p.tile, borderColor: on ? p.tileOnBorder : p.tileBorder }]} testID={`story-tile-${key}`}>
      {/* One size in both tiles: "Попередні 3 місяці" wraps to a second line rather than shrinking beside "Ці 3 місяці". */}
      <Text style={[styles.tileLabel, { color: p.muted }]} numberOfLines={2}>
        {line(t, label).toUpperCase()}
      </Text>
      <Text style={[styles.tileValue, { color: on ? p.accent : p.text }]}>{value}</Text>
      <Text style={[styles.tileCaption, { color: p.muted }]} numberOfLines={1}>
        {line(t, caption)}
      </Text>
    </View>
  );
  return (
    <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
      <View style={styles.cardHead}>
        <Text style={[styles.eyebrow, styles.eyebrowInCard, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
        <Disc size={36} p={p} />
      </View>
      <Text style={[styles.cardTitle, { color: p.text }]}>{line(t, card.title)}</Text>
      {card.rows.map((row) => (
        <View key={row.key} style={styles.tileRow}>
          {tile(card.beforeLabel, row.before, row.label, false, `${row.key}-before`)}
          {tile(card.afterLabel, row.after, row.label, true, `${row.key}-after`)}
        </View>
      ))}
      <View style={[styles.divider, { backgroundColor: p.divider }]} />
      <HoloLine text={line(t, card.holoLine)} p={p} />
    </View>
  );
};

const KitchenType: React.FC<{ card: KitchenTypeCard; p: Palette; t: T }> = ({ card, p, t }) => (
  <View style={styles.centered}>
    <Text style={[styles.eyebrow, { color: p.muted }]}>{line(t, card.eyebrow).toUpperCase()}</Text>
    <View style={styles.typeDisc}>
      <Disc size={120} p={p} glow />
    </View>
    <Text style={[styles.typeTitle, { color: p.text }]} testID="story-type-title">
      {line(t, card.title)}
    </Text>
    <Text style={[styles.typeBody, { color: p.muted }]}>{line(t, card.body)}</Text>
    {card.pills.length ? (
      <View style={styles.pills}>
        {card.pills.map((pill) => (
          <View key={pill.key} style={[styles.pill, { borderColor: p.tileOnBorder }]}>
            <Text style={[styles.pillText, { color: p.accent }]}>{line(t, pill)}</Text>
          </View>
        ))}
      </View>
    ) : null}
    {card.mostUsed ? (
      <Text style={[styles.typeMostUsed, { color: p.text }]} numberOfLines={2} testID="story-type-most-used">
        {line(t, card.mostUsed)}
      </Text>
    ) : null}
    <Text style={[styles.typeFooter, { color: p.muted }]}>{line(t, card.footer)}</Text>
  </View>
);

const HoloSays: React.FC<{ card: HoloSaysCard; p: Palette; t: T }> = ({ card, p, t }) => (
  <View style={styles.centered}>
    <Disc size={120} p={p} glow />
    <View style={[styles.bubbleTail, { borderBottomColor: p.card }]} />
    <View style={[styles.bubble, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
      <Text style={[styles.bubbleText, { color: p.text }]} testID="story-holo-says">
        {card.text}
      </Text>
    </View>
    <Text style={[styles.eyebrow, styles.saysCaption, { color: p.muted }]}>{line(t, card.caption).toUpperCase()}</Text>
  </View>
);

/* ---------------------------------------------------------------- frame */

export interface StoryCardViewProps {
  card: StoryCard;
  scheme: StoryScheme;
  /** "6 – 12 Oct", drawn top right. */
  range: string;
  t: T;
  /** Recipe pictures for the recipe stories; empty when none are loaded yet. */
  photos?: StoryPhotos;
  /** Our own recipe photos, for a cook the library has no photo of. */
  fallbackPhotos?: readonly ImageSourcePropType[];
  /** Recipe titles in the app language; empty until they arrive, the stored names stand meanwhile. */
  titles?: StoryTitles;
  /** Holo at the person's rank; the plain Holo when omitted. */
  holo?: ImageSourcePropType;
  testID?: string;
}

export const StoryCardView = forwardRef<View, StoryCardViewProps>(({ card, scheme, range, t, photos = {}, fallbackPhotos = NO_PHOTOS, titles = {}, holo = HOLO, testID }, ref) => {
  const p: Palette = { ...PALETTES[scheme], holo };
  return (
    <View ref={ref} collapsable={false} style={styles.frame} testID={testID}>
      <LinearGradient colors={p.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={[styles.orb, styles.orbTop, { backgroundColor: p.orbTop }]} />
      <View pointerEvents="none" style={[styles.orb, styles.orbBottom, { backgroundColor: p.orbBottom }]} />
      <View style={styles.top}>
        <Image source={WORDMARK} style={styles.wordmark} resizeMode="contain" />
        <Text style={[styles.range, { color: p.muted }]} numberOfLines={1}>
          {range.toUpperCase()}
        </Text>
      </View>
      <View style={styles.body}>
        {card.kind === 'statement' ? <Statement card={card} p={p} t={t} titles={titles} /> : null}
        {card.kind === 'fromFridge' ? <FromFridge card={card} p={p} t={t} photos={photos} fallbacks={fallbackPhotos} titles={titles} /> : null}
        {card.kind === 'plate' ? <Plate card={card} p={p} t={t} /> : null}
        {card.kind === 'beforeAfter' ? <BeforeAfter card={card} p={p} t={t} /> : null}
        {card.kind === 'dinners' ? <Dinners card={card} p={p} t={t} photos={photos} fallbacks={fallbackPhotos} titles={titles} /> : null}
        {card.kind === 'haul' ? <Haul card={card} p={p} t={t} /> : null}
        {card.kind === 'fridge' ? <Fridge card={card} p={p} t={t} /> : null}
        {card.kind === 'kitchenType' ? <KitchenType card={card} p={p} t={t} /> : null}
        {card.kind === 'challenge' ? <Challenge card={card} p={p} t={t} /> : null}
        {card.kind === 'badge' ? <BadgeStory card={card} p={p} t={t} /> : null}
        {card.kind === 'holoSays' ? <HoloSays card={card} p={p} t={t} /> : null}
      </View>
      <FitText style={[styles.footer, { color: p.muted }]} numberOfLines={2}>
        {t('analytics.share.footer').toUpperCase()}
      </FitText>
    </View>
  );
});
StoryCardView.displayName = 'StoryCardView';

const styles = StyleSheet.create({
  frame: { width: STORY_WIDTH, height: STORY_HEIGHT, overflow: 'hidden' },
  // ScreenBackground's orbs at the same size and offsets.
  orb: { position: 'absolute', width: 320, height: 320, borderRadius: 160, opacity: 0.55 },
  orbTop: { top: -40, right: -80 },
  orbBottom: { bottom: -120, left: -60 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 44, paddingHorizontal: 28 },
  wordmark: { width: 58, height: 27 },
  range: { fontSize: 10, fontWeight: '600', letterSpacing: 2.5 },
  // The bottom padding keeps the cards clear of the footer (up to two lines, 48 from the bottom); centred
  // over the whole height, a seven-dinner card ran under it (13 Oct).
  body: { flex: 1, justifyContent: 'center', paddingHorizontal: 28, paddingBottom: 84 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 48, paddingHorizontal: 28, textAlign: 'center', fontSize: 9, lineHeight: 13, fontWeight: '600', letterSpacing: 3 },
  center: { alignItems: 'center', justifyContent: 'center' },
  centered: { alignItems: 'center' },
  eyebrow: { fontSize: 10, fontWeight: '600', letterSpacing: 3, marginBottom: 14 },
  eyebrowInCard: { marginBottom: 0 },
  // Statement (v2): three lines of one sentence, the middle one in the accent.
  statement: { fontSize: 38, lineHeight: 42, fontWeight: '700', letterSpacing: -0.8 },
  sub: { fontSize: 14, lineHeight: 20, marginTop: 16 },
  statementHolo: { marginTop: 26 },
  holoLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  holoLineText: { flex: 1, fontSize: 13, lineHeight: 18 },
  // Before and after (v4): one glass card with two pairs of tiles.
  card: { borderRadius: 24, borderWidth: 1, padding: 22 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 22, lineHeight: 27, fontWeight: '700', marginTop: 10, marginBottom: 14 },
  tileRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  tile: { flex: 1, borderRadius: 16, borderWidth: 1, paddingVertical: 14, paddingHorizontal: 12, alignItems: 'center' },
  // Two lines reserved in every tile, so the values of a before / after pair stay level.
  tileLabel: { fontSize: 9, lineHeight: 12, minHeight: 24, textAlign: 'center', fontWeight: '600', letterSpacing: 2 },
  tileValue: { fontSize: 30, lineHeight: 36, fontWeight: '700', marginTop: 4 },
  tileCaption: { fontSize: 11, marginTop: 2 },
  divider: { height: StyleSheet.hairlineWidth, marginTop: 6, marginBottom: 14 },
  // Names behind a number, as chips (statement, haul).
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  statementChips: { marginTop: 14 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, maxWidth: 200 },
  chipWithIcon: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontSize: 12, fontWeight: '500' },
  // Stat tiles (from fridge): value over a small label.
  stat: { flex: 1, borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 8, alignItems: 'center' },
  statValue: { fontSize: 22, lineHeight: 26, fontWeight: '700' },
  statLabel: { fontSize: 8, fontWeight: '600', letterSpacing: 1.5, marginTop: 2 },
  // From my fridge (v3) and the plate (n6): a wide photo above the title.
  photo: { height: 150, borderRadius: 16, overflow: 'hidden', marginTop: 14 },
  recipeTitle: { marginTop: 14, marginBottom: 12 },
  // Week of dinners (n2): a row per cook.
  rows: { marginTop: 10, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, gap: 10 },
  // Wide enough for a month-period day, "24 СЕРП." (44 cut it to "24 СЕ…", 13 Oct).
  rowDay: { width: 64, fontSize: 9, fontWeight: '600', letterSpacing: 1.5 },
  rowPhoto: { width: 28, height: 28, borderRadius: 8 },
  rowName: { flex: 1, fontSize: 14, fontWeight: '500' },
  rowDot: { width: 6, height: 6, borderRadius: 3 },
  // Haul (n5): the money ring beside the count, then the chips.
  haulTop: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 14, marginBottom: 14 },
  haulRing: { width: 84, height: 84, borderRadius: 42, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  haulMoney: { fontSize: 18, lineHeight: 22, fontWeight: '700' },
  haulText: { flex: 1 },
  haulBought: { fontSize: 22, lineHeight: 27, fontWeight: '700' },
  haulSub: { marginTop: 4 },
  // Plate (n6): kcal of target, three macro rings.
  plateItems: { fontSize: 16, lineHeight: 22, fontWeight: '600', marginTop: 14 },
  plateKcalRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 14 },
  plateKcal: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.5 },
  plateTarget: { fontSize: 13 },
  macros: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, marginBottom: 6 },
  macro: { alignItems: 'center', flex: 1 },
  macroValue: { fontSize: 13, fontWeight: '700' },
  macroLabel: { marginTop: 6 },
  // Fridge snapshot (n1): three tiles a row.
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14, marginBottom: 6 },
  gridTile: { width: '31%', flexGrow: 1, borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center' },
  gridName: { fontSize: 11, fontWeight: '600', marginTop: 4 },
  gridAmount: { fontSize: 10, marginTop: 1 },
  // Badge (n4): the medal with its rim colour.
  medalGlow: { width: 156, height: 156, borderRadius: 78, marginTop: 6, marginBottom: 14 },
  medal: { width: 120, height: 120, borderRadius: 60, borderWidth: 2 },
  rarity: { marginBottom: 8 },
  // Challenge (v5): ring beside the title.
  challengeRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 14 },
  challengeDay: { fontSize: 26, lineHeight: 30, fontWeight: '700' },
  challengeTitle: { flex: 1, marginTop: 0, marginBottom: 0 },
  challengeBody: { marginTop: 14, marginBottom: 4 },
  // Kitchen type (v1): Holo, the type, two pills, the question.
  typeDisc: { marginTop: 6, marginBottom: 18 },
  typeTitle: { fontSize: 30, lineHeight: 34, fontWeight: '700', textAlign: 'center', letterSpacing: -0.5 },
  typeBody: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 10, paddingHorizontal: 8 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 18 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: { fontSize: 12, fontWeight: '500' },
  typeMostUsed: { fontSize: 13, lineHeight: 18, fontWeight: '500', textAlign: 'center', marginTop: 14, paddingHorizontal: 8 },
  typeFooter: { fontSize: 12, marginTop: 18 },
  // Holo says (n3): Holo, a speech bubble, the caption.
  bubbleTail: { width: 0, height: 0, marginTop: 14, borderLeftWidth: 9, borderRightWidth: 9, borderBottomWidth: 10, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  bubble: { borderRadius: 20, borderWidth: 1, paddingVertical: 18, paddingHorizontal: 20, alignSelf: 'stretch' },
  bubbleText: { fontSize: 18, lineHeight: 25, fontWeight: '700', textAlign: 'center' },
  saysCaption: { marginTop: 18, marginBottom: 0 },
});
