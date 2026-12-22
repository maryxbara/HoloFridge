/**
 * The Best Trainer ↔ Holo bridge contract, as code. Holo's copy.
 *
 * SOURCE: `docs/BRIDGE_CONTRACT.md` in the Best Trainer / LEGRAM Coach repo.
 * The Best Trainer original is normative. Where this file and it disagree, this
 * file is the bug. Holo-only helpers belong below "Holo-side additions".
 */

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/**
 * Bumped only by a breaking change. 1.1 widened the nutrition daily summary:
 * `kcal` is still required and the macros and the meal count are nullable, so a
 * day logged without them is a day and not a schema error (§2.5).
 */
export const SCHEMA_VERSION = '1.1';
/**
 * Parsed alongside it for one release, then removed. Nothing is refused for
 * naming it, and `src/lib/publish.ts` still writes it into every envelope it
 * builds — which is what keeps each stored `content_hash` the hash it already
 * was. Dropping 1.0 is deleting this constant and the examples that use it.
 */
export const PREVIOUS_SCHEMA_VERSION = '1.0';

export const SCHEMA_VERSIONS = [PREVIOUS_SCHEMA_VERSION, SCHEMA_VERSION] as const;
/** Either version, for the one release they overlap. */
export const SchemaVersion = z.enum(SCHEMA_VERSIONS);
export type SchemaVersion = z.infer<typeof SchemaVersion>;

export const SIDES = ['best_trainer', 'holo'] as const;
export const Side = z.enum(SIDES);
export type Side = z.infer<typeof Side>;

/* ── Primitives ──────────────────────────────────────────────────────────── */

/** Ids are opaque. Best Trainer's are uuids in production and readable strings in demo data. */
const Id = z.string().min(1).max(64);
/** ISO 8601 with an explicit offset, the way Postgres prints timestamptz. */
const Iso = z.string().datetime({ offset: true });
/** A calendar day in the client's own timezone; summaries are per day, not per moment. */
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Hex64 = z.string().regex(/^[0-9a-f]{64}$/);
/** Crockford base32, 26 chars, time-ordered. */
const Ulid = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const Count = z.number().int().nonnegative();
const Quantity = z.number().nonnegative();

const Macros = z.object({
  kcal: Quantity,
  protein: Quantity,
  fat: Quantity,
  carbs: Quantity,
}).strict();

/* ── Scopes ──────────────────────────────────────────────────────────────── */

export const SCOPES = [
  'training_plan.write',
  'meal_plan.write',
  'recipe.write',
  'shopping_list.write',
  'activity.daily_summary',
  'nutrition.daily_summary',
  'sleep.daily_summary',
  'weight.daily',
  'meal_plan.read',
  'rescues.summary',
  'feedback.read',
  'training.sets',
  'checkin.weekly',
] as const;
export const Scope = z.enum(SCOPES);
export type Scope = z.infer<typeof Scope>;

export interface ScopeRule {
  /** Why the client is being asked, in the words the consent screen should use. */
  purpose: string;
  /** Which way data moves once it is granted. */
  flow: `${Side}_to_${Side}`;
  /** The one thing it permits. Anything not named here is not granted. */
  grants: string;
}

