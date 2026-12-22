/**
 * Freezes a tab while another tab is selected, so it stops re-rendering on
 * every store change made elsewhere.
 *
 * Not the navigator's `freezeOnBlur`: that freezes in the same render that
 * hides the tab, so the tab never renders its blur. Its `useIsFocused` stays
 * true, focus-gated timers and polling keep running while hidden, and the
 * refresh on return never fires. Here the freeze waits a frame, by which point
 * the tab has rendered its blur and stopped that work.
 *
 * Keyed on the tab navigator's own selection: a tab under a pushed stack
 * screen is still the selected tab and keeps running underneath the card.
 */

import React from 'react';
import { Freeze } from 'react-freeze';
import { useNavigationState, useRoute } from '@react-navigation/native';

export function FreezeHiddenTab({ children }: { children: React.ReactNode }) {
  const route = useRoute();
  const selected = useNavigationState((state) => state.routes[state.index]?.key === route.key);
  const [blurRendered, setBlurRendered] = React.useState(false);

  React.useEffect(() => {
    if (selected) {
      setBlurRendered(false);
      return;
    }
    const frame = requestAnimationFrame(() => setBlurRendered(true));
    return () => cancelAnimationFrame(frame);
  }, [selected]);

  return <Freeze freeze={!selected && blurRendered}>{children}</Freeze>;
}
