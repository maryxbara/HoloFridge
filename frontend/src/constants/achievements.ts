/**
 * Achievement System Constants
 * Single source of truth for chef ranks, achievement definitions,
 * rarity config, and visual styling.
 */

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mystery';
export type AchievementCategory = 'fridge' | 'waste' | 'cooking' | 'nutrition' | 'shopping' | 'holo' | 'mastery';

export interface ChefRank {
  level: number;
  name: string;
  xpRequired: number;
}

// Holo Collection (7 Oct 2026): six ranks instead of eighteen. Display names
// come from i18n `achievements.ranks.<level>`; these are the EN fallbacks.
export const CHEF_RANKS: ChefRank[] = [
  { level: 1, name: 'Apprentice',  xpRequired: 0 },
  { level: 2, name: 'Keeper',      xpRequired: 500 },
  { level: 3, name: 'Sous-chef',   xpRequired: 1500 },
  { level: 4, name: 'Chef',        xpRequired: 3500 },
  { level: 5, name: 'Maître',      xpRequired: 7000 },
  { level: 6, name: 'Holo Legend', xpRequired: 12000 },
];

export function getRankForXp(totalXp: number): ChefRank {
  let rank = CHEF_RANKS[0];
  for (const r of CHEF_RANKS) {
    if (totalXp >= r.xpRequired) rank = r;
    else break;
  }
  return rank;
}

export function getNextRank(level: number): ChefRank | null {
  const idx = CHEF_RANKS.findIndex(r => r.level === level);
  if (idx < 0 || idx >= CHEF_RANKS.length - 1) return null;
  return CHEF_RANKS[idx + 1];
}

export function getPreviousRank(level: number): ChefRank | null {
  const idx = CHEF_RANKS.findIndex(r => r.level === level);
  if (idx <= 0) return null;
  return CHEF_RANKS[idx - 1];
}

export type RankTier = 'early' | 'medium' | 'hard' | 'elite' | 'legendary';

export function getRankTier(level: number): RankTier {
  if (level <= 1) return 'early';
  if (level <= 2) return 'medium';
  if (level <= 3) return 'hard';
  if (level <= 5) return 'elite';
  return 'legendary';
}

/** 0–1 share of the way from the current rank to the next; 1 at the top rank. */
export function rankProgress(totalXp: number): number {
  const rank = getRankForXp(totalXp);
  const next = getNextRank(rank.level);
  if (!next) return 1;
  const span = next.xpRequired - rank.xpRequired;
  if (span <= 0) return 1;
  return Math.max(0, Math.min(1, (totalXp - rank.xpRequired) / span));
}

export interface RarityConfig {
  label: string;
  glowColor: string;
  glowColorLight: string;
  borderColor: string;
  borderColorLight: string;
  confettiColors: string[];
  badgeBg: string;
  badgeBgLight: string;
  textColor: string;
  textColorLight: string;
}

export const RARITY_CONFIG: Record<Rarity, RarityConfig> = {
  common: {
    label: 'Common',
    glowColor: 'rgba(255,255,255,0.12)',
    glowColorLight: 'rgba(0,0,0,0.04)',
    borderColor: 'rgba(255,255,255,0.15)',
    borderColorLight: 'rgba(0,0,0,0.06)',
    confettiColors: ['#FFFFFF', '#E5E4E2', '#C0C0C0', '#A6F5E8'],
    badgeBg: 'rgba(255,255,255,0.08)',
    badgeBgLight: 'rgba(0,0,0,0.04)',
    textColor: '#E5E4E2',
    textColorLight: '#6B7280',
  },
  rare: {
    label: 'Rare',
    glowColor: 'rgba(50,192,181,0.2)',
    glowColorLight: 'rgba(50,192,181,0.1)',
    borderColor: 'rgba(50,192,181,0.35)',
    borderColorLight: 'rgba(50,192,181,0.25)',
    confettiColors: ['#32C0B5', '#A6F5E8', '#7EB7BF', '#FFD700', '#5DD9D0'],
    badgeBg: 'rgba(50,192,181,0.15)',
    badgeBgLight: 'rgba(50,192,181,0.08)',
    textColor: '#5DD9D0',
    textColorLight: '#32C0B5',
  },
  epic: {
    label: 'Epic',
    glowColor: 'rgba(123,97,255,0.22)',
    glowColorLight: 'rgba(123,97,255,0.1)',
    borderColor: 'rgba(123,97,255,0.4)',
    borderColorLight: 'rgba(123,97,255,0.25)',
    confettiColors: ['#7B61FF', '#A6F5E8', '#B9F2FF', '#32C0B5', '#C4B5FD'],
    badgeBg: 'rgba(123,97,255,0.15)',
    badgeBgLight: 'rgba(123,97,255,0.08)',
    textColor: '#A78BFA',
    textColorLight: '#7B61FF',
  },
  legendary: {
    label: 'Legendary',
    glowColor: 'rgba(255,215,0,0.22)',
    glowColorLight: 'rgba(255,215,0,0.12)',
    borderColor: 'rgba(255,215,0,0.4)',
    borderColorLight: 'rgba(255,215,0,0.3)',
    confettiColors: ['#FFD700', '#FFE55C', '#A6F5E8', '#32C0B5', '#FF9F43'],
    badgeBg: 'rgba(255,215,0,0.15)',
    badgeBgLight: 'rgba(255,215,0,0.08)',
    textColor: '#FFD700',
    textColorLight: '#D4AF37',
  },
  mystery: {
    label: 'Mystery',
    glowColor: 'rgba(139,92,246,0.25)',
    glowColorLight: 'rgba(139,92,246,0.1)',
    borderColor: 'rgba(139,92,246,0.4)',
    borderColorLight: 'rgba(139,92,246,0.25)',
    confettiColors: ['#8B5CF6', '#B9F2FF', '#7B61FF', '#E0C3FC', '#C4B5FD', '#F0ABFC'],
    badgeBg: 'rgba(139,92,246,0.15)',
    badgeBgLight: 'rgba(139,92,246,0.08)',
    textColor: '#A78BFA',
    textColorLight: '#8B5CF6',
  },
};