export const SCOPE_RULES: Record<Scope, ScopeRule> = {
  'training_plan.write': {
    purpose: 'So your trainer can send training plans to this app.',
    flow: 'best_trainer_to_holo',
    grants: 'Offer a training_plan envelope for the client to accept or decline. Never writes it in.',
  },
  'meal_plan.write': {
    purpose: 'So your trainer can send meal plans to this app.',
    flow: 'best_trainer_to_holo',
    grants: 'Offer a meal_plan envelope for the client to accept or decline. Never writes it in.',
  },
  'recipe.write': {
    purpose: 'So your trainer can send recipes to this app.',
    flow: 'best_trainer_to_holo',
    grants: 'Offer a trainer-authored recipe envelope. Holo may not send recipes the other way.',
  },
  'shopping_list.write': {
    purpose: 'So your trainer can offer items for your shopping list. Nothing is added without your tap.',
    flow: 'best_trainer_to_holo',
    grants: 'Offer shopping-list items as a thread card. Never writes them in.',
  },
  'activity.daily_summary': {
    purpose: 'So your trainer can see how much you moved, one line per day.',
    flow: 'holo_to_best_trainer',
    grants: 'One activity summary per calendar day: active minutes, kcal, workout count.',
  },
  'nutrition.daily_summary': {
    purpose: 'So your trainer can see your daily totals, not your meals.',
    flow: 'holo_to_best_trainer',
    grants: 'One nutrition summary per calendar day: kcal and macros, and how many meals were logged.',
  },
  'sleep.daily_summary': {
    purpose: 'So your trainer can see how you slept, one line per day.',
    flow: 'holo_to_best_trainer',
    grants: 'One sleep summary per calendar day: hours and awakenings.',
  },
  'weight.daily': {
    purpose: 'So your trainer can see your weight trend.',
    flow: 'holo_to_best_trainer',
    grants: 'One weight reading per calendar day.',
  },
  'meal_plan.read': {
    purpose: 'So your trainer can see this week\'s meal plan summary.',
    flow: 'holo_to_best_trainer',
    grants: 'One meal-plan summary for the current week. Never the full history.',
  },
  'rescues.summary': {
    purpose: 'So your trainer can see what you saved from waste, as a summary.',
    flow: 'holo_to_best_trainer',
    grants: 'A summary of fridge rescues. Never the inventory itself.',
  },
  'feedback.read': {
    purpose: 'So this app can show what you already told your trainer about a plan.',
    flow: 'best_trainer_to_holo',
    grants: 'Read the ratings and notes the client left on a published plan.',
  },
  'training.sets': {
    purpose: 'So your trainer can see the sets you log for their plan and adjust the next week.',
    flow: 'holo_to_best_trainer',
    grants: 'One workout.logged event per finished or skipped training day: exercise, set, reps or seconds, load, effort. Nothing else from the day.',
  },
  'checkin.weekly': {
    purpose: 'So your trainer sees your weekly check-in: energy, sleep and stress, and a note if you write one.',
    flow: 'holo_to_best_trainer',
    grants: 'One checkin.created event per week: energy, sleep and stress from 1 to 5, and an optional note. Nothing else.',
  },
};

/**
 * Not a to-do list. These are refused by design, and a grant request naming any
 * of them is rejected whole rather than filtered.
 */
export const DENIED = [
  'fridge.inventory',
  'activity.raw_samples',
  'nutrition.meal_log',
  'sleep.raw_samples',
  'heart_rate.samples',
  'workout.gps_track',
  'location',
  'photos',
  'contacts',
  'holo.credentials',
] as const;
export type Denied = (typeof DENIED)[number];

export const DENIED_REASONS: Record<Denied, string> = {
  'fridge.inventory': 'What is in someone\'s fridge is not training data. It never crosses the bridge in either direction.',
  'activity.raw_samples': 'Per-minute samples are a movement diary. The daily summary answers every coaching question the trainer has.',
  'nutrition.meal_log': 'Individual meals with times and photos are the client\'s private record; the trainer gets daily totals.',
  'sleep.raw_samples': 'Sleep stages and timings would reveal the client\'s nights. Hours and awakenings are enough.',
  'heart_rate.samples': 'Continuous heart rate is medical-grade data with no place in a plan.',
  'workout.gps_track': 'A route is a location history.',
  location: 'Never, for any purpose.',
  photos: 'Progress photos stay where the client put them.',
  contacts: 'Not needed for anything the bridge does.',
  'holo.credentials': 'Neither side ever holds the other\'s user credentials; the link is a scoped, revocable token.',
};

/* ── Envelopes ───────────────────────────────────────────────────────────── */

const Equipment = z.enum(['none', 'barbell', 'dumbbell', 'kettlebell', 'band', 'machine', 'cable', 'bench', 'box']);
const MealSlot = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
const BlockType = z.enum(['straight', 'superset', 'circuit', 'emom']);

/** What the exercise or food was on the day it was sent. Frozen; the library may move on. */
const Snapshot = z.object({
  title: z.string(),
  instructions: z.string().nullable(),
  equipment: Equipment.nullable(),
  /** As the trainer typed it. Untrusted: validate before rendering or following it. */
  video_url: z.string().nullable(),
}).strict();

/** What the client is asked to do. All null on a food item. */
const Prescription = z.object({
  sets: Count.nullable(),
  reps: Count.nullable(),
  seconds: Count.nullable(),
  load_kg: Quantity.nullable(),
  rest_sec: Count.nullable(),
  tempo: z.string().nullable(),
}).strict();

/** What the food is. All null on an exercise item. */
const Nutrition = z.object({
  meal: MealSlot.nullable(),
  grams: Quantity.nullable(),
  kcal: Quantity.nullable(),
  protein: Quantity.nullable(),
  fat: Quantity.nullable(),
  carbs: Quantity.nullable(),
}).strict();

