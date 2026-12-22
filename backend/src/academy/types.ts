/**
 * Holo Academy tables, as created by
 * supabase/migrations/20261109140000_academy_v1.sql.
 *
 * Byte-identical in backend/src/academy/types.ts and
 * frontend/src/academy/types.ts because the two packages share no code.
 * backend/tests/academy/schema.test.ts pins both copies to each other and the
 * lists below to the migration's check constraints.
 */

export const ACADEMY_PATH_DAYS = 21;

export const ACADEMY_NODE_KINDS = ['lesson', 'cook', 'video', 'test', 'practice', 'basket'] as const;
export type AcademyNodeKind = (typeof ACADEMY_NODE_KINDS)[number];

/** Tier-matrix feature keys a Day 21 gift can open for 7 days. */
export const ACADEMY_GIFT_FEATURES = [
  'recipes.ai_generate_from_products',
  'mealplan.personal_request',
  'scan.barcode',
  'chat.premium_holo',
] as const;
export type AcademyGiftFeature = (typeof ACADEMY_GIFT_FEATURES)[number];
/** What the Day 21 gift is now: the whole of Premium for 7 days (16 Nov). The four single features above stay valid for a gift claimed before it. */
export type AcademyGiftKey = AcademyGiftFeature | 'premium.week';

export const PRODUCT_FACT_KEYS = [
  'storage_place',
  'storage_note',
  'shelf_fridge',
  'shelf_freezer',
  'shelf_pantry',
  'fdc_ref',
  'fibre',
  'sugars',
  'compare_group',
  'ripeness',
] as const;
export type ProductFactKey = (typeof PRODUCT_FACT_KEYS)[number];

export const PRODUCT_FACT_SOURCES = ['usda_fsis_foodkeeper', 'usda_fdc', 'efsa', 'off'] as const;
export type ProductFactSource = (typeof PRODUCT_FACT_SOURCES)[number];

/** user_events.event_type values the Academy may write (spec section 17, minus decision 16). */
export const ACADEMY_EVENT_TYPES = [
  'academy_opened',
  'academy_node_started',
  'academy_answer',
  'academy_node_completed',
  'academy_video_played',
  'academy_atlas_card_earned',
  'academy_day21_finished',
  'academy_gift_claimed',
  'academy_gift_converted',
  'academy_premium_locked_tap',
] as const;
export type AcademyEventType = (typeof ACADEMY_EVENT_TYPES)[number];
/** What the app writes: every answer already lives in academy_answers, so academy_answer is never sent. */
export type AcademyTrackedEvent = Exclude<AcademyEventType, 'academy_answer'>;

/** Seeded OFF by the migration; a missing flag row would count as ON. */
export const ACADEMY_FLAGS = ['academy_v1', 'academy_gift_v1', 'academy_game_mode_v1', 'academy_family_v1'] as const;
export type AcademyFlag = (typeof ACADEMY_FLAGS)[number];

/**
 * Academy v2 (supabase/migrations/20261111150000_academy_v2.sql), seeded OFF.
 * Unlike the v1 flags, a missing row counts as OFF: v2 writes columns and
 * tables that exist only once that migration is applied.
 */
export const ACADEMY_V2_FLAG = 'academy_v2';

export const ACADEMY_CERT_SUBJECTS = ['fridge', 'cooking', 'shopping', 'nutrition', 'movement'] as const;
export type AcademyCertSubject = (typeof ACADEMY_CERT_SUBJECTS)[number];

/** V3: Easy, Middle, Hard and Pro (supabase/migrations/20261113150000_academy_v3_pro_level.sql). */
export const ACADEMY_CERT_LEVELS = ['foundations', 'applied', 'mastery', 'pro'] as const;
export type AcademyCertLevel = (typeof ACADEMY_CERT_LEVELS)[number];

export const ACADEMY_MEDIA_BUCKET = 'academy-media';

export interface AcademyProgressRow {
  user_id: string;
  path_version: number;
  /** Completed path days, 0–21. Not a streak. */
  days_completed: number;
  /** YYYY-MM-DD in the user's timezone. */
  last_active_date: string | null;
  /** IANA timezone, e.g. 'Europe/Kyiv'. */
  tz: string | null;
  started_at: string;
  finished_at: string | null;
  updated_at: string;
}

export interface AcademyNodeCompletionRow {
  id: string;
  user_id: string;
  /** e.g. 'u1.d2.sort' */
  node_id: string;
  /** 1–21 on the path, null after it. */
  day: number | null;
  kind: AcademyNodeKind;
  xp: number;
  /** Both set for lessons (total > 0), both null otherwise. */
  correct: number | null;
  total: number | null;
  rescued_count: number;
  /** YYYY-MM-DD in the user's timezone. */
  local_date: string;
  idempotency_key: string;
  completed_at: string;
}

export interface AcademyAnswerRow {
  id: number;
  user_id: string;
  node_id: string;
  /** template:product keys, e.g. 'L3:protein:spinach:beetroot' */
  question_key: string;
  product_key: string | null;
  /** e.g. 'storage_place', 'shelf_fridge', 'protein' */
  fact_key: string | null;
  correct: boolean;
  first_try: boolean;
  idempotency_key: string;
  answered_at: string;
  /** The user's local day; set from academy_v2 on, null on older rows. */
  local_date: string | null;
}

export interface AcademyExamAttemptRow {
  id: string;
  user_id: string;
  /** The unit test node, e.g. 'u1.test'. */
  node_id: string;
  /** YYYY-MM-DD in the user's timezone; one attempt per day. */
  local_date: string;
  correct: number;
  total: number;
  passed: boolean;
  idempotency_key: string;
  created_at: string;
}

export interface AcademyCertificateRow {
  id: string;
  user_id: string;
  subject: AcademyCertSubject;
  level: AcademyCertLevel;
  score: number;
  issued_at: string;
  /** HA-{subject}-{level}-{6-digit running number}, e.g. HA-FR-F-000123. */
  number: string;
}

export interface AcademyAtlasRow {
  user_id: string;
  product_key: string;
  facts_correct: string[];
  cooked: boolean;
  mastered_at: string | null;
}

export interface AcademyGiftRow {
  user_id: string;
  feature_key: AcademyGiftKey;
  granted_at: string;
  expires_at: string;
}

export interface ProductFactRow {
  product_key: string;
  fact_key: ProductFactKey;
  /** Shape per fact_key is set by the content import. */
  value_json: unknown;
  source: ProductFactSource;
  /** FoodKeeper id, FDC id, EFSA or OFF reference. Never empty. */
  source_ref: string;
  verified_at: string;
}
