/**
 * Settle store transactions held by more than one account, by hand.
 *
 * Run with:
 *   cd backend
 *   npx tsx src/scripts/dedupeSharedTransactions.ts            # report only
 *   npx tsx src/scripts/dedupeSharedTransactions.ts --apply    # write
 *
 * Per shared transaction the most recently updated row is kept; every other
 * row becomes expired and its account drops to free (services/
 * sharedTransactionDedupe.ts). Read the report before passing --apply.
 */

import { runSharedTransactionDedupe } from '../services/sharedTransactionDedupe.js';

const PLAN_NOTE: Record<string, string> = {
  to_free: ' → account drops to free',
  kept_allow_list: ' · plan kept: unlimited allow-list',
  kept_keeper_account: ' · plan kept: same account as the kept row',
  kept_other_current_subscription: ' · plan kept: account holds another current subscription',
};

async function main() {
  const apply = process.argv.includes('--apply');
  console.log(apply ? '🔧 applying changes' : '🔍 report only (pass --apply to write)');

  const decisions = await runSharedTransactionDedupe({ apply });
  let lastTransaction = '';
  for (const d of decisions) {
    if (d.transaction !== lastTransaction) {
      console.log(`\ntransaction ${d.transaction}`);
      lastTransaction = d.transaction;
    }
    const verb = d.action === 'keep' ? 'keep  ' : `${d.applied ? '✓' : '·'} expire`;
    const note = d.plan ? PLAN_NOTE[d.plan] : '';
    console.log(
      `  ${verb} ${d.subscriptionId} user=${d.userId} status=${d.statusBefore} updated_at=${d.updatedAt ?? '-'}${note}`,
    );
  }
  const transactions = new Set(decisions.map((d) => d.transaction)).size;
  const expired = decisions.filter((d) => d.action === 'expire').length;
  console.log(`\n${transactions} shared transaction(s), ${expired} row(s) to expire${apply ? '' : ', nothing written'}`);
  process.exit(0);
}

main().catch((err) => {
  console.error('💥 failed:', err);
  process.exit(1);
});