const PlanItem = z.object({
  id: Id,
  kind: z.enum(['exercise', 'food']),
  ref_id: Id.nullable(),
  block: BlockType,
  snapshot: Snapshot,
  prescription: Prescription,
  nutrition: Nutrition,
}).strict();

const PlanDay = z.object({ id: Id, title: z.string(), items: z.array(PlanItem) }).strict();

const planShape = {
  schema_version: SchemaVersion,
  plan_id: Id,
  client_id: Id.nullable(),
  title: z.string(),
  targets: Macros.nullable(),
  days: z.array(PlanDay),
};

export const TrainingPlanEnvelope = z.object({ ...planShape, type: z.literal('training') }).strict();
export const MealPlanEnvelope = z.object({ ...planShape, type: z.literal('meal') }).strict();

const RecipeIngredient = z.object({
  ref_id: Id.nullable(),
  name: z.string(),
  grams: Quantity,
  kcal: Quantity,
  protein: Quantity,
  fat: Quantity,
  carbs: Quantity,
}).strict();

/** Trainer-authored only. `author` is a literal so a recipe from Holo cannot parse. */
export const RecipeEnvelope = z.object({
  schema_version: SchemaVersion,
  type: z.literal('recipe'),
  recipe_id: Id,
  /** Null when the recipe belongs to the trainer's library rather than one client. */
  client_id: Id.nullable(),
  author: z.literal('trainer'),
  title: z.string(),
  servings: z.number().int().positive().max(50),
  ingredients: z.array(RecipeIngredient),
  steps: z.array(z.string()),
  per_serving: Macros,
  notes: z.string().nullable(),
}).strict();

/** One appointment. Mirrors the `sessions` table, including its duration bounds. */
export const SessionEnvelope = z.object({
  schema_version: SchemaVersion,
  type: z.literal('session'),
  session_id: Id,
  client_id: Id,
  /** The published version this session works through, and which of its days. */
  plan_version_id: Id.nullable(),
  day_id: Id.nullable(),
  title: z.string(),
  starts_at: Iso,
  duration_min: z.number().int().min(5).max(480),
  status: z.enum(['planned', 'done', 'cancelled']),
  notes: z.string().nullable(),
}).strict();

export const Envelope = z.discriminatedUnion('type', [
  TrainingPlanEnvelope, MealPlanEnvelope, RecipeEnvelope, SessionEnvelope,
]);
export type Envelope = z.infer<typeof Envelope>;

/** What a plan version holds, and so what plan.published carries: never a recipe or a session. */
export const PlanContentEnvelope = z.discriminatedUnion('type', [TrainingPlanEnvelope, MealPlanEnvelope]);
export type PlanContentEnvelope = z.infer<typeof PlanContentEnvelope>;

/* ── Event payloads ──────────────────────────────────────────────────────── */

/**
 * The outbox row stores the pointer only (see publish_plan() in migration 0005).
 * The delivering side joins `plan_versions.envelope` on before it signs the
 * request; it never rebuilds the envelope, and `content_hash` must match the one
 * stored with the version.
 */
export const PlanPublishedPayload = z.object({
  schema_version: SchemaVersion,
  plan_id: Id,
  plan_version_id: Id,
  version: z.number().int().positive(),
  client_id: Id,
  content_hash: Hex64,
  envelope: PlanContentEnvelope,
}).strict();

export const PlanAcceptedPayload = z.object({
  plan_version_id: Id,
  content_hash: Hex64,
  holo_user_ref: Id,
  accepted_at: Iso,
}).strict();

export const PlanDeclinedPayload = z.object({
  plan_version_id: Id,
  content_hash: Hex64,
  holo_user_ref: Id,
  declined_at: Iso,
  /** The client's words, or null. Never inferred. */
  reason: z.string().max(280).nullable(),
}).strict();

export const LinkCreatedPayload = z.object({
  link_id: Id,
  client_id: Id,
  holo_user_ref: Id,
  scopes: z.array(Scope).min(1),
  /** The version of the consent text the client agreed to, e.g. '2026-09'. */
  consent_version: z.string().min(1).max(32),
  created_at: Iso,
}).strict();

export const LinkRevokedPayload = z.object({
  link_id: Id,
  client_id: Id,
  revoked_at: Iso,
  revoked_by: z.enum(['trainer', 'client', 'system']),
}).strict();

