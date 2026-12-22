jest.mock('../../src/utils/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() } }));

let result: { data: unknown; error: unknown } = { data: [], error: null };
const chain: any = {};
['select', 'eq', 'is', 'not'].forEach((m) => { chain[m] = jest.fn(() => chain); });
chain.limit = jest.fn(() => Promise.resolve(result));
jest.mock('../../src/config/supabase', () => ({ supabase: { from: jest.fn(() => chain) } }));

const btSponsor = jest.fn();
jest.mock('../../src/bridge/bestTrainer', () => ({ btSponsor: (...a: unknown[]) => btSponsor(...a) }));

import { forgetTrainerSponsor, hasTrainerSponsor } from '../../src/utils/trainerSponsor';

const linked = (daysAgo: number) => ({ data: [{ bt_link_id: 'bt1', linked_at: new Date(Date.now() - daysAgo * 864e5).toISOString() }], error: null });

describe('hasTrainerSponsor', () => {
  beforeEach(() => { forgetTrainerSponsor('u1'); btSponsor.mockReset(); });

  it('is true while the trainer pays', async () => {
    result = linked(40);
    btSponsor.mockResolvedValue({ ok: true, data: { sponsored: true, until: null } });
    expect(await hasTrainerSponsor('u1')).toBe(true);
    expect(chain.is).toHaveBeenCalledWith('revoked_at', null);
  });

  it('is false once the trainer stops paying', async () => {
    result = linked(40);
    btSponsor.mockResolvedValue({ ok: true, data: { sponsored: false, until: null } });
    expect(await hasTrainerSponsor('u1')).toBe(false);
  });

  it('is false without a link, and never asks Best Trainer', async () => {
    result = { data: [], error: null };
    expect(await hasTrainerSponsor('u1')).toBe(false);
    expect(btSponsor).not.toHaveBeenCalled();
  });

  it('keeps the first month when Best Trainer is unreachable', async () => {
    result = linked(3);
    btSponsor.mockResolvedValue({ ok: false, status: 0, error: 'timeout', permanent: false });
    expect(await hasTrainerSponsor('u1')).toBe(true);
  });

  it('does not grant an old link when Best Trainer is unreachable', async () => {
    result = linked(60);
    btSponsor.mockResolvedValue({ ok: false, status: 0, error: 'timeout', permanent: false });
    expect(await hasTrainerSponsor('u1')).toBe(false);
  });

  it('never grants on a read error', async () => {
    result = { data: null, error: { message: 'down' } };
    expect(await hasTrainerSponsor('u1')).toBe(false);
  });
});
