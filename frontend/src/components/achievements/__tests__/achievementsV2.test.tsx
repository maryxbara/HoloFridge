/**
 * Profile redesign + ranks / XP / badges v2 (docs/mockups/profile/*): the level
 * card, the tab strip, the streak sheet, the two moments, the ranks list, the
 * rank / badge sheets, the season card and the Achievements page.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
const mockPopTo = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@/features/tour/useTourRecheck', () => ({ useTourRecheck: () => undefined }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, popTo: mockPopTo, goBack: mockGoBack }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(() => cb(), [cb]);
  },
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, o?: Record<string, unknown>) => (o ? `${key}:${JSON.stringify(o)}` : key), i18n: { language: 'en' } }),
}));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: {
      scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5', goldDark: '#D4AF37', info: '#89D3FF',
      warning: '#F5C156', card: '#111', cardBorder: '#222', surface: '#121212', divider: '#333', luxuryBlack: '#000',
    },
  }),
}));
jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/components/ui/ScreenBackground', () => ({ ScreenBackground: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('@/utils/holoChefImages', () => ({ getHoloChefImage: () => 0 }));
jest.mock('@/assets/holo/holo.png', () => 1, { virtual: true });
jest.mock('react-native-svg', () => ({ __esModule: true, default: ({ children }: { children?: React.ReactNode }) => children ?? null, Circle: () => null, Defs: () => null, LinearGradient: () => null, Stop: () => null, Path: () => null }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })) } }));
jest.mock('@/store/useAuthStore', () => {
  const state = { session: null, user: { created_at: '2026-04-15T10:00:00Z' } };
  return { useAuthStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
jest.mock('@/store/useUserStore', () => ({ useUserStore: { getState: () => ({ settings: { currency: { code: 'EUR' } } }) } }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { language: 'en' } }));
jest.mock('@/analytics/useAnalyticsFormat', () => ({ currencyFor: (code?: string | null) => code || 'USD' }));
jest.mock('@/achievements/useSavingsCurrency', () => ({ useSavingsCurrency: () => 'EUR' }));
jest.mock('@/streak/useStreakRecipes', () => {
  const r = (id: string, title: string) => ({ id, title, image: 1, minutes: 30, kcal: 500 });
  const byId = {
    '5bb6e582-4229-4fd8-8024-75bfd12a21d6': r('5bb6e582-4229-4fd8-8024-75bfd12a21d6', 'Strawberry nice cream protein cup'),
    '5aaac674-1235-4330-9080-007c18e7b623': r('5aaac674-1235-4330-9080-007c18e7b623', 'Chickpea feta cucumber bowl'),
    '681c6bff-43e1-4ed7-8bfa-a0b25766cb79': r('681c6bff-43e1-4ed7-8bfa-a0b25766cb79', 'Japanese salmon avocado bowl'),
    '0ae7bbdb-9d88-4f5f-a7de-c053089213f1': r('0ae7bbdb-9d88-4f5f-a7de-c053089213f1', 'Stuffed zucchini boats'),
  };
  return { useStreakRecipes: () => ({ byId, avoided: new Set() }) };
});

const kept = (rank: string) => ({ rank, id: `${rank}-main`, safeId: `${rank}-safe`, contains: [], safeContains: [] });
const ALL_KEPT = ['commis', 'line_cook', 'sous_chef', 'chef_de_cuisine'].map(kept);
let mockRankRecipes: ReturnType<typeof kept>[] = ALL_KEPT;
jest.mock('@/achievements/rankRecipes', () => ({
  rankRecipe: (k: string) => mockRankRecipes.find((r) => r.rank === k) ?? null,
  promisesRecipe: (rank: { key: string; unlocks: readonly string[] }) => rank.unlocks.includes('holo_recipe') && mockRankRecipes.some((r) => r.rank === rank.key),
}));
let mockReduce = false;
jest.mock('@/hooks/useReduceMotion', () => ({ useReduceMotion: () => mockReduce }));

import { LevelCard } from '@/components/profile/LevelCard';
import { AchievementsStrip } from '@/components/profile/AchievementsStrip';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { StreakProfileSheet } from '@/components/streak/StreakProfileSheet';
import { LevelUpCard } from '../LevelUpCard';
import { BadgeEarnedBubble } from '../BadgeEarnedBubble';
import { RanksList } from '../RanksList';
import { RankDetailSheet } from '../RankDetailSheet';
import { BadgeDetailSheet } from '../BadgeDetailSheet';
import { SeasonCard } from '../SeasonCard';
import { AchievementsScreen } from '@/screens/profile/AchievementsScreen';
import { ASSETS_READY, badge, levelProgress, RANKS, xpForLevel } from '@/achievements/catalog';
import { badgeViews, EMPTY_V2, type AchievementsV2 } from '@/achievements/progress';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { useStreakStore } from '@/streak/useStreakStore';

const mounted: TestRenderer.ReactTestRenderer[] = [];
const render = (el: React.ReactElement) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(el);
  });
  mounted.push(r);
  return r;
};
afterEach(() => {
  mounted.splice(0).forEach((r) => act(() => r.unmount()));
  useAchievementsV2.getState().reset();
  useStreakStore.getState().reset();
  mockNavigate.mockClear();
  mockPopTo.mockClear();
});
const has = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id).length > 0;
const tap = (r: TestRenderer.ReactTestRenderer, id: string) =>
  act(() => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function')[0].props.onPress());
const textOf = (r: TestRenderer.ReactTestRenderer, id: string) => {
  const { Text } = require('react-native');
  const root = r.root.findAll((n) => n.props.testID === id)[0];
  if (!root) throw new Error(`no node ${id}`);
  const texts = root.type === Text ? [root] : root.findAllByType(Text);
  return texts.map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? ''))).join(' | ');
};

const mariia = levelProgress(1340); // Level 5, Line Cook, 340 / 500

const v2: AchievementsV2 = {
  ...EMPTY_V2,
  summary: { totalXp: 1340, level: 5, rank: 'line_cook', inLevel: 340, levelSize: 500, remaining: 160 },
  plan: 'premium',
  currency: 'EUR',
  photoMealsLeft: 143,
  week: [{ day: '2026-10-08', xp: 60 }, { day: '2026-10-09', xp: 40 }],
  badges: [
    { key: 'first_save', value: 1, target: 1, earned: true, unknown: false },
    { key: 'clean_shelf', value: 1, target: 7, earned: true, unknown: false },
    { key: 'saved_50', value: 32, target: 50, earned: false, unknown: false },
  ],
  season: { key: 'harvest_table', value: 2, target: 5, earned: false, until: '2026-11-30' },
  pastSeasons: [{ key: 'summer_market', earned: true }, { key: 'spring_greens', earned: false }],
};

describe('LevelCard (00-new-profile)', () => {
  it('shows the name, rank, Lv pill, streak pill, XP line and "160 XP to Level 6"', () => {
    const onPress = jest.fn();
    const onStreak = jest.fn();
    const r = render(<LevelCard name="Mariia" progress={mariia} rankName="Line Cook" nextRankName="Sous Chef" streak={12} hint="Use 2 products" onPress={onPress} onStreakPress={onStreak} />);
    expect(textOf(r, 'level-card-name')).toBe('Mariia');
    expect(textOf(r, 'level-card-rank')).toBe('Line Cook · achievementsV2.level.level_n:{"level":5}');
    expect(textOf(r, 'level-card-avatar-pill')).toBe('achievementsV2.level.pill:{"level":5}');
    expect(textOf(r, 'level-card-xp')).toBe('achievementsV2.level.xp:{"have":340,"need":500}');
    expect(textOf(r, 'level-card-next')).toBe('achievementsV2.level.to_level:{"xp":160,"level":6}');
    expect(textOf(r, 'level-card-hint')).toBe('achievementsV2.level.hint:{"hint":"Use 2 products"}');
    tap(r, 'level-card-streak');
    expect(onStreak).toHaveBeenCalled();
    tap(r, 'level-card');
    expect(onPress).toHaveBeenCalled();
  });

  it('names the rank when the next level is a new rank, hides the flame at 0', () => {
    const p = levelProgress(xpForLevel(7) + 100); // Level 7 → Sous Chef next
    const r = render(<LevelCard name="M" progress={p} rankName="Line Cook" nextRankName="Sous Chef" streak={0} hint={null} onPress={jest.fn()} onStreakPress={jest.fn()} />);
    expect(textOf(r, 'level-card-next')).toBe('achievementsV2.level.to_rank:{"xp":600,"rank":"Sous Chef"}');
    expect(has(r, 'level-card-streak')).toBe(false);
    expect(has(r, 'level-card-hint')).toBe(false);
  });

  it('lets the user change photo and name (9 Oct): the disc shows their photo and opens the picker, the name opens the editor', () => {
    const onAvatar = jest.fn();
    const onName = jest.fn();
    const r = render(<LevelCard name="Mariia" progress={mariia} rankName="Line Cook" streak={0} avatarUri="https://x/a.jpg" onAvatarPress={onAvatar} onNamePress={onName} onPress={jest.fn()} />);
    expect(has(r, 'level-card-avatar-photo')).toBe(true);
    expect(has(r, 'level-card-avatar-badge')).toBe(true);
    tap(r, 'level-card-avatar-edit');
    expect(onAvatar).toHaveBeenCalled();
    tap(r, 'level-card-name-edit');
    expect(onName).toHaveBeenCalled();
    expect(textOf(r, 'level-card-name')).toBe('Mariia');
    // Without the handlers the card reads as before: Holo in the disc, no badge, no pencil.
    const plain = render(<LevelCard name="M" progress={mariia} rankName="Line Cook" streak={0} />);
    expect(has(plain, 'level-card-avatar-photo')).toBe(false);
    expect(has(plain, 'level-card-avatar-badge')).toBe(false);
    expect(has(plain, 'level-card-name-edit')).toBe(false);
  });
});

describe('SegmentedTabs and the achievements strip', () => {
  it('tabs call onChange with the key', () => {
    const onChange = jest.fn();
    const r = render(<SegmentedTabs tabs={[{ key: 'progress', label: 'Progress' }, { key: 'plan', label: 'Plan' }]} value="progress" onChange={onChange} testID="profile-tabs" />);
    tap(r, 'profile-tabs-plan');
    expect(onChange).toHaveBeenCalledWith('plan');
  });

  it('strip shows "x of 24", four medals, See all and taps a badge', () => {
    const onSeeAll = jest.fn();
    const onBadge = jest.fn();
    const views = badgeViews(v2, 12);
    const r = render(<AchievementsStrip views={views} currency="EUR" onSeeAll={onSeeAll} onBadge={onBadge} />);
    // Total counts only the badges this user can see: 24 minus the three without server evidence.
    expect(textOf(r, 'achievements-strip-eyebrow')).toContain('achievementsV2.strip.eyebrow:{"earned":3,"total":21}');
    const medalIds = new Set(
      r.root
        .findAll((n) => typeof n.props.testID === 'string' && n.props.testID.startsWith('achievements-strip-') && !n.props.testID.startsWith('achievements-strip-eyebrow'))
        .map((n) => n.props.testID as string),
    );
    expect(medalIds.size).toBe(4);
    tap(r, 'achievements-strip-eyebrow-link');
    expect(onSeeAll).toHaveBeenCalled();
    tap(r, 'achievements-strip-first_save');
    expect(onBadge).toHaveBeenCalledWith(expect.objectContaining({ earned: true }));
  });
});

describe('StreakProfileSheet (profile-05-streak-sheet)', () => {
  const days = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09'];
  it('counts down to the next recipe and opens the unlocked ones', () => {
    const onOpen = jest.fn();
    const r = render(<StreakProfileSheet visible count={5} best={5} days={days} unlocked={[3]} today="2026-10-09" onOpenRecipes={onOpen} onClose={jest.fn()} />);
    expect(textOf(r, 'streak-profile-sheet-subtitle')).toBe('streak.sheet.rest_day');
    expect(textOf(r, 'streak-profile-next')).toContain('streak.sheet.next_on_day:{"day":7}');
    expect(textOf(r, 'streak-profile-next')).toContain('streak.sheet.days_to_go:{"count":2}');
    expect(has(r, 'streak-profile-week-fri-today')).toBe(true);
    expect(textOf(r, 'streak-profile-sheet-recipes')).toBe('streak.sheet.recipes_unlocked:{"count":1}');
    tap(r, 'streak-profile-sheet-recipes');
    expect(onOpen).toHaveBeenCalled();
  });

  it('after a reset it says "New week, new count. Your recipes stay."', () => {
    const r = render(<StreakProfileSheet visible count={1} best={12} days={['2026-10-09']} unlocked={[3, 7]} today="2026-10-09" onOpenRecipes={jest.fn()} onClose={jest.fn()} />);
    expect(textOf(r, 'streak-profile-sheet-subtitle')).toBe('streak.sheet.reset');
  });
});

describe('moments (profile-06-level-up, profile-07-badge-earned)', () => {
  it('level up to 6 stays Line Cook and says how far Sous Chef is', () => {
    const onDismiss = jest.fn();
    const r = render(<LevelUpCard level={6} onDismiss={onDismiss} />);
    expect(textOf(r, 'level-up-title')).toBe('achievementsV2.level_up.same_rank:{"rank":"achievementsV2.ranks.line_cook.name"}');
    expect(textOf(r, 'level-up-body')).toContain('achievementsV2.level_up.levels_away:{"rank":"achievementsV2.ranks.sous_chef.name","count":2}');
    expect(textOf(r, 'level-up-xp')).toBe('achievementsV2.level_up.to_next:{"have":0,"need":600,"level":7}');
    tap(r, 'level-up-dismiss');
    expect(onDismiss).toHaveBeenCalled();
  });

  it('level 8 is a new rank card', () => {
    const r = render(<LevelUpCard level={8} onDismiss={jest.fn()} />);
    expect(textOf(r, 'level-up-eyebrow')).toBe('achievementsV2.level_up.eyebrow_new_rank:{"level":8}');
    expect(textOf(r, 'level-up-title')).toBe('achievementsV2.level_up.new_rank:{"rank":"achievementsV2.ranks.sous_chef.name"}');
    expect(textOf(r, 'level-up-body')).toBe('achievementsV2.ranks.sous_chef.sentence');
  });

  it('a new rank: the old rank\'s Holo turns into the new one; reduce motion shows only the new one', () => {
    const rank = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && 'rank' in n.props)[0]?.props.rank;
    const r = render(<LevelUpCard level={8} onDismiss={jest.fn()} />);
    expect(rank(r, 'level-up-avatar')).toBe('sous_chef');
    expect(rank(r, 'level-up-old-avatar')).toBe('line_cook');
    // Several levels at once: the card turns from the rank last shown.
    expect(rank(render(<LevelUpCard level={8} from={2} onDismiss={jest.fn()} />), 'level-up-old-avatar')).toBe('apprentice');
    expect(rank(render(<LevelUpCard level={6} onDismiss={jest.fn()} />), 'level-up-old-avatar')).toBeUndefined();
    expect(textOf(render(<LevelUpCard level={6} from={4} onDismiss={jest.fn()} />), 'level-up-eyebrow')).toBe('achievementsV2.level_up.eyebrow_new_rank:{"level":6}');
    mockReduce = true;
    try {
      const still = render(<LevelUpCard level={8} onDismiss={jest.fn()} />);
      expect(rank(still, 'level-up-avatar')).toBe('sous_chef');
      expect(rank(still, 'level-up-old-avatar')).toBeUndefined();
    } finally {
      mockReduce = false;
    }
  });

  it('"Open recipe" when the new rank keeps one; "Lovely" otherwise', () => {
    const onOpen = jest.fn();
    const onDismiss = jest.fn();
    const r = render(<LevelUpCard level={8} recipeId="sous_chef-main" onOpenRecipe={onOpen} onDismiss={onDismiss} />);
    expect(textOf(r, 'level-up-open-recipe')).toBe('achievementsV2.level_up.open_recipe');
    tap(r, 'level-up-open-recipe');
    expect(onOpen).toHaveBeenCalledWith('sous_chef-main');
    expect(has(r, 'level-up-dismiss')).toBe(false);
    const same = render(<LevelUpCard level={9} recipeId="sous_chef-main" onOpenRecipe={onOpen} onDismiss={onDismiss} />);
    expect(has(same, 'level-up-open-recipe')).toBe(false);
    expect(textOf(same, 'level-up-dismiss')).toBe('achievementsV2.level_up.lovely');
    expect(has(render(<LevelUpCard level={8} recipeId={null} onOpenRecipe={onOpen} onDismiss={onDismiss} />), 'level-up-open-recipe')).toBe(false);
  });

  it('badge bubble shows rarity, XP and the earned sentence', () => {
    const onDismiss = jest.fn();
    const r = render(<BadgeEarnedBubble badgeKey="clean_shelf" onDismiss={onDismiss} />);
    expect(textOf(r, 'badge-earned-eyebrow')).toBe('achievementsV2.rarity.rare · +50 XP');
    expect(textOf(r, 'badge-earned-title')).toBe('achievementsV2.badges.clean_shelf.title');
    tap(r, 'badge-earned');
    expect(onDismiss).toHaveBeenCalled();
  });

  it('badge bubble names a savings badge in the user’s currency, with the server’s converted target', () => {
    act(() => useAchievementsV2.setState({ data: { ...v2, currency: 'EUR', badges: [{ key: 'saved_50', value: 41, target: 40, earned: true, unknown: false }] } }));
    const r = render(<BadgeEarnedBubble badgeKey="saved_50" onDismiss={jest.fn()} />);
    expect(textOf(r, 'badge-earned-title')).toBe('achievementsV2.badges.saved.title:{"amount":"40€"}');
  });

  it('badge bubble never shows another currency: a summary measured in USD converts on the device', () => {
    act(() => useAchievementsV2.setState({ data: { ...v2, currency: 'USD' } }));
    const r = render(<BadgeEarnedBubble badgeKey="saved_100" onDismiss={jest.fn()} />);
    expect(textOf(r, 'badge-earned-title')).toBe('achievementsV2.badges.saved.title:{"amount":"100€"}');
  });
});

describe('ranks, rank sheet, badge sheet, season (ach-06-rank-detail, ach-05-season)', () => {
  it('ranks list marks passed / current / ahead and opens a rank', () => {
    const onRank = jest.fn();
    const r = render(<RanksList level={5} onRank={onRank} />);
    expect(has(r, 'ranks-list-apprentice-passed')).toBe(true);
    expect(has(r, 'ranks-list-line_cook-current')).toBe(true);
    expect(has(r, 'ranks-list-maitre-ahead')).toBe(true);
    tap(r, 'ranks-list-sous_chef-ahead');
    expect(onRank).toHaveBeenCalledWith(expect.objectContaining({ key: 'sous_chef' }));
  });

  it('without accessory art (ASSETS_READY = false) ranks promise only the recipe unlock', () => {
    expect(ASSETS_READY).toBe(false);
    const r = render(<RanksList level={5} onRank={jest.fn()} />);
    const all = textOf(r, 'ranks-list');
    expect(all).not.toContain('achievementsV2.accessory.');
    expect(all).not.toContain('.short');
    expect(has(r, 'ranks-list-sous_chef-unlock')).toBe(true);
    expect(has(r, 'ranks-list-apprentice-unlock')).toBe(false);
    expect(has(r, 'ranks-list-maitre-unlock')).toBe(false);
  });

  it('the recipe hint sits on the next rank only, not on ranks passed, current or further ahead', () => {
    const hints = (level: number) => {
      const r = render(<RanksList level={level} onRank={jest.fn()} />);
      return RANKS.filter((k) => has(r, `ranks-list-${k.key}-unlock`)).map((k) => k.key);
    };
    expect(hints(5)).toEqual(['sous_chef']);
    expect(hints(1)).toEqual(['commis']);
    expect(hints(12)).toEqual([]);
    expect(hints(20)).toEqual([]);
  });

  it('a rank with no recipe kept for it promises none, in the list and in its sheet', () => {
    mockRankRecipes = ALL_KEPT.filter((k) => k.rank !== 'sous_chef');
    try {
      expect(has(render(<RanksList level={5} onRank={jest.fn()} />), 'ranks-list-sous_chef-unlock')).toBe(false);
      expect(has(render(<RanksList level={1} onRank={jest.fn()} />), 'ranks-list-commis-unlock')).toBe(true);
      const sousChef = RANKS.find((x) => x.key === 'sous_chef')!;
      const r = render(<RankDetailSheet rank={sousChef} progress={mariia} weeksAtPace={15} onClose={jest.fn()} />);
      expect(textOf(r, 'rank-sheet')).not.toContain('achievementsV2.rank_sheet.unlock_holo_recipe');
    } finally {
      mockRankRecipes = ALL_KEPT;
    }
  });

  it('UA rank 20 is Майстер (not the unit Метр); RU keeps Мэтр', () => {
    const uaAll = require('@/i18n/locales/ua.json');
    const ua = uaAll.achievementsV2;
    const ru = require('@/i18n/locales/ru.json').achievementsV2;
    expect(ua.ranks.maitre.name).toBe('Майстер');
    expect(ua.rank_sheet.unlock_maitre_card).toBe('Нумерована картка Майстра');
    expect(uaAll.achievements.ranks['5']).toBe('Майстер');
    expect(JSON.stringify(uaAll)).not.toMatch(/Метр(?!ич)/);
    expect(ru.ranks.maitre.name).toBe('Мэтр');
  });

  it('rank sheet for Sous Chef: from Level 8, XP so far, weeks at pace', () => {
    const sousChef = RANKS.find((x) => x.key === 'sous_chef')!;
    const r = render(<RankDetailSheet rank={sousChef} progress={mariia} weeksAtPace={15} onClose={jest.fn()} />);
    expect(textOf(r, 'rank-sheet-eyebrow')).toBe('achievementsV2.rank_sheet.next:{"level":8}');
    expect(textOf(r, 'rank-sheet-title')).toBe('achievementsV2.ranks.sous_chef.name');
    expect(textOf(r, 'rank-sheet-xp')).toContain('achievementsV2.rank_sheet.xp:{"have":1340,"need":2800}');
    expect(textOf(r, 'rank-sheet')).toContain('achievementsV2.rank_sheet.weeks:{"count":15}');
    // Only the recipe unlock until the app icons and accessories exist; the ring colour still differs per rank.
    expect(textOf(r, 'rank-sheet')).toContain('achievementsV2.rank_sheet.unlock_holo_recipe');
    expect(textOf(r, 'rank-sheet')).not.toContain('achievementsV2.rank_sheet.unlock_app_icon');
    expect(textOf(r, 'rank-sheet')).not.toContain('achievementsV2.accessory.');
    expect(textOf(r, 'rank-sheet')).not.toContain('achievementsV2.rank_sheet.now');
  });

  it('badge sheet: savings in the user’s currency, locked shows progress and one action; secret hides the name', () => {
    const onAction = jest.fn();
    const r = render(<BadgeDetailSheet item={{ badge: badge('saved_50'), value: 32, target: 50, earned: false }} currency="EUR" onAction={onAction} onClose={jest.fn()} />);
    expect(textOf(r, 'badge-sheet-title')).toBe('achievementsV2.badges.saved.title:{"amount":"50€"}');
    expect(textOf(r, 'badge-sheet-body')).toBe('achievementsV2.badges.saved.how:{"amount":"50€"}');
    expect(textOf(r, 'badge-sheet-progress')).toBe('achievementsV2.progress.money:{"amount":"18€"}');
    tap(r, 'badge-sheet-action');
    expect(onAction).toHaveBeenCalledWith('insights');

    const gbp = render(<BadgeDetailSheet item={{ badge: badge('saved_100'), value: 100, target: 100, earned: true }} currency="GBP" onAction={jest.fn()} onClose={jest.fn()} />);
    expect(textOf(gbp, 'badge-sheet-title')).toBe('achievementsV2.badges.saved.title:{"amount":"£100"}');

    const s = render(<BadgeDetailSheet item={{ badge: badge('holos_favourite'), value: 0, target: 1, earned: false, hidden: true }} currency="EUR" onAction={jest.fn()} onClose={jest.fn()} />);
    expect(textOf(s, 'badge-sheet-title')).toBe('achievementsV2.secret.title');
    expect(textOf(s, 'badge-sheet-body')).toBe('achievementsV2.secret.body');
  });

  it('season card: Harvest Table until 30 Nov, 2 of 5, action, past seasons', () => {
    const onAction = jest.fn();
    const onPast = jest.fn();
    const r = render(<SeasonCard season={v2.season} pastSeasons={v2.pastSeasons} onAction={onAction} onPast={onPast} />);
    expect(textOf(r, 'season-title')).toBe('achievementsV2.seasons.harvest_table.title');
    expect(textOf(r, 'season-eyebrow')).toContain('achievementsV2.seasons.autumn');
    expect(textOf(r, 'season-progress')).toBe('achievementsV2.progress.recipes:{"value":2,"target":5,"count":5}');
    // Honest copy: the server counts recipes cooked in the window, so "Cook 5 recipes this autumn."
    expect(textOf(r, 'season-card')).toContain('achievementsV2.seasons.harvest_table.how:{"count":5}');
    tap(r, 'season-action');
    expect(onAction).toHaveBeenCalledWith('recipes');
    tap(r, 'season-past-summer_market');
    expect(onPast).toHaveBeenCalledWith(expect.objectContaining({ key: 'summer_market' }), true);
    // Spring was missed: no medal and no "missed" label.
    expect(has(r, 'season-past-spring_greens')).toBe(false);
    expect(textOf(r, 'season-card')).not.toContain('achievementsV2.season.missed');
  });

  it('season card: nothing from before the account, and no Past seasons block when nothing is left', () => {
    const both = [{ key: 'summer_market' as const, earned: true }, { key: 'spring_greens' as const, earned: true }];
    const r = render(<SeasonCard season={v2.season} pastSeasons={both} onAction={jest.fn()} onPast={jest.fn()} accountCreatedAt="2026-07-01T00:00:00Z" />);
    expect(has(r, 'season-past-summer_market')).toBe(true);
    expect(has(r, 'season-past-spring_greens')).toBe(false);
    const missed = render(<SeasonCard season={v2.season} pastSeasons={[{ key: 'summer_market', earned: false }]} onAction={jest.fn()} onPast={jest.fn()} />);
    expect(textOf(missed, 'season-card')).not.toContain('achievementsV2.season.past');
  });
});

describe('AchievementsScreen (00-new-achievements)', () => {
  it('summary line, three tabs, badge grid by family, ranks and season tabs', () => {
    act(() => useAchievementsV2.setState({ data: v2 }));
    const r = render(<AchievementsScreen />);
    expect(textOf(r, 'achievements-summary')).toContain('achievementsV2.screen.rank_line:{"rank":"achievementsV2.ranks.line_cook.name","level":5}');
    // Device streak is 0 here, so the Rhythm badges stay locked: 2 earned, 1 rare.
    expect(textOf(r, 'achievements-summary')).toContain('achievementsV2.screen.badges_of:{"earned":2,"total":21} · achievementsV2.screen.rare:{"count":1}');
    expect(has(r, 'achievements-badge-first_save')).toBe(true);
    expect(has(r, 'achievements-badge-honest_plate')).toBe(true); // premium sees Nutrition
    // No server evidence yet: not shown at all, not even locked.
    for (const k of ['under_budget', 'family_table', 'balanced_week']) expect(has(r, `achievements-badge-${k}`)).toBe(false);
    expect(textOf(r, 'achievements-badge-saved_50')).toContain('achievementsV2.badges.saved.title:{"amount":"50€"}');
    tap(r, 'achievements-tabs-ranks');
    expect(has(r, 'ranks-list-line_cook-current')).toBe(true);
    tap(r, 'achievements-tabs-season');
    expect(has(r, 'season-card')).toBe(true);
    tap(r, 'season-action');
    expect(mockNavigate.mock.calls.length + mockPopTo.mock.calls.length).toBe(1);
  });
});
