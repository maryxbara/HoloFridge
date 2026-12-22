import type { TransactionEvent } from '@sentry/react-native';
import { correctDisplaySpanSkew, spanClockSkewSeconds } from '../sentryClockSkew';

// Recipes, build 135: started 28 Oct 11:40:05, the native end landed 20h45m43s later.
const START = 1793187605.64006;
const SKEW = 74743.0;

function span(op: string, start: number, end: number, status = 'ok') {
  return { op, start_timestamp: start, timestamp: end, status, span_id: op, trace_id: 't', data: {} };
}

function navigation(ttidEnd: number, otherEnd = START + 0.2): TransactionEvent {
  return {
    type: 'transaction',
    transaction: 'Recipes',
    start_timestamp: START,
    timestamp: ttidEnd,
    contexts: { trace: { span_id: 'root', trace_id: 't', op: 'navigation' } },
    spans: [
      span('navigation.processing', START, otherEnd),
      span('ui.load.initial_display', START, ttidEnd, 'deadline_exceeded'),
    ],
    measurements: { time_to_initial_display: { value: (ttidEnd - START) * 1000, unit: 'millisecond' } },
  };
}

describe('spanClockSkewSeconds', () => {
  it('is how far the performance clock lags the wall clock', () => {
    expect(spanClockSkewSeconds({ now: () => 5_000, timeOrigin: 1_000_000 }, 1_000_000 + 5_000 + 74_743_000)).toBeCloseTo(74_743);
  });

  it('is 0 without a performance clock, which is when the SDK falls back to Date', () => {
    expect(spanClockSkewSeconds(undefined, 123)).toBe(0);
    expect(spanClockSkewSeconds({ now: () => 1 }, 123)).toBe(0);
  });
});

describe('correctDisplaySpanSkew', () => {
  it('brings an hours-long screen load back to its real length', () => {
    const event = correctDisplaySpanSkew(navigation(START + SKEW + 0.98), SKEW);
    const ttid = event.spans!.find((s) => s.op === 'ui.load.initial_display')!;
    expect(ttid.timestamp! - ttid.start_timestamp).toBeCloseTo(0.98);
    expect(ttid.status).toBe('ok');
    expect(event.measurements!.time_to_initial_display.value).toBeCloseTo(980);
    expect(event.timestamp! - event.start_timestamp!).toBeCloseTo(0.98);
  });

  it('keeps the transaction end at a later child span', () => {
    const event = correctDisplaySpanSkew(navigation(START + SKEW + 0.3, START + 0.9), SKEW);
    expect(event.timestamp! - event.start_timestamp!).toBeCloseTo(0.9);
  });

  it('drops a screen load that would end before it started', () => {
    const event = correctDisplaySpanSkew(navigation(START + 10), SKEW);
    expect(event.spans!.some((s) => s.op === 'ui.load.initial_display')).toBe(false);
    expect(event.measurements!.time_to_initial_display).toBeUndefined();
  });

  it('leaves events alone when the clocks agree', () => {
    const event = navigation(START + 0.98);
    expect(correctDisplaySpanSkew(event, 0.2)).toEqual(navigation(START + 0.98));
  });

  it('leaves transactions without a screen load alone', () => {
    const event = navigation(START + 0.5);
    event.spans = event.spans!.filter((s) => s.op !== 'ui.load.initial_display');
    const before = JSON.parse(JSON.stringify(event));
    expect(correctDisplaySpanSkew(event, SKEW)).toEqual(before);
  });
});
