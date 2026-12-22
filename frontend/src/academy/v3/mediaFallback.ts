/**
 * Media fallback for V3 lessons: when a cover or video fails to load, hide it
 * rather than showing a broken box. Log once to Sentry as a breadcrumb.
 */

import { useCallback, useState } from 'react';
import * as Sentry from '@sentry/react-native';

const logged = new Set<string>();

function logOnce(kind: 'cover' | 'video', uri: string): void {
  const key = `${kind}:${uri}`;
  if (logged.has(key)) return;
  logged.add(key);
  Sentry.addBreadcrumb({
    category: 'academy',
    message: `v3_media_missing_${kind}`,
    level: 'warning',
    data: { uri },
  });
}

/** Returns [show, onError]: show is true until onError fires, then false. */
export function useCoverFallback(uri: string | null): [boolean, () => void] {
  const [show, setShow] = useState(true);
  const onError = useCallback(() => {
    if (uri) logOnce('cover', uri);
    setShow(false);
  }, [uri]);
  return [show && Boolean(uri), onError];
}

/** Returns [show, onError]: show is true until onError fires, then false. */
export function useVideoFallback(uri: string | null): [boolean, () => void] {
  const [show, setShow] = useState(true);
  const onError = useCallback(() => {
    if (uri) logOnce('video', uri);
    setShow(false);
  }, [uri]);
  return [show && Boolean(uri), onError];
}
