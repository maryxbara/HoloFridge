/**
 * Run the stale-subscription reconcile once, by hand.
 *
 * Run with:
 *   cd backend
 *   npx tsx src/scripts/reconcileSubscriptions.ts            # report only
 *   npx tsx src/scripts/reconcileSubscriptions.ts --apply    # write
 *
 * Same code as the daily job (jobs/subscriptionReconcile.ts). The report lists
 * what each stale row would become and which accounts would drop to free; read
 * it before passing --apply or setting RECONCILE_APPLY=true on Render.
 */

import { runSubscriptionReconcile } from '../jobs/subscriptionReconcile.js';

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(apply ? '🔧 applying changes' : '🔍 report only (pass --apply to write)');

  const decisions = await runSubscriptionReconcile({ apply });
  for (const d of decisions) {
    const outcome = d.downgradesToFree ? ' → account drops to free' : '';
    const period = d.periodEnd ? ` period_end=${d.periodEnd}` : '';
    const plan = d.planId ? ` plan=${d.planId}` : '';
    console.log(
      `${d.applied ? '✓' : '·'} ${d.subscriptionId} [${d.store}:${d.storeState ?? '-'}] ${d.action}${plan}${period}${outcome} — ${d.reason}`,
    );
  }
  console.log(`\n${decisions.length} stale row(s)${apply ? '' : ', nothing written'}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('💥 failed:', err);
  process.exit(1);
});
