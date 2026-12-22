/**
 * Has this user allowed AI?
 *
 * One reader for one column, because four places now need the answer: the route
 * middleware (`requireAiConsent`), and the three services that reach a model
 * from inside an endpoint whose purpose is not AI — shopping list normalisation,
 * inventory categorisation and deduction, and custom-recipe translation. Those
 * three cannot be gated at the route without taking the feature down with them,
 * so they ask here and take their deterministic path instead.
 *
 * `ai_consent_accepted` holds three states and only one is a yes:
 *
 *   NULL   -> never asked
 *   FALSE  -> asked and declined
 *   TRUE   -> asked and allowed
 *
 * Hence `=== true`, not a truthiness check: "never asked" is not permission, and
 * has to refuse as firmly as a decline.
 */

import { supabase } from '../config/supabase.js';

/**
 * Fails closed, in both senses.
 *
 * No user id answers false. For a service that is the correct reading — there is
 * no row that could hold a yes, and a guest reaches no paid provider anyway (see
 * utils/paidCallGuard.ts, which refuses request-origin calls with no attribution).
 * Callers that mean to let signed-out traffic past must decide that themselves
 * before calling; `requireAiConsent` does exactly that.
 *
 * An unreadable row also answers false. A consent record we could not read is
 * not consent, and a Supabase blip must not be the thing that sends a user's
 * food to a model.
 */
export async function hasAiConsent(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;

  try {
    const { data, error } = await supabase
      .from('user_settings')
      .select('ai_consent_accepted')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      console.error('[aiConsent] Could not read consent:', error);
      return false;
    }

    // A missing row is a user who has never answered.
    return data?.ai_consent_accepted === true;
  } catch (error) {
    console.error('[aiConsent] Error reading consent:', error);
    return false;
  }
}
