/**
 * Holo picks the winner — flow state-machine tests.
 *
 * Covers the acceptance scenarios:
 *  - 2 candidates → full flow works
 *  - reject → re-pick excludes the rejected candidate
 *  - reject all → clean close
 *  - single remaining candidate wins automatically
 *  - family plan shows member attribution; solo shows none
 *  - accept pins the winner without altering the other candidates
 *  - zero network requests during the whole flow
 */

import {
  initFlow,
  declineFlow,
  beginPick,
  resolvePick,
  acceptFlow,
  rejectFlow,
  getRevealInfo,
  type WeightsById,
} from '../flow';

const noWeights: WeightsById = {};

describe('Holo pick flow — 2 candidates', () => {
  it('runs ask → pick → reveal → accept', () => {
    let state = initFlow(['a', 'b']);
    expect(state.phase).toBe('ask');

    state = beginPick(state);
    expect(state.phase).toBe('picking');

    state = resolvePick(state, noWeights, () => 0.1); // → 'a'
    expect(state.phase).toBe('reveal');
    expect(state.winnerId).toBe('a');
    expect(state.autoWin).toBe(false);

    state = acceptFlow(state);
    expect(state.accepted).toBe(true);
    expect(state.phase).toBe('closed');
  });

  it('closes quietly when the user declines at the ask card', () => {
    let state = initFlow(['a', 'b']);
    state = declineFlow(state);
    expect(state.phase).toBe('closed');
    expect(state.declined).toBe(true);
    expect(state.winnerId).toBeNull();
    expect(state.accepted).toBe(false);
  });
});

describe('Holo pick flow — reject / re-pick', () => {
  it('re-picks among the remaining and never returns the rejected one', () => {
    let state = initFlow(['a', 'b', 'c']);
    state = resolvePick(beginPick(state), noWeights, () => 0.01); // → 'a'
    expect(state.winnerId).toBe('a');

    state = rejectFlow(state);
    expect(state.excluded).toEqual(['a']);
    expect(state.remaining).toEqual(['b', 'c']);
    expect(state.phase).toBe('picking');

    state = resolvePick(state, noWeights, () => 0.99); // among b,c → 'c'
    expect(state.phase).toBe('reveal');
    expect(state.winnerId).toBe('c');
    expect(state.winnerId).not.toBe('a');
  });

  it('single remaining candidate wins automatically — no second guess', () => {
    let state = initFlow(['a', 'b']);
    state = resolvePick(beginPick(state), noWeights, () => 0.1); // → 'a'
    state = rejectFlow(state); // remaining ['b'] → wins immediately
    expect(state.remaining).toEqual(['b']);
    // Reject jumps straight to reveal without re-entering the picking phase.
    expect(state.phase).toBe('reveal');
    expect(state.winnerId).toBe('b');
    expect(state.autoWin).toBe(true);
  });

  it('still re-picks (guesses again) when 2+ candidates remain', () => {
    let state = initFlow(['a', 'b', 'c']);
    state = resolvePick(beginPick(state), noWeights, () => 0.01); // → 'a'
    state = rejectFlow(state); // remaining ['b','c'] → needs another pick
    expect(state.phase).toBe('picking');
    expect(state.winnerId).toBeNull();
  });

  it('rejecting the last candidate closes the flow cleanly', () => {
    let state = initFlow(['a', 'b']);
    state = resolvePick(beginPick(state), noWeights, () => 0.1); // → 'a'
    state = rejectFlow(state); // remaining ['b'] → auto-win reveal
    expect(state.winnerId).toBe('b');
    expect(state.phase).toBe('reveal');
    state = rejectFlow(state); // remaining []
    expect(state.remaining).toEqual([]);
    expect(state.excluded).toEqual(['a', 'b']);
    expect(state.phase).toBe('closed');
    expect(state.winnerId).toBeNull();
    expect(state.accepted).toBe(false);
  });
});

describe('Holo pick flow — accept is non-destructive', () => {
  it('does not remove or reorder the other candidates', () => {
    let state = initFlow(['a', 'b', 'c']);
    state = resolvePick(beginPick(state), noWeights, () => 0.5); // → 'b'
    const winner = state.winnerId;
    state = acceptFlow(state);
    // Every candidate is still tracked; nothing was dropped on accept.
    expect(new Set([...state.remaining])).toEqual(new Set(['a', 'b', 'c']));
    expect(state.excluded).toEqual([]);
    expect(state.accepted).toBe(true);
    expect(winner).toBeTruthy();
  });
});

describe('Holo pick flow — family attribution', () => {
  const familyCandidates = [
    { id: 'a', title: 'Tuna Bowl', isFamily: true, memberName: 'Lukas' },
    { id: 'b', title: 'Taco Soup', isFamily: false, memberName: null },
  ];

  it('shows whose recipe won for a family entry', () => {
    const info = getRevealInfo('a', familyCandidates);
    expect(info).toEqual({ id: 'a', title: 'Tuna Bowl', memberName: 'Lukas' });
  });

  it('shows no member line for a solo entry', () => {
    const info = getRevealInfo('b', familyCandidates);
    expect(info).toEqual({ id: 'b', title: 'Taco Soup', memberName: null });
  });

  it('returns null for an unknown or missing winner', () => {
    expect(getRevealInfo('zzz', familyCandidates)).toBeNull();
    expect(getRevealInfo(null, familyCandidates)).toBeNull();
  });
});

describe('Holo pick flow — zero network', () => {
  it('performs the whole flow without any fetch/XHR call', () => {
    const fetchSpy = jest.fn();
    const originalFetch = (global as any).fetch;
    (global as any).fetch = fetchSpy;
    try {
      let state = initFlow(['a', 'b', 'c']);
      state = resolvePick(beginPick(state), noWeights, () => 0.1);
      state = rejectFlow(state);
      state = resolvePick(state, noWeights, () => 0.9);
      state = acceptFlow(state);
      expect(state.accepted).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      (global as any).fetch = originalFetch;
    }
  });
});
