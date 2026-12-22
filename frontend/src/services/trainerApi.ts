/**
 * The Best Trainer bridge, from the app's side.
 *
 * Six calls against `/api/bridge`. Nothing here decides anything: the server holds
 * the link, the offers and the scopes, and this file only asks. In particular a
 * plan is never applied locally — accepting posts to the server and the server
 * writes it, because "nothing is added until you accept" has to be true in the
 * database and not just on the screen.
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

/** Every scope name in the contract. `.write` means "may offer", never "may write". */
export type TrainerScope =
  | 'training_plan.write'
  | 'meal_plan.write'
  | 'recipe.write'
  | 'shopping_list.write'
  | 'activity.daily_summary'
  | 'nutrition.daily_summary'
  | 'sleep.daily_summary'
  | 'weight.daily'
  | 'meal_plan.read'
  | 'feedback.read'
  | 'training.sets'
  | 'checkin.weekly';

export type PlanType = 'training' | 'meal';

export interface PendingPlanSummary {
  id: string;
  planType: PlanType;
  title: string;
  /** The trainer's name when the link carried one; the copy says "your trainer" when it is null. */
  trainerName: string | null;
  version: number;
  receivedAt: string;
  includes: { days: number; meals?: number; foods?: number; exercises?: number };
}

export interface PlanItem {
  id: string;
  kind: 'exercise' | 'food';
  title: string;
  /** Legram library id (ex_001…), 3 Dec 2026: photos and the name in the app language. */
  ref?: string | null;
  equipment: string | null;
  instructions: string | null;
  prescription: {
    sets: number | null;
    reps: number | null;
    seconds: number | null;
    load_kg: number | null;
    rest_sec: number | null;
    tempo: string | null;
  };
  nutrition: {
    meal: 'breakfast' | 'lunch' | 'dinner' | 'snack' | null;
    grams: number | null;
    kcal: number | null;
    protein: number | null;
    fat: number | null;
    carbs: number | null;
  };
}

export interface PendingPlanDetail extends PendingPlanSummary {
  status: 'pending' | 'accepted' | 'declined';
  targets: { kcal: number; protein: number; fat: number; carbs: number } | null;
  days: Array<{ id: string; title: string; items: PlanItem[] }>;
}

export interface TrainerLinkState {
  trainerCode: string;
  trainerName: string | null;
  scopesGranted: TrainerScope[];
  linkedAt: string;
}

export interface LinkInfo {
  link: TrainerLinkState | null;
  /** Scopes the client may grant today. */
  grantable: TrainerScope[];
  /** Real scopes in the contract that Holo has no data behind yet. Shown disabled. */
  deferred: TrainerScope[];
}

const token = () => useAuthStore.getState().session?.access_token;

export async function fetchPendingPlans(): Promise<PendingPlanSummary[]> {
  const res = await apiClient.get<{ plans: PendingPlanSummary[] }>(
    '/api/bridge/pending',
    token(),
    // Never cached: a plan that has just been accepted must not still be offered.
    false,
  );
  return res.success && res.data?.plans ? res.data.plans : [];
}

export async function fetchPendingPlan(planId: string): Promise<PendingPlanDetail | null> {
  const res = await apiClient.get<{ plan: PendingPlanDetail }>(
    `/api/bridge/pending/${planId}`,
    token(),
    false,
  );
  return res.success && res.data?.plan ? res.data.plan : null;
}

export async function fetchLinkInfo(): Promise<LinkInfo | null> {
  const res = await apiClient.get<LinkInfo>('/api/bridge/link', token(), false);
  return res.success && res.data ? res.data : null;
}

export type DecideOutcome = { ok: true } | { ok: false; code?: string; message?: string };

export async function acceptPlan(planId: string): Promise<DecideOutcome> {
  const res = await apiClient.post('/api/bridge/accept', { planId }, token());
  return res.success ? { ok: true } : { ok: false, code: res.errorCode, message: res.message };
}

/** `reason` is the client's own words, or null. The app never suggests one. */
export async function declinePlan(planId: string, reason: string | null): Promise<DecideOutcome> {
  const res = await apiClient.post('/api/bridge/decline', { planId, reason }, token());
  return res.success ? { ok: true } : { ok: false, code: res.errorCode, message: res.message };
}

