import { useEffect, useRef, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useDeleteItemsStore } from '@/store/useDeleteItemsStore';

const DEFAULT_DISMISS_MS = 4500;

/**
 * Temporary delete / undo snackbar: auto-hide after a few seconds, reset timer when
 * new deletions arrive, clear on screen blur (no persistence).
 */
export function useDeleteUndoAutoDismiss(dismissMs: number = DEFAULT_DISMISS_MS): void {
  const lastDeletedItems = useDeleteItemsStore((s) => s.lastDeletedItems);
  const clearLastDeletedItems = useDeleteItemsStore((s) => s.clearLastDeletedItems);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        clearTimer();
        clearLastDeletedItems();
      };
    }, [clearTimer, clearLastDeletedItems]),
  );

  useEffect(() => {
    if (lastDeletedItems.length === 0) {
      clearTimer();
      return;
    }
    clearTimer();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      clearLastDeletedItems();
    }, dismissMs);
    return clearTimer;
  }, [lastDeletedItems, clearLastDeletedItems, dismissMs, clearTimer]);
}
