/**
 * Build the widget JSX for a launcher refresh. Returns both appearances so
 * the launcher follows the phone; when the app's Appearance is Light or Dark,
 * both are that one, so the widget matches the app regardless of the phone.
 */

import React from 'react';
import type { WidgetInfo, WidgetRepresentation } from 'react-native-android-widget';
import type {
  AppearanceSnapshot,
  FridgeSnapshot,
  KcalSnapshot,
  MealsSnapshot,
  ProfileSnapshot,
  ShoppingSnapshot,
  WeekSnapshot,
  TonightSnapshot,
} from '../types';
import { readSnapshot } from './read';
import { palette } from './theme';
import { FridgeCard, KcalCard, MealsCard, QuickAddCard, ShoppingCard, TodayCard, TonightCard, WeekCard } from './views';

export type WidgetBundle = {
  fridge: FridgeSnapshot | null;
  shopping: ShoppingSnapshot | null;
  kcal: KcalSnapshot | null;
  meals: MealsSnapshot | null;
  week: WeekSnapshot | null;
  profile: ProfileSnapshot | null;
  appearance?: AppearanceSnapshot | null;
  tonight?: TonightSnapshot | null;
};

export async function loadWidgetBundle(): Promise<WidgetBundle> {
  const [fridge, shopping, kcal, meals, week, profile, appearance, tonight] = await Promise.all([
    readSnapshot<FridgeSnapshot>('fridge'),
    readSnapshot<ShoppingSnapshot>('shopping'),
    readSnapshot<KcalSnapshot>('kcal'),
    readSnapshot<MealsSnapshot>('meals'),
    readSnapshot<WeekSnapshot>('week'),
    readSnapshot<ProfileSnapshot>('profile'),
    readSnapshot<AppearanceSnapshot>('appearance'),
    readSnapshot<TonightSnapshot>('tonight'),
  ]);
  return { fridge, shopping, kcal, meals, week, profile, appearance, tonight };
}

export function renderAndroidWidget(name: string, info: WidgetInfo, bundle: WidgetBundle): WidgetRepresentation {
  const width = info.width;
  const chosen = bundle.appearance?.appearance;
  if (chosen === 'light' || chosen === 'dark') {
    const one = renderOne(name, width, bundle, chosen);
    return { light: one, dark: one };
  }
  return {
    light: renderOne(name, width, bundle, 'light'),
    dark: renderOne(name, width, bundle, 'dark'),
  };
}

function renderOne(name: string, width: number, bundle: WidgetBundle, scheme: 'light' | 'dark') {
  const p = palette(scheme);
  switch (name) {
    case 'HoloFridge':
      return <FridgeCard snap={bundle.fridge} width={width} p={p} />;
    case 'HoloKcal':
      return <KcalCard snap={bundle.kcal} p={p} />;
    case 'HoloMeals':
      return <MealsCard snap={bundle.meals} p={p} />;
    case 'HoloShopping':
      return <ShoppingCard snap={bundle.shopping} width={width} p={p} />;
    case 'HoloWeek':
      return <WeekCard snap={bundle.week} p={p} />;
    case 'HoloQuickAdd':
      return <QuickAddCard snap={bundle.profile} width={width} p={p} />;
    case 'HoloTonight':
      return <TonightCard snap={bundle.tonight ?? null} p={p} />;
    case 'HoloToday':
    default:
      return <TodayCard fridge={bundle.fridge} kcal={bundle.kcal} meals={bundle.meals} profile={bundle.profile} p={p} />;
  }
}
