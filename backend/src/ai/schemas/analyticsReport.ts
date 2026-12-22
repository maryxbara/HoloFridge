/**
 * `analytics_report` — the two sentences Premium's analytics report lets the
 * model write: a headline and one tip. Words only; every number in them must
 * already be in the payload the app computed (checked in routes/analyticsRoutes),
 * so the schema has no numeric field at all.
 */

import { z } from 'zod';

export const ANALYTICS_REPORT_JSON_SCHEMA = {
  $id: 'analytics_report',
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'tip'],
  properties: {
    headline: { type: 'string', maxLength: 160 },
    tip: { type: 'string', maxLength: 200 },
  },
} as const;

export const AnalyticsReportOutput = z
  .object({
    headline: z.string().min(1).max(160),
    tip: z.string().min(1).max(200),
  })
  .strict();

export type AnalyticsReportOutput = z.infer<typeof AnalyticsReportOutput>;