export const FeedbackCreatedPayload = z.object({
  feedback_id: Id,
  client_id: Id,
  plan_version_id: Id.nullable(),
  day_id: Id.nullable(),
  kind: z.enum(['session', 'meal']),
  rating: z.enum(['great', 'ok', 'hard', 'skipped']),
  note: z.string().max(400).nullable(),
  created_at: Iso,
}).strict();

/**
 * 1.0's nutrition summary: all five figures required. Kept for the release the
 * two versions overlap, and it is a strict subset of 1.1 — widening a field to
 * nullable cannot refuse a value that was valid before — so a 1.0 sender needs
 * nothing from this arm beyond the promise that it is still true.
 */
const NutritionSummaryV10 = z.object({
  kcal: Quantity, protein: Quantity, fat: Quantity, carbs: Quantity, meals_logged: Count,
}).strict();

/**
 * 1.1's. Only `kcal` survives as required: a client can log a day from a
 * barcode or a restaurant figure and have no macro breakdown at all, and a
 * count nobody took is null rather than a zero the trainer would read as "ate
 * nothing". Every key is still present, as everywhere else in this contract.
 */
const NutritionSummaryV11 = z.object({
  kcal: Quantity,
  protein: Quantity.nullable(),
  fat: Quantity.nullable(),
  carbs: Quantity.nullable(),
  meals_logged: Count.nullable(),
}).strict();

/** Both, for one release. Dropping 1.0 is deleting the second arm. */
export const NutritionSummary = z.union([NutritionSummaryV11, NutritionSummaryV10]);

/**
 * Daily summaries, and only daily summaries. There is no shape here that can
 * carry a list of timestamped readings, which is what keeps the denied list
 * honest rather than aspirational.
 */
export const HoloEventPayload = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('activity'),
    date: Day,
    summary: z.object({ active_minutes: Count, kcal: Quantity, workouts: Count }).strict(),
  }).strict(),
  z.object({
    kind: z.literal('nutrition'),
    date: Day,
    summary: NutritionSummary,
  }).strict(),
  z.object({
    kind: z.literal('sleep'),
    date: Day,
    summary: z.object({ hours: Quantity.max(24), awakenings: Count }).strict(),
  }).strict(),
  z.object({
    kind: z.literal('weight'),
    date: Day,
    summary: z.object({ weight_kg: Quantity.max(500) }).strict(),
  }).strict(),
]);
export type HoloEventPayload = z.infer<typeof HoloEventPayload>;

/* ── Events ──────────────────────────────────────────────────────────────── */

export const EVENT_TYPES = [
  'plan.published', 'plan.accepted', 'plan.declined',
  'link.created', 'link.revoked',
  'feedback.created', 'holo.event',
  'message.created', 'message.read', 'card.acted',
  'workout.logged',
  'checkin.created',
  'session.scheduled',
] as const;
export const EventType = z.enum(EVENT_TYPES);
export type EventType = z.infer<typeof EventType>;

/** Thread card kinds. Fridge inventory never appears here. */
export const CARD_TYPES = [
  'recipe', 'meal_plan', 'shopping_items', 'workout_note', 'product_advice',
  'meals_summary', 'activity_summary', 'meal_plan_summary', 'rescues_summary',
  'macro_goal',
] as const;
export const CardType = z.enum(CARD_TYPES);
export type CardType = z.infer<typeof CardType>;

export const CLIENT_ACTIONS = [
  'added_to_plan', 'added_to_list', 'saved_recipe', 'dismissed',
  'accepted_goal',
] as const;
export const ClientAction = z.enum(CLIENT_ACTIONS);
export type ClientAction = z.infer<typeof ClientAction>;

/**
 * A message on the trainer↔client thread. Text rides on the live link; cards
 * that need a scope name it in `scopes` on the event. Fridge facts stay in Holo.
 */
/**
 * A photo or PDF on a thread message (Dec 2026). `url` is a signed link the
 * other side copies from into its own storage on arrival (valid 7 days);
 * `path` is where the sending side keeps it and means nothing to the receiver.
 */
export const ATTACHMENT_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'] as const;
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
export const MessageAttachment = z.object({
  kind: z.enum(['image', 'pdf']),
  name: z.string().min(1).max(160),
  mime: z.enum(ATTACHMENT_MIME),
  size: z.number().int().positive().max(MAX_ATTACHMENT_BYTES),
  url: z.string().max(4096).nullable(),
  path: z.string().max(300).nullable(),
  width: z.number().int().positive().max(20000).nullable().optional(),
  height: z.number().int().positive().max(20000).nullable().optional(),
}).strict();
export type MessageAttachment = z.infer<typeof MessageAttachment>;

