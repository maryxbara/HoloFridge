/**
 * Development builds only: `<dev server>/--/dev/<Screen>?p=<JSON params>`
 * pushes that screen over the current one (a fresh copy, even of the same screen), so a screen can be opened from the
 * terminal (`xcrun simctl openurl booted …`) for a screenshot; `Lang` switches
 * the app's language for the same purpose. Not mounted in a release build.
 */

import { Linking } from 'react-native';
import { StackActions } from '@react-navigation/native';
import { navigationRef, whenInApp } from './navigationRef';

const DEV_LINK = /\/--\/dev\/([A-Za-z0-9]+)(?:\?p=(.*))?$/;

export function parseDevLink(url: string): { screen: string; params?: unknown } | null {
  const m = DEV_LINK.exec(url);
  if (!m) return null;
  try {
    return { screen: m[1], params: m[2] ? JSON.parse(decodeURIComponent(m[2])) : undefined };
  } catch {
    return null;
  }
}

export function setupDevLinks(): () => void {
  if (!__DEV__) return () => undefined;
  const open = (url: string | null) => {
    const link = url ? parseDevLink(url) : null;
    // `/--/dev/Lang?p="ua"` switches the app's language instead of opening a screen.
    if (link?.screen === 'Lang' && typeof link.params === 'string') return void require('@/i18n').default.changeLanguage(link.params);
    if (link) whenInApp(() => navigationRef.isReady() && navigationRef.dispatch(StackActions.push(link.screen, link.params as object | undefined)));
  };
  // Expo Go may relaunch the app with the link instead of sending it.
  Linking.getInitialURL()
    .then(open)
    .catch(() => undefined);
  const sub = Linking.addEventListener('url', ({ url }) => open(url));
  return () => sub.remove();
}
