/**
 * `holo-fridge://` links: a recipe (`recipe/<id>`) and the pages the phone Home
 * Screen widgets open. The scheme is the one registered in app.config.ts.
 *
 * Links are opened here, not by the navigator's `linking` prop: that one builds
 * the first screen from the URL, so a widget that cold-started the app landed on
 * its page with nothing underneath, past language, consent, onboarding and
 * sign-in. Like a notification tap, a link now waits until the tabs are on
 * screen (navigationRef.whenInApp) and opens over Main.
 *
 * Only recipe and widget links are routed. The same scheme carries
 * `auth/callback` and `auth/reset`, which LoginScreen listens for and consumes
 * itself; two owners for one URL would break the auth flow.
 */

import { Linking } from 'react-native';
import { getStateFromPath } from '@react-navigation/native';
import { LINKING_CONFIG } from './linkingConfig';
import { navigate, popTo, whenInApp } from './navigationRef';
import type { RootStackParamList } from './types';

const RECIPE_LINK = /^holo-fridge:\/\/recipe\//i;
/** Holo upgrade S12: the links the phone Home Screen widgets open (B5.15, widgets/phone/types.ts). */
const WIDGET_LINK = /^holo-fridge:\/\/(inventory|shopping|kcal|pricing|scan|meal-plan|analytics|cook-now|quick-fridge)\/?$/i;

export const routable = (url: string) => RECIPE_LINK.test(url) || WIDGET_LINK.test(url);

export type LinkNav = {
  navigate: (screen: string, params?: any) => void;
  popTo: (screen: string, params?: any) => void;
};

/** Opens a routable link: a tab through Main with popTo, any other page over the current screen. */
export function openLink(url: string, nav: LinkNav) {
  const state = getStateFromPath(url.replace(/^holo-fridge:\/\//i, ''), LINKING_CONFIG as Parameters<typeof getStateFromPath>[1]);
  const route = state?.routes[0];
  if (!route) return;
  if (route.name === 'Main') {
    const tab = route.state?.routes[0];
    nav.popTo('Main', tab ? { screen: tab.name, params: tab.params } : undefined);
  } else {
    nav.navigate(route.name, route.params);
  }
}

const rootNav: LinkNav = {
  navigate: (screen, params) => navigate(screen as keyof RootStackParamList, params),
  popTo: (screen, params) => popTo(screen as keyof RootStackParamList, params),
};

/** Queues a routable link until the tabs are on screen; anything else is left alone. */
export function deliverLink(url: string | null | undefined, nav: LinkNav = rootNav) {
  if (url && routable(url)) whenInApp(() => openLink(url, nav));
}

let launchUrlRead = false;

/** The link that launched the app, then every link that arrives while it runs. */
export function setupDeepLinks(): () => void {
  if (!launchUrlRead) {
    launchUrlRead = true;
    Linking.getInitialURL()
      .then((url) => deliverLink(url))
      .catch(() => {});
  }
  const sub = Linking.addEventListener('url', ({ url }) => deliverLink(url));
  return () => sub.remove();
}
