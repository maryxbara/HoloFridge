/**
 * Feature flags — read-only public endpoint.
 * GET /api/config/feature-flags  -> { flags: Record<string, boolean> }
 */

import { Router } from 'express';
import { supabase } from '../config/supabase.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const { data, error } = await supabase
      .from('feature_flags')
      .select('key, enabled');
    if (error) throw error;
    const flags: Record<string, boolean> = {};
    for (const row of data ?? []) {
      flags[row.key] = row.enabled;
    }
    res.setHeader('Cache-Control', 'public, max-age=60');
    return res.json({ success: true, data: { flags } });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message ?? 'Failed to load flags' });
  }
});

export default router;
