/**
 * The gate that App Review 5.1.1(iv) rejected build 104 over.
 *
 * The properties that matter are all invisible on a simulator where the tester
 * already granted the permission: an unanswered status must reach the OS without
 * anything being tapped first; only a permission the OS will no longer ask about
 * may be reported as unavailable; and no combination of answers may leave the
 * caller waiting forever, because a spinner with no exit is a worse dead end
 * than the card that was rejected.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

import { useSystemPermission, type PermissionGate, type PermissionLike } from '../useSystemPermission';

const GRANTED: PermissionLike = { status: 'granted', granted: true, canAskAgain: false };
const UNDETERMINED: PermissionLike = { status: 'undetermined', granted: false, canAskAgain: true };
/** iOS after the one prompt it allows, and the only state that may show UI. */
const BLOCKED: PermissionLike = { status: 'denied', granted: false, canAskAgain: false };
/** Android after a single dismissal — the OS will still ask again. */
const DISMISSED: PermissionLike = { status: 'denied', granted: false, canAskAgain: true };
/** Screen Time / MDM, which iOS reports as an unaskable denial. */
const RESTRICTED: PermissionLike = { status: 'restricted', granted: false, canAskAgain: false };

type Options = { enabled?: boolean };

/**
 * Renders the hook and reports what it returned, plus every call it made to the
 * OS. `permission` is re-set the way `useCameraPermissions` does it: a new object
 * for every answer, which is what makes an unguarded effect loop.
 */
async function mount(initial: PermissionLike | null, options?: Options) {
  const request = jest.fn(async () => UNDETERMINED);
  const gates: PermissionGate[] = [];

  let setPermission!: (next: PermissionLike | null) => void;

  const Probe: React.FC<{ options?: Options }> = ({ options: opts }) => {
    const [permission, setState] = React.useState(initial);
    setPermission = setState;
    gates.push(useSystemPermission(permission, request, opts));
    return null;
  };

  let tree!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = TestRenderer.create(<Probe options={options} />);
  });

  return {
    request,
    /** What the hook reports right now. */
    gate: () => gates[gates.length - 1],
    /** Every value it has reported, in order — used to catch a flash. */
    history: () => [...gates],
    /** The OS answering, which is also how `useCameraPermissions` re-renders. */
    answer: async (next: PermissionLike | null) => {
      await act(async () => {
        setPermission(next === null ? null : { ...next });
      });
    },
    setOptions: async (opts?: Options) => {
      await act(async () => {
        tree.update(<Probe options={opts} />);
      });
    },
  };
}

describe('asking the OS', () => {
  it('asks the moment the status is undetermined, with nothing tapped first', async () => {
    const { request } = await mount(UNDETERMINED);

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('reports pending while it asks, so the caller shows loading and not a card', async () => {
    const { history } = await mount(UNDETERMINED);

    expect(history().every((gate) => gate === 'pending')).toBe(true);
  });

  it('asks nothing while the stored status is still being read', async () => {
    const { request, gate } = await mount(null);

    expect(request).not.toHaveBeenCalled();
    expect(gate()).toBe('pending');
  });

  it('asks as soon as the status arrives', async () => {
    const { request, answer } = await mount(null);
    expect(request).not.toHaveBeenCalled();

    await answer(UNDETERMINED);

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('never asks for a permission the OS will not prompt for again', async () => {
    for (const settled of [GRANTED, BLOCKED, RESTRICTED]) {
      expect((await mount(settled)).request).not.toHaveBeenCalled();
    }
  });

  it('asks once and only once per opening, however many answers the OS reports', async () => {
    const { request, answer } = await mount(UNDETERMINED);

    // The dialog resolving, then a re-read: each is a fresh object, and on
    // Android a dismissal leaves the status askable. Re-asking on either would
    // reopen the system dialog in a loop.
    await answer(DISMISSED);
    await answer(UNDETERMINED);

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does not ask while the feature is closed, so the prompt waits for the feature', async () => {
    const { request, gate } = await mount(UNDETERMINED, { enabled: false });

    expect(request).not.toHaveBeenCalled();
    expect(gate()).toBe('pending');
  });

  it('asks as soon as the feature opens', async () => {
    const probe = await mount(UNDETERMINED, { enabled: false });
    expect(probe.request).not.toHaveBeenCalled();

    await probe.setOptions({ enabled: true });

    expect(probe.request).toHaveBeenCalledTimes(1);
  });

  it('survives a request the OS never answered, leaving the status to be asked again', async () => {
    const request = jest.fn(async () => {
      throw new Error('no native module');
    });
    let gate: PermissionGate | undefined;

    const Probe = () => {
      gate = useSystemPermission(UNDETERMINED, request);
      return null;
    };

    await act(async () => {
      TestRenderer.create(<Probe />);
    });

    expect(request).toHaveBeenCalledTimes(1);
    expect(gate).toBe('pending');
  });
});

describe('what the caller is allowed to render', () => {
  it('grants a granted permission', async () => {
    expect((await mount(GRANTED)).gate()).toBe('granted');
  });

  it('blocks only once the OS will not ask again', async () => {
    expect((await mount(BLOCKED)).gate()).toBe('blocked');
    expect((await mount(RESTRICTED)).gate()).toBe('blocked');
  });

  it('never reports blocked before the OS has been asked', async () => {
    const { history, answer } = await mount(UNDETERMINED);

    await answer(GRANTED);

    // A single 'blocked' anywhere in here is a card flashing in front of the
    // system dialog — exactly what was rejected.
    expect(history()).not.toContain('blocked');
    expect(history().pop()).toBe('granted');
  });

  it('goes pending then blocked when the user declines on iOS, never blocked first', async () => {
    const { history, answer } = await mount(UNDETERMINED);

    await answer(BLOCKED);

    expect(history()[0]).toBe('pending');
    expect(history().pop()).toBe('blocked');
  });
});

/**
 * The case that has no equivalent on iOS and so is the one that rots: Android
 * leaves `canAskAgain` true after a first dismissal, which is neither something
 * to explain nor something Settings can fix.
 */
describe('a decline the OS will ask about again', () => {
  it('reports denied rather than waiting forever on an answer already given', async () => {
    const { gate, answer } = await mount(UNDETERMINED);

    await answer(DISMISSED);

    expect(gate()).toBe('denied');
  });

  it('never reports blocked, so no card offers Settings for a permission still askable', async () => {
    const { history, answer } = await mount(UNDETERMINED);

    await answer(DISMISSED);

    expect(history()).not.toContain('blocked');
  });

  it('waits for the answer before reporting one, so the feature is not closed under the dialog', async () => {
    const { history } = await mount(UNDETERMINED);

    // The dialog is up: the status is still undetermined and no answer exists.
    expect(history()).not.toContain('denied');
  });

  it('asks again the next time the feature is opened', async () => {
    const probe = await mount(UNDETERMINED);
    await probe.answer(DISMISSED);
    expect(probe.gate()).toBe('denied');

    // The caller closed the feature; the user comes back and taps it again.
    await probe.setOptions({ enabled: false });
    await probe.setOptions({ enabled: true });

    expect(probe.request).toHaveBeenCalledTimes(2);
  });

  it('leaves no state where the caller is stuck with nothing to show', async () => {
    for (const settled of [GRANTED, BLOCKED, DISMISSED, RESTRICTED]) {
      const { gate, answer } = await mount(UNDETERMINED);

      await answer(settled);

      expect(gate()).not.toBe('pending');
    }
  });
});
