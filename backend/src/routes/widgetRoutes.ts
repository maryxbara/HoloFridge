/**
 * Widget layout routes (Holo upgrade S5, B4.6):
 *
 *   GET /api/widgets   → { tier, widgets: [{widget_key, position, enabled, size}] }
 *                        seeds from widget_defaults for the resolved tier on first call
 *   PUT /api/widgets   [{widget_key, position, enabled, size}] → 204
 *                        400 INVALID_LAYOUT, 403 ENTITLEMENT_REQUIRED
 *
 * Mounted behind `authMiddleware`. A downgrade never deletes rows: widgets above
 * the user's tier are returned as stored and the app renders them locked. The
 * PUT refuses only to *enable* a widget above the tier; keeping a now-locked
 * widget in the layout (enabled or not) is allowed so the layout survives a
 * downgrade and an upgrade restores it unchanged.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { TIER_ORDER, tierAtLeast, type Tier } from '../entitlements/tier.js';
import { getUserPlan } from '../utils/userTier.js';
import { CURRENT_PHASE, WIDGETS, isWidgetKey, sizeAllowed, visibleWidgetKeys, type UserWidget, type WidgetKey } from '../widgets/registry.js';

export const widgetRoutes = Router();

const COLUMNS = 'widget_key, position, enabled, size';

interface WidgetRow {
  widget_key: string;
  position: number;
  enabled: boolean;
  size: string;
}

/** Drop rows for widgets that do not exist yet in this phase. */
function visibleRows(rows: WidgetRow[]): UserWidget[] {
  const visible = new Set<string>(visibleWidgetKeys(CURRENT_PHASE));
  return rows
    .filter((r) => visible.has(r.widget_key))
    .sort((a, b) => a.position - b.position)
    .map((r) => ({ widget_key: r.widget_key as WidgetKey, position: r.position, enabled: r.enabled, size: r.size as UserWidget['size'] }));
}

async function readLayout(userId: string): Promise<WidgetRow[]> {
  const { data, error } = await supabase.from('user_widgets').select(COLUMNS).eq('user_id', userId).order('position', { ascending: true });
  if (error) throw error;
  return (data ?? []) as WidgetRow[];
}

/** First open: copy the tier's defaults into user_widgets. Idempotent on the unique key. */
async function seedDefaults(userId: string, tier: Tier): Promise<WidgetRow[]> {
  const { data: defaults, error } = await supabase.from('widget_defaults').select('widget_key, position, size').eq('tier', tier).order('position', { ascending: true });
  if (error) throw error;
  const rows = ((defaults ?? []) as { widget_key: string; position: number; size: string }[])
    .filter((d) => isWidgetKey(d.widget_key) && WIDGETS[d.widget_key].phase <= CURRENT_PHASE)
    .map((d) => ({ user_id: userId, widget_key: d.widget_key, position: d.position, enabled: true, size: d.size }));
  if (rows.length === 0) return [];
  const { error: upsertError } = await supabase.from('user_widgets').upsert(rows, { onConflict: 'user_id,widget_key', ignoreDuplicates: true });
  if (upsertError) throw upsertError;
  return readLayout(userId);
}

widgetRoutes.get('/', async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: 'unauthorized' });
  try {
    const tier = await getUserPlan(userId);
    let rows = await readLayout(userId);
    if (rows.length === 0) rows = await seedDefaults(userId, tier);
    return res.json({ success: true, data: { tier, widgets: visibleRows(rows) } });
  } catch (err) {
    logger.error({ code: (err as { code?: string })?.code }, 'widgets.read failed');
    return res.status(500).json({ success: false, code: 'WIDGETS_READ_FAILED' });
  }
});

const layoutItem = z.object({
  widget_key: z.string(),
  position: z.number().int().min(0).max(99),
  enabled: z.boolean(),
  size: z.enum(['small', 'large']),
});
const layoutBody = z.array(layoutItem).max(20);

widgetRoutes.put('/', async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: 'unauthorized' });

  const parsed = layoutBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, code: 'INVALID_LAYOUT', issues: parsed.error.issues.map((i) => i.path.join('.')) });
  }
  const items = parsed.data;

  const seenKeys = new Set<string>();
  const seenPositions = new Set<number>();
  for (const item of items) {
    if (!isWidgetKey(item.widget_key) || WIDGETS[item.widget_key].phase > CURRENT_PHASE) {
      return res.status(400).json({ success: false, code: 'INVALID_LAYOUT', message: `unknown widget ${item.widget_key}` });
    }
    if (!sizeAllowed(item.widget_key, item.size)) {
      return res.status(400).json({ success: false, code: 'INVALID_LAYOUT', message: `size not allowed for ${item.widget_key}` });
    }
    if (seenKeys.has(item.widget_key) || seenPositions.has(item.position)) {
      return res.status(400).json({ success: false, code: 'INVALID_LAYOUT', message: 'duplicate widget or position' });
    }
    seenKeys.add(item.widget_key);
    seenPositions.add(item.position);
  }

  let tier: Tier;
  try {
    tier = await getUserPlan(userId);
  } catch {
    return res.status(503).json({ success: false, error: 'entitlement_check_failed' });
  }

  // Only enabling a widget above the tier is refused; a stored, now-locked
  // widget may stay so the layout survives a downgrade.
  let previous: WidgetRow[] = [];
  try {
    previous = await readLayout(userId);
  } catch (err) {
    logger.error({ code: (err as { code?: string })?.code }, 'widgets.read failed');
    return res.status(500).json({ success: false, code: 'WIDGETS_READ_FAILED' });
  }
  const previouslyEnabled = new Set(previous.filter((r) => r.enabled).map((r) => r.widget_key));
  for (const item of items) {
    const key = item.widget_key as WidgetKey;
    const minTier = WIDGETS[key].minTier;
    if (item.enabled && !tierAtLeast(tier, minTier) && !previouslyEnabled.has(key)) {
      return res.status(403).json({
        success: false,
        error: 'ENTITLEMENT_REQUIRED',
        code: 'ENTITLEMENT_REQUIRED',
        widget_key: key,
        requiredPlan: minTier,
        tierRank: TIER_ORDER[tier],
      });
    }
  }

  const now = new Date().toISOString();
  const rows = items.map((i) => ({ user_id: userId, widget_key: i.widget_key, position: i.position, enabled: i.enabled, size: i.size, updated_at: now }));
  try {
    if (rows.length > 0) {
      const { error } = await supabase.from('user_widgets').upsert(rows, { onConflict: 'user_id,widget_key' });
      if (error) throw error;
    }
    const keep = items.map((i) => i.widget_key);
    const stale = previous.map((r) => r.widget_key).filter((k) => !keep.includes(k));
    if (stale.length > 0) {
      const { error } = await supabase.from('user_widgets').delete().eq('user_id', userId).in('widget_key', stale);
      if (error) throw error;
    }
  } catch (err) {
    logger.error({ code: (err as { code?: string })?.code }, 'widgets.write failed');
    return res.status(500).json({ success: false, code: 'WIDGETS_WRITE_FAILED' });
  }
  return res.status(204).end();
});
