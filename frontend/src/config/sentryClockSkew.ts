/**
 * Screen-load spans start on the SDK's span clock (performance.timeOrigin +
 * performance.now()) but end on the native wall clock. performance.now() stops
 * while the phone sleeps, so after a night with Holo left open every screen load
 * read as hours long in Sentry and dragged its navigation transaction with it.
 */

import type { TransactionEvent } from '@sentry/react-native';

const DISPLAY_MEASUREMENTS: Record<string, string> = {
  'ui.load.initial_display': 'time_to_initial_display',
  'ui.load.full_display': 'time_to_full_display',
};

/** Below this the two clocks agree to within frame jitter. */
const MIN_SKEW_SECONDS = 1;

/** The SDK's own deadline for a screen load. */
const DISPLAY_DEADLINE_SECONDS = 30;

interface PerformanceClock {
  now?: () => number;
  timeOrigin?: number;
}

/** Seconds the SDK's span clock runs behind the wall clock; 0 without a performance clock. */
export function spanClockSkewSeconds(
  perf: PerformanceClock | undefined = (globalThis as { performance?: PerformanceClock }).performance,
  wallNowMs: number = Date.now(),
): number {
  if (!perf?.now || !perf.timeOrigin) return 0;
  return (wallNowMs - (perf.timeOrigin + perf.now())) / 1000;
}

/**
 * Moves screen-load span ends back onto the span clock. A span that would then
 * end before it started (the phone slept mid-navigation) is dropped together
 * with its measurement.
 */
export function correctDisplaySpanSkew(event: TransactionEvent, skewSeconds: number): TransactionEvent {
  if (!(skewSeconds >= MIN_SKEW_SECONDS) || !event.spans?.length) return event;
  if (!event.spans.some((span) => span.op && DISPLAY_MEASUREMENTS[span.op])) return event;

  const spans: NonNullable<TransactionEvent['spans']> = [];
  for (const span of event.spans) {
    const measurement = span.op ? DISPLAY_MEASUREMENTS[span.op] : undefined;
    if (!measurement || span.timestamp == null) {
      spans.push(span);
      continue;
    }
    const end = span.timestamp - skewSeconds;
    if (end < span.start_timestamp) {
      if (event.measurements) delete event.measurements[measurement];
      continue;
    }
    const seconds = end - span.start_timestamp;
    span.timestamp = end;
    if (span.status === 'ok' || span.status === 'deadline_exceeded') {
      span.status = seconds > DISPLAY_DEADLINE_SECONDS ? 'deadline_exceeded' : 'ok';
    }
    if (event.measurements?.[measurement]) {
      event.measurements[measurement] = { value: seconds * 1000, unit: 'millisecond' };
    }
    spans.push(span);
  }
  event.spans = spans;

  // The SDK stretched the transaction to the latest screen-load end; an idle
  // transaction otherwise ends with its latest child.
  if (event.start_timestamp != null) {
    event.timestamp = spans.reduce(
      (latest, span) => Math.max(latest, span.timestamp ?? latest),
      event.start_timestamp,
    );
  }
  return event;
}
