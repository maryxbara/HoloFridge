/**
 * The film layer (14 Dec 2026, Mariia: "still can't tap to watch a short film").
 * A film used its own native window (Modal). iOS shows one window at a time, so while any
 * other window was still up — a sheet, the monthly survey, a check-in closing — the film
 * was asked for and never appeared. Films now draw in one full-screen layer at the top of
 * the app (App.tsx), above every screen, with no window to wait for. Without the host
 * (tests, or before the app has mounted it) the film falls back to its Modal.
 */

import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { create } from 'zustand';

interface FilmLayerState {
  hosted: number;
  node: React.ReactNode | null;
}

export const useFilmLayer = create<FilmLayerState>(() => ({ hosted: 0, node: null }));

/**
 * 14 Dec 2026 (Mariia: "opening a video should close what was open before"): a film starts
 * and every open sheet that listens closes, so nothing stays over the film.
 */
const filmOpenListeners = new Set<() => void>();
export function onFilmOpen(listener: () => void): () => void {
  filmOpenListeners.add(listener);
  return () => {
    filmOpenListeners.delete(listener);
  };
}
export function announceFilmOpen(): void {
  for (const l of [...filmOpenListeners]) {
    try {
      l();
    } catch {
      // A sheet that fails to close must not stop the film.
    }
  }
}

/** Mounted once, last, in App.tsx: draws the film on top of everything. */
export function FilmLayerHost() {
  const node = useFilmLayer((s) => s.node);
  useLayoutEffect(() => {
    useFilmLayer.setState((s) => ({ hosted: s.hosted + 1 }));
    return () => useFilmLayer.setState((s) => ({ hosted: Math.max(0, s.hosted - 1), node: null }));
  }, []);
  const on = !!node;
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (on) {
      fade.setValue(0);
      Animated.timing(fade, { toValue: 1, duration: 280, useNativeDriver: true }).start();
    }
  }, [on, fade]);
  if (!node) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { opacity: fade }]} testID="film-layer">
      {node}
    </Animated.View>
  );
}

/** Puts `children` in the film layer while mounted; renders nothing in place. */
export function FilmLayerPortal({ children }: { children: React.ReactNode }) {
  useLayoutEffect(() => {
    useFilmLayer.setState({ node: children });
  });
  useLayoutEffect(() => () => useFilmLayer.setState({ node: null }), []);
  return null;
}

const styles = StyleSheet.create({
  layer: { zIndex: 10000, elevation: 10000 },
});
