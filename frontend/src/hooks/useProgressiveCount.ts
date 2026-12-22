import { useEffect, useState } from 'react';

/**
 * How many of `total` blocks to render: one on the first frame, then one more
 * each time the JS thread is idle, until all are shown. For long non-virtualized
 * lists whose full first commit blocks the main thread; the final render is the
 * same as rendering everything at once.
 */
export function useProgressiveCount(total: number): number {
  const [count, setCount] = useState(1);

  useEffect(() => {
    if (count >= total) return;
    const idleId = requestIdleCallback(() => setCount((c) => c + 1));
    return () => cancelIdleCallback(idleId);
  }, [count, total]);

  return Math.min(count, total);
}