export const MessageCreatedPayload = z.object({
  message_id: Id,
  thread_id: Id,
  sender: z.enum(['trainer', 'client', 'system']),
  kind: z.enum(['text', 'card']),
  card_type: CardType.nullable(),
  body: z.object({
    text: z.string().max(4000).nullable(),
    title: z.string().max(200).nullable(),
    minutes: Count.nullable(),
    protein_g: Quantity.nullable(),
    kcal: Quantity.nullable(),
    image_url: z.string().max(2048).nullable(),
    recipe_id: Id.nullable(),
    holo_recipe_id: Id.nullable(),
    plan_id: Id.nullable(),
    days: Count.nullable(),
    meals: Count.nullable(),
    fridge_meals: Count.nullable(),
    items: z.array(z.object({
      name: z.string().min(1).max(120),
      quantity: Quantity.nullable(),
      unit: z.string().max(32).nullable(),
    }).strict()).max(50).nullable(),
    meals_logged: Count.nullable(),
    steps: Count.nullable(),
    active_minutes: Count.nullable(),
    workouts: Count.nullable(),
    note: z.string().max(1000).nullable(),
    /**
     * A macro_goal card's daily numbers and how long they run (`days` = 1, 7 or 30).
     * The client's goals change only when they accept (card.acted `accepted_goal`).
     * Optional: every other card leaves it out.
     */
    goal: z.object({
      period: z.enum(['day', 'week', 'month']),
      kcal: Quantity.max(10000),
      protein_g: Quantity.max(1000),
      fat_g: Quantity.max(1000),
      carbs_g: Quantity.max(1000),
    }).strict().nullable().optional(),
    /** Photos and PDFs (Dec 2026). Optional: older senders leave it out. */
    attachments: z.array(MessageAttachment).max(6).nullable().optional(),
  }).strict(),
  reply_to_id: Id.nullable(),
  client_action: ClientAction.nullable(),
  created_at: Iso,
}).strict();

/**
 * The client's weekly check-in, answered in Holo (contract 1.2, `checkin.weekly`):
 * the same three questions as the client page, 1 to 5, and an optional note.
 * One per week; a second one for the same week replaces the first.
 */
export const CheckinCreatedPayload = z.object({
  week_start: Day,
  energy: z.number().int().min(1).max(5).nullable(),
  sleep: z.number().int().min(1).max(5).nullable(),
  stress: z.number().int().min(1).max(5).nullable(),
  note: z.string().max(500).nullable(),
}).strict();

/** Best Trainer → Holo (Dec 2026): one session in the trainer's calendar, booked, moved, done or cancelled. */
export const SessionScheduledPayload = z.object({
  session: SessionEnvelope,
}).strict();

export const MessageReadPayload = z.object({
  message_ids: z.array(Id).min(1).max(100),
  reader: z.enum(['trainer', 'client']),
  read_at: Iso,
}).strict();

export const CardActedPayload = z.object({
  message_id: Id,
  action: ClientAction,
  detail: z.object({
    day: z.string().max(32).nullable(),
    meal: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).nullable(),
    item_name: z.string().max(120).nullable(),
    /** Every day one plan card went to, when it went to more than one; `day` is the first. */
    days: z.array(Day).min(2).max(14).optional(),
  }).strict().nullable(),
  acted_at: Iso,
}).strict();

export const AGGREGATE_TYPES = ['plan', 'link', 'feedback', 'client', 'message', 'thread', 'session'] as const;

/** What the event is about. `version` is 1 for aggregates that are not versioned. */
/**
 * One finished (or skipped) Coach-space training day, with its sets (contract
 * 1.2, `training.sets`). Best Trainer turns it into a done session and its logs.
 */
export const WorkoutSet = z.object({
  exercise_ref: z.string().min(1).max(64),
  set_index: z.number().int().min(1).max(50),
  reps: z.number().int().min(0).max(500).nullable(),
  seconds: z.number().int().min(0).max(36000).nullable(),
  load_kg: z.number().min(0).max(1000).nullable(),
  rpe: z.number().min(0).max(10).nullable(),
}).strict();
export const WorkoutLoggedPayload = z.object({
  day_ref: z.string().min(1).max(128),
  plan_version_id: Id.nullable(),
  title: z.string().max(160),
  day_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['done', 'skipped']),
  finished_at: Iso.nullable(),
  sets: z.array(WorkoutSet).max(200),
}).strict();

export const AggregateRef = z.object({
  type: z.enum(AGGREGATE_TYPES),
  id: Id,
  version: z.number().int().positive(),
}).strict();

