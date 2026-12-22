/**
 * The three tiles of each Analytics area, from the computed numbers. The
 * widget, the page and the details pages all draw these, so a figure reads the
 * same on every surface. An area with nothing recorded shows "—" in every
 * tile (and one quiet line beside it), never "0 used" next to "€10 saved".
 */

import type { AnalyticsArea, AreaNumbers } from './summary';
import type { Tile } from './AnalyticsParts';

export const DASH = '—';

export interface TileFormat {
  money: (base: number | null) => string;
  saved: (estimateBase: number | null, rescues: AreaNumbers['fridge']['rescues']) => string;
  count: (n: number | null) => string;
  kcal: (n: number) => string;
}

type T = (key: string, opts?: Record<string, unknown>) => string;

export function areaHasData(area: AnalyticsArea, n: AreaNumbers): boolean {
  switch (area) {
    case 'fridge':
      return n.fridge.used + n.fridge.wasted > 0;
    case 'kcal':
      return n.kcal.status === 'ready' && n.kcal.loggedDays > 0;
    case 'shopping':
      return n.shopping.bought > 0;
    case 'recipes':
      return n.recipes.cooked > 0;
  }
}

export function areaTiles(area: AnalyticsArea, n: AreaNumbers, fmt: TileFormat, t: T): Tile[] {
  const has = areaHasData(area, n);
  const v = (value: string) => (has ? value : DASH);
  const label = (k: string) => t(`analytics.tiles.${area}.${k}`);
  switch (area) {
    case 'fridge':
      return [
        { key: 'used', label: label('used'), value: v(fmt.count(n.fridge.used)) },
        { key: 'wasted', label: label('wasted'), value: v(fmt.count(n.fridge.wasted)), tone: 'wasted' },
        { key: 'saved', label: label('saved'), value: v(fmt.saved(n.fridge.estimateBase, n.fridge.rescues)), tone: 'saved' },
      ];
    case 'kcal': {
      const k = n.kcal.status === 'ready' ? n.kcal : null;
      return [
        { key: 'average', label: label('average'), value: v(k?.average != null ? fmt.kcal(k.average) : DASH) },
        { key: 'target', label: label('target'), value: k?.target ? fmt.kcal(k.target) : DASH },
        { key: 'onTrack', label: label('onTrack'), value: v(k && k.target ? `${k.daysOnTrack}/${k.loggedDays}` : DASH) },
      ];
    }
    case 'shopping':
      return [
        { key: 'bought', label: label('bought'), value: v(fmt.count(n.shopping.bought)) },
        { key: 'fromList', label: label('fromList'), value: v(fmt.count(n.shopping.fromList)) },
        { key: 'spent', label: label('spent'), value: v(fmt.money(n.shopping.spentBase)) },
      ];
    case 'recipes':
      return [
        { key: 'cooked', label: label('cooked'), value: v(fmt.count(n.recipes.cooked)) },
        { key: 'servings', label: label('servings'), value: v(fmt.count(n.recipes.servings)) },
        { key: 'fromFridge', label: label('fromFridge'), value: v(fmt.count(n.recipes.fromFridge)) },
      ];
  }
}
