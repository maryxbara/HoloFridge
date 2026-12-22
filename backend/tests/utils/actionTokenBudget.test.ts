/**
 * One user action may send at most 1,500 input tokens and get back at most
 * 1,500, counted by the provider. Calls over that are refused before they run.
 */

jest.mock('../../src/utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } }));

import { admitTokenCall, actionTokensLeft } from '../../src/utils/actionTokenBudget';
import {
  countTokensPerCall,
  newActionTokenLedger,
  runWithAiUsageContext,
  withOwnTokenAllowance,
  type ActionTokenLedger,
} from '../../src/utils/aiUsageContext';
import { isActionTokenLimit } from '../../src/utils/paidCallGuard';

const LONG = 'x'.repeat(600);

function clientCounting(tokens: number | (() => Promise<unknown>)) {
  const count = jest.fn(typeof tokens === 'number' ? async () => ({ input_tokens: tokens }) : tokens);
  return { client: { responses: { inputTokens: { count } } }, count };
}

function inRequest<T>(ledger: ActionTokenLedger, fn: () => T): T {
  return runWithAiUsageContext({ featureKey: 'test', origin: 'request', actionTokens: ledger }, fn);
}

function chat(maxTokens: number, content = LONG) {
  return { model: 'm', max_tokens: maxTokens, messages: [{ role: 'user', content }] };
}

describe('admitTokenCall', () => {
  it('admits a call that fits and reserves its input and output on the action', async () => {
    const ledger = newActionTokenLedger();
    const { client } = clientCounting(900);
    const admission = await inRequest(ledger, () => admitTokenCall(client, 'chat', chat(500), 'max_tokens'));
    expect(admission.sent.max_tokens).toBe(500);
    expect(ledger).toMatchObject({ input: 900, output: 500 });
  });

  it('refuses a call whose counted input does not fit, without running it', async () => {
    const ledger = newActionTokenLedger();
    const { client } = clientCounting(1501);
    const error = await inRequest(ledger, () => admitTokenCall(client, 'chat', chat(500), 'max_tokens')).catch((e) => e);
    expect(isActionTokenLimit(error)).toBe(true);
    expect(ledger).toMatchObject({ input: 0, output: 0 });
  });

  it('cuts the completion ceiling to what the action has left', async () => {
    const ledger: ActionTokenLedger = { input: 400, output: 1200, perCall: false };
    const { client } = clientCounting(600);
    const admission = await inRequest(ledger, () => admitTokenCall(client, 'chat', chat(1500), 'max_tokens'));
    expect(admission.sent.max_tokens).toBe(300);
    expect(ledger).toMatchObject({ input: 1000, output: 1500 });
  });

  it('refuses a second call once the first used the action up', async () => {
    const ledger = newActionTokenLedger();
    const { client } = clientCounting(1000);
    await inRequest(ledger, () => admitTokenCall(client, 'chat', chat(500), 'max_tokens'));
    const error = await inRequest(ledger, () => admitTokenCall(client, 'chat', chat(500), 'max_tokens')).catch((e) => e);
    expect(isActionTokenLimit(error)).toBe(true);
  });

  it('settles on what the call really used', async () => {
    const ledger = newActionTokenLedger();
    const { client } = clientCounting(900);
    const admission = await inRequest(ledger, () => admitTokenCall(client, 'chat', chat(800), 'max_tokens'));
    admission.settle(900, 120);
    expect(ledger).toMatchObject({ input: 900, output: 120 });
  });

  it('hands the allowance back when the provider answered with an error status', async () => {
    const ledger = newActionTokenLedger();
    const { client } = clientCounting(900);
    const admission = await inRequest(ledger, () => admitTokenCall(client, 'chat', chat(800), 'max_tokens'));
    admission.release({ status: 500 });
    expect(ledger).toMatchObject({ input: 0, output: 0 });
  });

  it('keeps the allowance spent after a timeout, which may have run', async () => {
    const ledger = newActionTokenLedger();
    const { client } = clientCounting(900);
    const admission = await inRequest(ledger, () => admitTokenCall(client, 'chat', chat(800), 'max_tokens'));
    admission.release(new Error('timeout'));
    expect(ledger).toMatchObject({ input: 900, output: 800 });
  });

  it('in per-call mode gives every call the full limit and records nothing', async () => {
    const ledger = newActionTokenLedger();
    const { client } = clientCounting(1400);
    await inRequest(ledger, async () => {
      countTokensPerCall();
      await admitTokenCall(client, 'chat', chat(1500), 'max_tokens');
      const second = await admitTokenCall(client, 'chat', chat(1500), 'max_tokens');
      expect(second.sent.max_tokens).toBe(1500);
      expect(actionTokensLeft()).toEqual({ input: 1500, output: 1500 });
    });
    expect(ledger).toMatchObject({ input: 0, output: 0, perCall: true });
  });

  it('gives a block its own allowance without touching the parent action', async () => {
    const ledger = newActionTokenLedger();
    const { client } = clientCounting(1200);
    await inRequest(ledger, async () => {
      await withOwnTokenAllowance(() => admitTokenCall(client, 'chat', chat(1000), 'max_tokens'));
      await withOwnTokenAllowance(() => admitTokenCall(client, 'chat', chat(1000), 'max_tokens'));
    });
    expect(ledger).toMatchObject({ input: 0, output: 0 });
  });

  it('sizes the call generously by estimate when the count fails, and refuses a photo it cannot size', async () => {
    const ledger = newActionTokenLedger();
    const { client } = clientCounting(async () => {
      throw Object.assign(new Error('down'), { status: 503 });
    });
    await inRequest(ledger, () => admitTokenCall(client, 'chat', chat(200), 'max_tokens'));
    expect(ledger.input).toBeGreaterThan(0);
    expect(ledger.input).toBeLessThan(1500);

    const photo = {
      model: 'm',
      max_tokens: 200,
      messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } }] }],
    };
    const error = await inRequest(newActionTokenLedger(), () => admitTokenCall(client, 'chat', photo, 'max_tokens')).catch((e) => e);
    expect(isActionTokenLimit(error)).toBe(true);
  });

  it('does not hold jobs and scripts to the action limit', async () => {
    const { client, count } = clientCounting(5000);
    const admission = await runWithAiUsageContext({ featureKey: 'job', origin: 'job' }, () =>
      admitTokenCall(client, 'chat', chat(1500), 'max_tokens'),
    );
    expect(admission.sent.max_tokens).toBe(1500);
    expect(count).not.toHaveBeenCalled();
  });
});