const eventOf = <T extends EventType, P extends z.ZodTypeAny, S extends z.ZodTypeAny>(
  event_type: T, payload: P, scopes: S,
) => z.object({
  event_id: Ulid,
  event_type: z.literal(event_type),
  occurred_at: Iso,
  aggregate: AggregateRef,
  /** The holo_links row this event belongs to. Null only before a link exists. */
  link_id: Id.nullable(),
  /** Monotonic per emitter. Never compare a sequence from one side with the other's. */
  sequence: z.number().int().positive(),
  scopes,
  payload,
}).strict();

/** Every scope that authorises the event. The receiver rejects any it has not granted. */
const authorising = z.array(Scope).min(1);
/** A link event is the consent itself, so it carries none. */
const none = z.array(Scope).max(0);

export const PlanPublishedEvent = eventOf('plan.published', PlanPublishedPayload, authorising);
export const PlanAcceptedEvent = eventOf('plan.accepted', PlanAcceptedPayload, authorising);
export const PlanDeclinedEvent = eventOf('plan.declined', PlanDeclinedPayload, authorising);
export const LinkCreatedEvent = eventOf('link.created', LinkCreatedPayload, none);
export const LinkRevokedEvent = eventOf('link.revoked', LinkRevokedPayload, none);
export const FeedbackCreatedEvent = eventOf('feedback.created', FeedbackCreatedPayload, authorising);
export const HoloEvent = eventOf('holo.event', HoloEventPayload, authorising);
/** Plain text and link-only cards carry an empty scopes array; scoped cards name theirs. */
export const MessageCreatedEvent = eventOf('message.created', MessageCreatedPayload, z.array(Scope).max(8));
export const MessageReadEvent = eventOf('message.read', MessageReadPayload, none);
export const CardActedEvent = eventOf('card.acted', CardActedPayload, none);
export const WorkoutLoggedEvent = eventOf('workout.logged', WorkoutLoggedPayload, authorising);
export const CheckinCreatedEvent = eventOf('checkin.created', CheckinCreatedPayload, authorising);
export const SessionScheduledEvent = eventOf('session.scheduled', SessionScheduledPayload, authorising);

export const Event = z.discriminatedUnion('event_type', [
  PlanPublishedEvent, PlanAcceptedEvent, PlanDeclinedEvent,
  LinkCreatedEvent, LinkRevokedEvent, FeedbackCreatedEvent, HoloEvent,
  MessageCreatedEvent, MessageReadEvent, CardActedEvent, WorkoutLoggedEvent, CheckinCreatedEvent,
  SessionScheduledEvent,
]);
export type Event = z.infer<typeof Event>;

/* ── Transport ───────────────────────────────────────────────────────────── */

export const MAX_BATCH = 100;
export const MAX_PAGE = 500;

/** POST body. At-least-once: the receiver dedupes on event_id. */
export const EventBatch = z.object({ events: z.array(Event).min(1).max(MAX_BATCH) }).strict();

export const EventAck = z.object({
  acked: z.array(Ulid),
  rejected: z.array(z.object({ event_id: Ulid, reason: z.string().min(1).max(200) }).strict()),
}).strict();

/** GET query. `since` is exclusive, so a caller may safely replay from its last seen sequence. */
export const EventQuery = z.object({
  since: z.coerce.number().int().nonnegative().default(0),
  link_id: Id.optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE).default(100),
}).strict();

export const EventPage = z.object({
  events: z.array(Event),
  /** Pass this back as `since`. Equals the caller's `since` when the page is empty. */
  next_since: z.number().int().nonnegative(),
  has_more: z.boolean(),
}).strict();

export const BRIDGE_ERRORS = [
  'unauthorized', 'unknown_key', 'signature_invalid', 'timestamp_out_of_window', 'nonce_replayed',
  'scope_not_granted', 'link_revoked', 'schema_invalid', 'rate_limited', 'conflict',
] as const;

export const BridgeError = z.object({
  error: z.enum(BRIDGE_ERRORS),
  detail: z.string().max(400).nullable(),
}).strict();
export type BridgeErrorCode = (typeof BRIDGE_ERRORS)[number];

/* ── Acceptance state machine ────────────────────────────────────────────── */

export const DELIVERY_STATES = [
  'draft', 'published', 'sent', 'delivered', 'accepted', 'declined', 'superseded',
] as const;
export const DeliveryState = z.enum(DELIVERY_STATES);
export type DeliveryState = z.infer<typeof DeliveryState>;

