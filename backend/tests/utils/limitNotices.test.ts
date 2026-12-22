import express from 'express';
import request from 'supertest';
import { runWithAiUsageContext } from '../../src/utils/aiUsageContext';
import {
  attachLimitNoticeHeader,
  LIMIT_NOTICE_HEADER,
  noteAiBudget,
  noteDailyUsage,
} from '../../src/utils/limitNotices';

function collect(fn: () => void): string[] {
  const notices = new Set<string>();
  runWithAiUsageContext({ featureKey: 'test', origin: 'request', limitNotices: notices }, fn);
  return [...notices];
}

describe('noteDailyUsage', () => {
  it('stays quiet below 80% of the daily allowance', () => {
    expect(collect(() => noteDailyUsage('scan.photo', 15, 11))).toEqual([]);
  });

  it('warns from 80% until the last one', () => {
    expect(collect(() => noteDailyUsage('scan.photo', 15, 12))).toEqual(['daily_near:scan.photo']);
    expect(collect(() => noteDailyUsage('scan.photo', 15, 14))).toEqual(['daily_near:scan.photo']);
  });

  it('says "used" when this request took the last one', () => {
    expect(collect(() => noteDailyUsage('scan.photo', 15, 15))).toEqual(['daily_used:scan.photo']);
  });

  it('a one-a-day allowance goes straight to "used"', () => {
    expect(collect(() => noteDailyUsage('mealplan.personal_request', 1, 1))).toEqual([
      'daily_used:mealplan.personal_request',
    ]);
  });

  it('ignores a counter that could not be read', () => {
    expect(collect(() => noteDailyUsage('scan.photo', 15, 0))).toEqual([]);
  });

  it('is a no-op outside a request', () => {
    expect(() => noteDailyUsage('scan.photo', 15, 15)).not.toThrow();
  });
});

describe('noteAiBudget', () => {
  it('warns from €1.85 and never carries the amount', () => {
    expect(collect(() => noteAiBudget(1.84))).toEqual([]);
    expect(collect(() => noteAiBudget(1.85))).toEqual(['budget_near']);
  });
});

describe('attachLimitNoticeHeader', () => {
  function app(raise: string[]) {
    const server = express();
    server.use((_req, res, next) => {
      const limitNotices = new Set<string>();
      attachLimitNoticeHeader(res, limitNotices);
      runWithAiUsageContext({ featureKey: 'test', origin: 'request', limitNotices }, () => next());
    });
    server.get('/', (_req, res) => {
      for (const token of raise) {
        if (token === 'budget_near') noteAiBudget(1.9);
        else noteDailyUsage(token, 10, 10);
      }
      res.json({ ok: true });
    });
    return server;
  }

  it('sends the notices raised while handling the request', async () => {
    const res = await request(app(['budget_near', 'scan.barcode'])).get('/');
    expect(res.headers[LIMIT_NOTICE_HEADER.toLowerCase()]).toBe('budget_near,daily_used:scan.barcode');
  });

  it('sends no header when nothing was raised', async () => {
    const res = await request(app([])).get('/');
    expect(res.headers[LIMIT_NOTICE_HEADER.toLowerCase()]).toBeUndefined();
  });
});