export async function linkTrainer(
  trainerCode: string,
  scopes: TrainerScope[],
): Promise<DecideOutcome> {
  const res = await apiClient.post('/api/bridge/link', { trainerCode, scopes }, token());
  return res.success ? { ok: true } : { ok: false, code: res.errorCode, message: res.message };
}

export async function unlinkTrainer(deleteMessages = false): Promise<DecideOutcome> {
  const res = await apiClient.post('/api/bridge/unlink', { deleteMessages }, token());
  return res.success ? { ok: true } : { ok: false, code: res.errorCode, message: res.message };
}

export async function updateTrainerScopes(scopes: TrainerScope[]): Promise<DecideOutcome> {
  const res = await apiClient.patch('/api/bridge/link/scopes', { scopes }, token());
  return res.success ? { ok: true } : { ok: false, code: res.errorCode, message: res.message };
}

export type ThreadMessage = {
  id: string;
  btMessageId: string;
  sender: 'trainer' | 'client' | 'system';
  kind: 'text' | 'card';
  cardType: string | null;
  body: Record<string, unknown>;
  replyToBtId: string | null;
  clientAction: string | null;
  delivery: 'queued' | 'sent' | 'failed';
  createdAt: string;
  readAt: string | null;
};

export type ThreadState = {
  link: TrainerLinkState | null;
  threadId: string | null;
  btThreadId: string | null;
  unreadCount: number;
  messages: ThreadMessage[];
};

export async function fetchTrainerThread(): Promise<ThreadState | null> {
  const res = await apiClient.get<ThreadState>('/api/bridge/thread', token(), false);
  return res.success && res.data ? res.data : null;
}

export async function sendTrainerMessage(
  text: string,
  replyToBtId: string | null = null,
  attachments: { path: string; name: string; mime: string; size: number; width?: number | null; height?: number | null }[] = [],
): Promise<{ ok: true; message: ThreadMessage } | { ok: false; code?: string; message?: string }> {
  const res = await apiClient.post<{ message: ThreadMessage }>(
    '/api/bridge/thread/send',
    { text, ...(replyToBtId ? { replyToBtId } : {}), ...(attachments.length ? { attachments } : {}) },
    token(),
    attachments.length ? 30000 : undefined,
  );
  return res.success && res.data?.message
    ? { ok: true, message: res.data.message }
    : { ok: false, code: res.errorCode, message: res.message };
}

export async function markTrainerThreadRead(messageIds?: string[]): Promise<DecideOutcome> {
  const res = await apiClient.post('/api/bridge/thread/read', { messageIds }, token());
  return res.success ? { ok: true } : { ok: false, code: res.errorCode, message: res.message };
}

export async function trainerCardAction(
  messageId: string,
  action: 'added_to_plan' | 'added_to_list' | 'saved_recipe' | 'dismissed' | 'accepted_goal',
  detail?: { day?: string | null; meal?: string | null; itemName?: string | null; itemNames?: string[]; days?: string[] },
): Promise<DecideOutcome> {
  const res = await apiClient.post('/api/bridge/thread/card-action', { messageId, action, detail }, token());
  return res.success ? { ok: true } : { ok: false, code: res.errorCode, message: res.message };
}

/** One day of an open LEGRAM macro challenge, from the client's own journal. */
export type ChallengeDay = { date: string; status: 'done' | 'missed' | 'today' | 'next'; kcal: number | null; protein_g: number | null };
export type TrainerChallenge = {
  title: string;
  trainerName: string | null;
  starts_on: string;
  days: number;
  day: number;
  goal: { kcal: number; protein_g: number; fat_g: number; carbs_g: number };
  daysOnTarget: number;
  streak: number;
  today: { kcal: number; protein_g: number };
  calendar: ChallengeDay[];
};

/** The open challenge for the Today kcal page, or null. `today` is the phone's day. */
export async function fetchTrainerChallenge(today: string): Promise<TrainerChallenge | null> {
  const offset = new Date().getTimezoneOffset();
  const res = await apiClient.get<{ challenge: TrainerChallenge | null }>(`/api/bridge/challenge?today=${today}&offset=${offset}`, token(), false);
  return res.success && res.data ? res.data.challenge : null;
}