export interface Transition {
  from: DeliveryState;
  to: DeliveryState;
  /** The side allowed to make this move. The other side may only observe it. */
  owner: Side;
  trigger: string;
  /** Where the state is recorded. '◻︎' marks what this codebase does not store yet. */
  recorded: string;
}

export const TRANSITIONS: readonly Transition[] = [
  { from: 'draft', to: 'published', owner: 'best_trainer', trigger: 'The trainer taps Send; publish_plan() writes the version and the outbox row.', recorded: "plan_versions.status = 'published'" },
  { from: 'published', to: 'sent', owner: 'best_trainer', trigger: 'The delivering side POSTs the event and gets a 2xx.', recorded: "outbox_events.status = 'sent'" },
  { from: 'sent', to: 'delivered', owner: 'holo', trigger: 'Holo acknowledges the event_id.', recorded: "outbox_events.status = 'acked'" },
  { from: 'delivered', to: 'accepted', owner: 'holo', trigger: 'The client accepts in Holo; Holo emits plan.accepted.', recorded: '◻︎ plans.accepted_at' },
  { from: 'delivered', to: 'declined', owner: 'holo', trigger: 'The client declines in Holo; Holo emits plan.declined.', recorded: '◻︎ plans.declined_at' },
  { from: 'published', to: 'superseded', owner: 'best_trainer', trigger: 'A newer version of the same plan is published.', recorded: "plan_versions.status = 'superseded'" },
  { from: 'sent', to: 'superseded', owner: 'best_trainer', trigger: 'A newer version of the same plan is published.', recorded: "plan_versions.status = 'superseded'" },
  { from: 'delivered', to: 'superseded', owner: 'best_trainer', trigger: 'A newer version of the same plan is published.', recorded: "plan_versions.status = 'superseded'" },
  { from: 'accepted', to: 'superseded', owner: 'best_trainer', trigger: 'A newer version of the same plan is published; the accepted one stays readable.', recorded: "plan_versions.status = 'superseded'" },
];

/* ── Signed requests ─────────────────────────────────────────────────────── */

export const HEADER = {
  keyId: 'X-Holo-Key-Id',
  timestamp: 'X-Holo-Timestamp',
  nonce: 'X-Holo-Nonce',
  signature: 'X-Holo-Signature',
} as const;

/** Anything older or further ahead than this is refused, clock skew included. */
export const SIGNATURE_WINDOW_SEC = 300;
/** How long a nonce must stay in the replay table: the window, twice, for safety. */
export const NONCE_RETENTION_SEC = 600;
/** Two at a time, so a rotation never needs a flag day. */
export const MAX_ACTIVE_KEYS = 2;

/** Node lowercases incoming header names; unknown headers are ignored, not rejected. */
export const SignedHeaders = z.object({
  'x-holo-key-id': z.string().regex(/^[a-z0-9][a-z0-9_-]{2,63}$/),
  'x-holo-timestamp': z.string().regex(/^\d{10}$/),
  'x-holo-nonce': z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  'x-holo-signature': z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
});

export interface SignatureParts {
  method: string;
  /** Path and query string exactly as sent, with no scheme or host. */
  path: string;
  /** Unix seconds, as a string. */
  timestamp: string;
  nonce: string;
  /** The raw body, byte for byte. The empty string for a GET. */
  body: string;
}

export const bodySha256 = (body: string) => createHash('sha256').update(body, 'utf8').digest('hex');

/** method \n path \n timestamp \n nonce \n sha256(body). Five lines, no trailing newline. */
export const signatureBase = (p: SignatureParts) =>
  [p.method.toUpperCase(), p.path, p.timestamp, p.nonce, bodySha256(p.body)].join('\n');

export const signRequest = (secret: string, p: SignatureParts) =>
  createHmac('sha256', secret).update(signatureBase(p), 'utf8').digest('base64');

/**
 * Constant-time in the comparison. Length is checked first, which leaks nothing:
 * an HMAC-SHA256 is always 32 bytes and only a malformed header differs.
 */
export function verifySignature(secret: string, p: SignatureParts, provided: string): boolean {
  const expected = Buffer.from(signRequest(secret, p), 'base64');
  const got = Buffer.from(provided, 'base64');
  return expected.length === got.length && timingSafeEqual(expected, got);
}

export const timestampFresh = (timestamp: string, nowSec: number = Math.floor(Date.now() / 1000)) => {
  const ts = Number(timestamp);
  return Number.isInteger(ts) && Math.abs(nowSec - ts) <= SIGNATURE_WINDOW_SEC;
};

