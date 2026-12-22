/**
 * The permission gate, in the shape App Review 5.1.1(iv) requires.
 *
 * Build 104 was rejected for a card that stood in front of the camera prompt
 * with a Cancel that skipped it. The rule this encodes: opening a feature leads
 * to the system dialog and to nothing else. So the gate asks the moment it is
 * enabled and there is anything left to ask, and reports `pending` while it
 * waits — the caller shows its own loading state, never an explainer, and never
 * a button that has to be tapped before the OS is allowed to ask.
 *
 * The two ways of saying no are kept apart, because they want opposite things:
 *
 * - `denied` — the user declined but the OS will still prompt (Android's first
 *   dismissal). Nothing to explain and nothing to fix in Settings, so the caller
 *   closes the feature; opening it again asks again, which is allowed.
 * - `blocked` — `canAskAgain === false`, where iOS lands after its single prompt
 *   and where it reports Screen Time restrictions. Asking is now a no-op, so
 *   this is the only state that may show `PermissionDenied`.
 */

import { useEffect, useRef, useState } from 'react';

/** The fields every `expo-*` permission response shares. */
export interface PermissionLike {
  /** 'granted' | 'undetermined' | 'denied'. iOS folds `restricted` into denied. */
  status: string;
  granted: boolean;
  canAskAgain: boolean;
}

export type PermissionGate = 'pending' | 'granted' | 'denied' | 'blocked';

interface Options {
  /**
   * Whether the feature needing the permission is actually open. Ask as late as
   * possible: a screen that only *contains* a camera button must pass `false`
   * until the button is pressed, or the prompt arrives before the feature does.
   *
   * While `false` the gate reports `pending` and asks for nothing, so callers
   * that disable it (web, a closed viewfinder) must render their own UI for
   * that case before consulting the gate. Going `false` and back to `true` is a
   * fresh opening of the feature, and asks again if there is anything to ask.
   */
  enabled?: boolean;
}

/**
 * @param permission The permission response, or null while it is being read.
 * @param request The matching `request*PermissionsAsync`, called on the caller's
 *   behalf as soon as the feature opens.
 */
export function useSystemPermission(
  permission: PermissionLike | null | undefined,
  request: () => Promise<PermissionLike>,
  { enabled = true }: Options = {}
): PermissionGate {
  /** 'idle' → about to ask · 'asking' → dialog is up · 'answered' → the user chose. */
  const [phase, setPhase] = useState<'idle' | 'asking' | 'answered'>('idle');

  // One request per opening. Every OS answer produces a fresh `permission`
  // object, so without this the effect would reopen the dialog in a loop on the
  // platforms where a first denial leaves `canAskAgain` true.
  const asked = useRef(false);

  const askable = !!permission && !permission.granted && permission.canAskAgain;

  useEffect(() => {
    if (enabled) return;
    // The feature closed; the next opening is entitled to its own prompt.
    asked.current = false;
    setPhase('idle');
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !askable || asked.current) return;
    asked.current = true;
    setPhase('asking');
    request()
      .catch(() => {
        // Nothing to show for a request that never reached the OS: the stored
        // status is untouched, so the next opening asks again. Surfacing an
        // error here would be the pre-prompt in another coat.
      })
      .finally(() => setPhase('answered'));
  }, [enabled, askable, request]);

  if (!enabled || !permission) return 'pending';
  if (permission.granted) return 'granted';
  // Nothing left to ask, so there is nothing to wait for either.
  if (!permission.canAskAgain) return 'blocked';
  // Still undetermined means the answer has not landed yet, whatever the phase
  // says. Reporting a decline here would close the feature under a dialog the
  // user is still looking at.
  if (permission.status === 'undetermined') return 'pending';
  return phase === 'answered' ? 'denied' : 'pending';
}
