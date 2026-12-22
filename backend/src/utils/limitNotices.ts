/**
 * "Almost used" and "used up" notices for the app.
 *
 * A request that leaves a daily allowance nearly or fully spent, or that finds
 * the user's monthly AI spend past PREMIUM_AI_WARN_EUR, says so in one response
 * header. The app turns it into a Holo toast that names the renewal time, and
 * shows each notice once per period (frontend/src/services/limitNotices.ts).
 *
 * Tokens, comma-separated:
 *   budget_near               monthly AI spend is past the warning line
 *   daily_near:<featureKey>   a daily allowance is at least 80% used
 *   daily_used:<featureKey>   this request took the last of a daily allowance
 *
 * Never an amount: what a user has cost us is not theirs to read, and the copy
 * promises a renewal date, not a balance.
 *
 * Collected through the request's AI usage context because the counters are
 * charged in services that never see `res`; the header is written as the
 * response's headers go out.
 */

import type { ServerResponse } from 'node:http';
import { PREMIUM_AI_WARN_EUR } from '../config/costGuard.js';
import { addLimitNotice } from './aiUsageContext.js';

export const LIMIT_NOTICE_HEADER = 'X-Holo-Limit-Notice';

/** Share of a daily allowance that counts as "almost used". */
export const DAILY_NEAR_RATIO = 0.8;

/** Note a daily counter's level after this request's use. */
export function noteDailyUsage(featureKey: string, limit: number, usedAfter: number): void {
  if (!(limit > 0) || !(usedAfter > 0)) return;
  if (usedAfter >= limit) {
    addLimitNotice(`daily_used:${featureKey}`);
  } else if (usedAfter >= Math.ceil(limit * DAILY_NEAR_RATIO)) {
    addLimitNotice(`daily_near:${featureKey}`);
  }
}

/** Note the month's AI spend, read before the call it is checked for. */
export function noteAiBudget(userMonthEur: number): void {
  if (userMonthEur >= PREMIUM_AI_WARN_EUR) addLimitNotice('budget_near');
}

/**
 * Write the collected notices into the response headers.
 *
 * Hooked on `writeHead` because Node calls it for every response, implicit or
 * not, after the handler has had its chance to add notices. A response whose
 * headers went out before a notice was raised (a stream) simply carries none.
 */
export function attachLimitNoticeHeader(res: ServerResponse, notices: ReadonlySet<string>): void {
  const writeHead = res.writeHead;
  res.writeHead = function patchedWriteHead(this: ServerResponse, ...args: unknown[]) {
    if (notices.size > 0 && !this.headersSent) {
      this.setHeader(LIMIT_NOTICE_HEADER, [...notices].join(','));
    }
    return (writeHead as (...a: unknown[]) => ServerResponse).apply(this, args);
  } as typeof res.writeHead;
}