/** A worked example of the signature, published so Holo can check its implementation. */
export const SignatureVector = z.object({
  secret: z.string(),
  method: z.string(),
  path: z.string(),
  timestamp: z.string(),
  nonce: z.string(),
  body: z.string(),
  body_sha256: Hex64,
  base: z.string(),
  signature: z.string(),
}).strict();

/* ── Registry ────────────────────────────────────────────────────────────── */

/**
 * Every schema the doc may label an example with. `tests/bridge.test.ts` walks
 * the doc, resolves each fenced block against this table, and fails on a name it
 * cannot find or an example that does not parse.
 */
export const SCHEMAS = {
  TrainingPlanEnvelope,
  MealPlanEnvelope,
  RecipeEnvelope,
  SessionEnvelope,
  Envelope,
  PlanPublishedEvent,
  PlanAcceptedEvent,
  PlanDeclinedEvent,
  LinkCreatedEvent,
  LinkRevokedEvent,
  FeedbackCreatedEvent,
  HoloEvent,
  MessageCreatedEvent,
  MessageReadEvent,
  CardActedEvent,
  WorkoutLoggedEvent,
  WorkoutLoggedPayload,
  CheckinCreatedEvent,
  SessionScheduledEvent,
  SessionScheduledPayload,
  CheckinCreatedPayload,
  Event,
  EventBatch,
  EventAck,
  EventQuery,
  EventPage,
  BridgeError,
  SignedHeaders,
  SignatureVector,
} as const;

export type SchemaName = keyof typeof SCHEMAS;

/* ═══════════════════════════════════════════════════════════════════════════
 * Holo-side additions
 *
 * Below this line is not in the Best Trainer original. Keep it that way: a diff
 * against the original should stop here.
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * What Best Trainer's POST /api/bridge/link takes and gives back, from
 * `src/lib/bridge/api.ts` and `src/app/api/bridge/link/route.ts` in that repo.
 * The contract document does not specify these bodies, so they are pinned here
 * against the code that serves them.
 */
export const TrainerCode = z.string().trim().min(4).max(16).regex(/^[A-Za-z0-9]+$/);
export const HoloUserRef = z.string().min(4).max(64).regex(/^[A-Za-z0-9_-]+$/);

export const LinkRequest = z.object({
  trainer_code: TrainerCode,
  holo_user_ref: HoloUserRef,
  /** At least one. A client who grants nothing has not linked, they have declined. */
  scopes: z.array(Scope).min(1),
  consent_version: z.string().min(1).max(32),
  /** The client's name in Holo, so Best Trainer can label the desk row. */
  client_display_name: z.string().trim().min(1).max(120).optional(),
}).strict();

/**
 * `professional` arrived with contract 1.1 and is additive (§8.1): the display
 * name it carries is the one already printed on every share page the client
 * opens, and it is what the card says instead of "your trainer".
 *
 * Still optional, and still not `.strict()`. A trainer linking from a Best
 * Trainer that has not deployed 1.1 yet has no name to send, and a new field on
 * that response must not turn a working link into a 500 — the client is in the
 * middle of consenting when this call is made.
 */
export const LinkResponse = z.object({
  client_id: Id,
  link_id: Id,
  professional: z.object({ display_name: z.string().min(1).max(120) }).optional(),
});

export const UnlinkRequest = z.object({
  trainer_code: TrainerCode,
  holo_user_ref: HoloUserRef,
}).strict();

/** The version of the consent text shown on Holo's Trainer screen. */
export const CONSENT_VERSION = '2026-09';

/**
 * The scopes that move data out of Holo, derived from the flow each one declares
 * rather than listed again. The daily summaries job may emit under these and
 * nothing else.
 */
export const OUTBOUND_SCOPES: Scope[] = SCOPES.filter(
  (s) => SCOPE_RULES[s].flow === 'holo_to_best_trainer',
);

/** Which scope authorises a `holo.event` of a given kind (contract §2.5). */
export const SUMMARY_SCOPE: Record<HoloEventPayload['kind'], Scope> = {
  activity: 'activity.daily_summary',
  nutrition: 'nutrition.daily_summary',
  sleep: 'sleep.daily_summary',
  weight: 'weight.daily',
};

/**
 * A scope name Holo does not know is not filtered out, it fails the whole grant.
 * Contract §2.3: a name outside the list means the two sides disagree about what
 * is being asked, and the client is the one who would pay for the guess.
 */
export const isScope = (value: string): value is Scope =>
  (SCOPES as readonly string[]).includes(value);
