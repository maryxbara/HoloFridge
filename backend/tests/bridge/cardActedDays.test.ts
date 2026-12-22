/**
 * One plan card added to several days goes out as one card.acted carrying every
 * day; one day keeps the single `day`.
 */
jest.mock('../../src/config/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('../../src/utils/logger.js', () => ({ logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() } }));

import { cardActedWireDetail } from '../../src/bridge/threadApi';
import { CardActedPayload } from '../../src/bridge/contract';

const acted = (detail: ReturnType<typeof cardActedWireDetail>) => ({
  message_id: 'bm-1', action: 'added_to_plan', detail, acted_at: '2026-11-10T18:04:52+00:00',
});

it('sends every day, with the first as `day`, when a plan went to several days', () => {
  const detail = cardActedWireDetail({ day: null, meal: 'dinner', itemName: null, days: ['2026-11-16', '2026-11-18', '2026-11-20'] });
  expect(detail).toEqual({ day: '2026-11-16', meal: 'dinner', item_name: null, days: ['2026-11-16', '2026-11-18', '2026-11-20'] });
  expect(CardActedPayload.safeParse(acted(detail)).success).toBe(true);
});

it('keeps one day as the single `day`, with no list', () => {
  const detail = cardActedWireDetail({ day: null, meal: 'dinner', itemName: null, days: ['2026-11-16'] });
  expect(detail).toEqual({ day: '2026-11-16', meal: 'dinner', item_name: null });
  expect(CardActedPayload.safeParse(acted(detail)).success).toBe(true);
});

it('refuses a days list that is not calendar days', () => {
  const bad = { day: 'Thu', meal: 'dinner', item_name: null, days: ['Thu', 'Fri'] };
  expect(CardActedPayload.safeParse(acted(bad as never)).success).toBe(false);
});
