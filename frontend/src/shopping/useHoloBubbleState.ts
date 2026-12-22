/**
 * Seen / dismissed marks for the Holo bubbles, kept on the device only
 * (AsyncStorage, one key per account and page). No server state.
 *
 * `scope` picks the page: the Shopping List (default, key unchanged) or the
 * fridge page (10 Oct), each with its own daily bubble.
 */

import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { EMPTY_BUBBLE_STATE, parseBubbleState, type BubbleState } from './redesign';

export type BubbleScope = 'shopping' | 'inventory';

const storageKey = (userId: string | null, scope: BubbleScope) => `${scope}_holo_bubbles_v1_${userId ?? 'guest'}`;

export function useHoloBubbleState(userId: string | null, scope: BubbleScope = 'shopping') {
  const key = storageKey(userId, scope);
  const [state, setState] = useState<BubbleState>(EMPTY_BUBBLE_STATE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoaded(false);
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!alive) return;
        setState(parseBubbleState(raw));
        setLoaded(true);
      })
      .catch(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [key]);

  const update = useCallback(
    (fn: (prev: BubbleState) => BubbleState) => {
      setState((prev) => {
        const next = fn(prev);
        AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => undefined);
        return next;
      });
    },
    [key],
  );

  return { state, loaded, update };
}
