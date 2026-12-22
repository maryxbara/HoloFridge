/**
 * A collection cover that never stays black (24 Nov 2026, Mariia: "Друзі вдома",
 * "День народження", "Аерогриль" showed empty tiles). Tries, in order: the
 * collection's own Flow cover, then each candidate recipe photo, then a calm
 * ivory placeholder (never Holo art, 25 Nov 2026) — moving on whenever a file is missing.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { resolveImageUrl } from '@/services/api';
import { NoPhoto } from './NoPhoto';

export function CollectionCover({ own, candidates, seed }: { own: string | null; candidates: string[]; seed: string }) {
  const chain = useMemo(() => [own, ...candidates.map((u) => resolveImageUrl(u))].filter(Boolean) as string[], [own, candidates]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [chain]);
  if (i >= chain.length) return <NoPhoto size={34} />;
  const source = { uri: chain[i] };
  return (
    <Image
      source={source}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      transition={250}
      cachePolicy="memory-disk"
      recyclingKey={`${seed}-${i}`}
      onError={() => setI((n) => n + 1)}
      accessibilityIgnoresInvertColors
    />
  );
}

/** Cover candidates per collection: photos no other collection already leads with, then the rest. */
export function pickCovers<K extends string>(all: readonly (readonly [K, readonly { image_url: string | null }[]])[]): Partial<Record<K, { uris: string[]; count: number }>> {
  const out: Partial<Record<K, { uris: string[]; count: number }>> = {};
  const used = new Set<string>();
  for (const [k, rows] of all) {
    if (!rows.length) continue;
    const urls = rows.map((r) => r.image_url).filter(Boolean) as string[];
    const fresh = urls.filter((u) => !used.has(u));
    const ordered = [...fresh, ...urls.filter((u) => used.has(u))].slice(0, 6);
    if (fresh[0]) used.add(fresh[0]);
    out[k] = { uris: ordered, count: rows.length };
  }
  return out;
}