export interface RankTierConfig {
  badgeEmoji: string;
  glowColor: string;
  glowColorLight: string;
  borderColor: string;
  accentColor: string;
  accentColorLight: string;
}

export const RANK_TIER_CONFIG: Record<RankTier, RankTierConfig> = {
  early: {
    badgeEmoji: '🍳',
    glowColor: 'rgba(255,255,255,0.08)',
    glowColorLight: 'rgba(0,0,0,0.03)',
    borderColor: 'rgba(255,255,255,0.12)',
    accentColor: '#E5E4E2',
    accentColorLight: '#6B7280',
  },
  medium: {
    badgeEmoji: '👨‍🍳',
    glowColor: 'rgba(50,192,181,0.15)',
    glowColorLight: 'rgba(50,192,181,0.08)',
    borderColor: 'rgba(50,192,181,0.25)',
    accentColor: '#5DD9D0',
    accentColorLight: '#32C0B5',
  },
  hard: {
    badgeEmoji: '⭐',
    glowColor: 'rgba(50,192,181,0.2)',
    glowColorLight: 'rgba(50,192,181,0.12)',
    borderColor: 'rgba(50,192,181,0.35)',
    accentColor: '#A6F5E8',
    accentColorLight: '#32C0B5',
  },
  elite: {
    badgeEmoji: '💎',
    glowColor: 'rgba(123,97,255,0.2)',
    glowColorLight: 'rgba(123,97,255,0.1)',
    borderColor: 'rgba(123,97,255,0.35)',
    accentColor: '#A78BFA',
    accentColorLight: '#7B61FF',
  },
  legendary: {
    badgeEmoji: '👑',
    glowColor: 'rgba(255,215,0,0.2)',
    glowColorLight: 'rgba(255,215,0,0.1)',
    borderColor: 'rgba(255,215,0,0.35)',
    accentColor: '#FFD700',
    accentColorLight: '#D4AF37',
  },
};

export const ACHIEVEMENT_TYPE_ICONS: Record<string, string> = {
  curator: '🧊',
  cold_chain: '❄️',
  zero_waste_run: '🌿',
  rescuer: '🛡️',
  from_the_fridge: '🍳',
  world_table: '🌍',
  house_rhythm: '✨',
  in_the_frame: '📷',
  kept_journal: '📔',
  clean_sweep: '🛒',
  cook_it_anyway: '🔁',
  planned_week: '📅',
  the_hundred: '💯',
  grand_tour: '🧭',
};

export const CATEGORY_CONFIG: Record<AchievementCategory, { label: string; icon: string }> = {
  fridge: { label: 'Fridge', icon: '🧊' },
  waste: { label: 'Waste', icon: '🌿' },
  cooking: { label: 'Cooking', icon: '🍳' },
  nutrition: { label: 'Nutrition', icon: '📔' },
  shopping: { label: 'Shopping', icon: '🛒' },
  holo: { label: 'Holo', icon: '✨' },
  mastery: { label: 'Mastery', icon: '💎' },
};

export const TIER_COLORS: Record<string, string> = {
  bronze: '#CD7F32',
  silver: '#C0C0C0',
  gold: '#FFD700',
  diamond: '#B9F2FF',
};

export const TIER_EMOJI: Record<string, string> = {
  bronze: '🥉',
  silver: '🥈',
  gold: '🥇',
  diamond: '💎',
};

// Holo voice: one sentence, no exclamation marks. i18n `achievements.rankUpMessages.<i>`.
export const RANK_UP_MESSAGES = [
  'Holo noticed, and so did your fridge.',
  'Quietly, your kitchen has changed.',
  'Less wasted, more cooked, well done.',
  'This is what a good week looks like.',
  'Your fridge keeps better company now.',
  'A new title, earned the slow way.',
];
