/**
 * POST /api/feedback: a verified account's feedback carries its plan and its
 * age in days, both read on the server (the age from the Supabase auth user,
 * never from anything the app sends), so ratings can be read in context. A
 * guest's carries neither, and a failed lookup never loses the feedback.
 */

const mockGetUserPlan = jest.fn<Promise<string>, unknown[]>(async () => 'standard');
jest.mock('../../src/utils/userTier', () => ({
  getUserPlan: (...args: unknown[]) => mockGetUserPlan(...args),
}));

const mockGetUserById = jest.fn<Promise<any>, unknown[]>();
jest.mock('../../src/config/supabase', () => ({
  supabase: { auth: { admin: { getUserById: (...args: unknown[]) => mockGetUserById(...args) } } },
}));

const mockSend = jest.fn(async (_payload: any) => ({ delivered: true }));
jest.mock('../../src/services/feedbackEmailService', () => ({
  sendFeedbackEmail: (payload: any) => mockSend(payload),
}));

import express from 'express';
import request from 'supertest';
import feedbackRoutes from '../../src/routes/feedbackRoutes';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DAY = 24 * 60 * 60 * 1000;

function app() {
  const a = express();
  a.use(express.json());
  a.use((req: any, _res, next) => {
    const u = req.header('x-user');
    if (u) req.user = { id: u };
    next();
  });
  a.use('/api/feedback', feedbackRoutes);
  return a;
}

const survey = (meta: Record<string, unknown> = {}) => ({
  type: 'monthly_survey',
  answers: [{ question: 'Overall?', rating: 4 }],
  meta,
});

const authUser = (createdAt: string | undefined) => ({ data: { user: { id: ME, created_at: createdAt } }, error: null });

beforeEach(() => {
  mockGetUserPlan.mockReset().mockImplementation(async () => 'standard');
  mockGetUserById.mockReset().mockImplementation(async () => authUser(new Date(Date.now() - 12 * DAY - 60_000).toISOString()));
  mockSend.mockClear();
});

it('adds the plan and the account age in days, read on the server, for a verified account', async () => {
  const res = await request(app()).post('/api/feedback').set('x-user', ME).send(survey());

  expect(res.status).toBe(201);
  expect(mockGetUserPlan).toHaveBeenCalledWith(ME);
  expect(mockGetUserById).toHaveBeenCalledWith(ME);
  expect(mockSend.mock.calls[0][0].meta).toMatchObject({ plan: 'standard', accountAgeDays: 12, isGuest: false });
});

it('ignores an account date the app sends', async () => {
  const sent = new Date(Date.now() - 400 * DAY).toISOString();
  await request(app()).post('/api/feedback').set('x-user', ME).send(survey({ accountCreatedAt: sent }));

  expect(mockSend.mock.calls[0][0].meta.accountAgeDays).toBe(12);
});

it('adds neither for a guest, and looks nothing up', async () => {
  const res = await request(app()).post('/api/feedback').send(survey({ accountCreatedAt: new Date(Date.now() - 40 * DAY).toISOString() }));

  expect(res.status).toBe(201);
  expect(mockGetUserPlan).not.toHaveBeenCalled();
  expect(mockGetUserById).not.toHaveBeenCalled();
  const meta = mockSend.mock.calls[0][0].meta;
  expect(meta.plan).toBeUndefined();
  expect(meta.accountAgeDays).toBeUndefined();
  expect(meta.isGuest).toBe(true);
});

it('leaves out an account date that is missing, unreadable or in the future', async () => {
  for (const createdAt of [undefined, 'not a date', new Date(Date.now() + DAY).toISOString()]) {
    mockSend.mockClear();
    mockGetUserById.mockImplementation(async () => authUser(createdAt));
    await request(app()).post('/api/feedback').set('x-user', ME).send(survey());
    expect(mockSend.mock.calls[0][0].meta.accountAgeDays).toBeUndefined();
  }
});

it('still sends the feedback when the account cannot be read', async () => {
  for (const failure of [
    async () => ({ data: { user: null }, error: { message: 'not found' } }),
    async () => { throw new Error('auth down'); },
  ]) {
    mockSend.mockClear();
    mockGetUserById.mockImplementation(failure);
    const res = await request(app()).post('/api/feedback').set('x-user', ME).send(survey());
    expect(res.status).toBe(201);
    expect(mockSend.mock.calls[0][0].meta).toMatchObject({ plan: 'standard' });
    expect(mockSend.mock.calls[0][0].meta.accountAgeDays).toBeUndefined();
  }
});

it('still sends the feedback when the plan cannot be read', async () => {
  mockGetUserPlan.mockImplementation(async () => { throw new Error('db down'); });
  const res = await request(app()).post('/api/feedback').set('x-user', ME).send(survey());

  expect(res.status).toBe(201);
  expect(mockSend.mock.calls[0][0].meta.plan).toBeUndefined();
  expect(mockSend.mock.calls[0][0].meta.accountAgeDays).toBe(12);
});
