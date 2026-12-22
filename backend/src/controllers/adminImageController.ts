/**
 * Admin Image Controller
 * 
 * Handles admin operations for recipe image review and management.
 */

import { Request, Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

const supabaseUrl = process.env.SUPABASE_URL || env.SUPABASE_URL || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabase = createClient(supabaseUrl, supabaseServiceKey);

/**
 * Get review queue
 * GET /api/admin/recipe-images/review-queue
 */
export async function getReviewQueue(req: Request, res: Response): Promise<void> {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = parseInt(req.query.offset as string) || 0;
    const status = req.query.status as string || 'needs_review';
    
    // Get recipes with their matched images
    const { data: recipes, error, count } = await supabase
      .from('recipes_core')
      .select(`
        id,
        title,
        cuisine,
        meal_type,
        image_match_status,
        image_url,
        recipe_images_matched (
          id,
          image_provider,
          provider_asset_id,
          url_full,
          url_thumb,
          match_score,
          match_debug,
          status,
          author_name,
          source_url,
          created_at
        )
      `, { count: 'exact' })
      .eq('image_match_status', status)
      .order('title')
      .range(offset, offset + limit - 1);
    
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    
    res.json({
      recipes: recipes || [],
      total: count || 0,
      limit,
      offset,
    });
  } catch (error: any) {
    console.error('[ADMIN_IMAGE] Error getting review queue:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * Get candidates for a recipe
 * GET /api/admin/recipe-images/:recipeId/candidates
 */
export async function getCandidates(req: Request, res: Response): Promise<void> {
  try {
    const { recipeId } = req.params;
    
    // Get recipe info
    const { data: recipe, error: recipeError } = await supabase
      .from('recipes_core')
      .select(`
        id,
        title,
        cuisine,
        meal_type,
        image_match_status,
        recipes_core_translations!inner(language_code, title, description, ingredients)
      `)
      .eq('id', recipeId)
      .eq('recipes_core_translations.language_code', 'en')
      .single();
    
    if (recipeError || !recipe) {
      res.status(404).json({ error: 'Recipe not found' });
      return;
    }
    
    // Get all matched images for this recipe
    const { data: candidates, error: candidatesError } = await supabase
      .from('recipe_images_matched')
      .select('*')
      .eq('recipe_id', recipeId)
      .order('match_score', { ascending: false });
    
    if (candidatesError) {
      res.status(500).json({ error: candidatesError.message });
      return;
    }
    
    res.json({
      recipe: {
        id: recipe.id,
        title: recipe.recipes_core_translations?.[0]?.title || recipe.title,
        cuisine: recipe.cuisine,
        mealType: recipe.meal_type,
        status: recipe.image_match_status,
      },
      candidates: candidates || [],
    });
  } catch (error: any) {
    console.error('[ADMIN_IMAGE] Error getting candidates:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * Approve an image for a recipe
 * POST /api/admin/recipe-images/:recipeId/approve
 */
export async function approveImage(req: Request, res: Response): Promise<void> {
  try {
    const { recipeId } = req.params;
    const { matchedImageId, reviewedBy } = req.body;
    
    if (!matchedImageId) {
      res.status(400).json({ error: 'matchedImageId is required' });
      return;
    }
    
    // Update the matched image status
    const { data: matchedImage, error: updateError } = await supabase
      .from('recipe_images_matched')
      .update({
        status: 'approved',
        reviewed_by: reviewedBy || 'admin',
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', matchedImageId)
      .eq('recipe_id', recipeId)
      .select()
      .single();
    
    if (updateError || !matchedImage) {
      res.status(500).json({ error: updateError?.message || 'Failed to update image' });
      return;
    }
    
    // Update recipe with the approved image
    const { error: recipeError } = await supabase
      .from('recipes_core')
      .update({
        matched_image_id: matchedImageId,
        image_match_status: 'matched',
        image_url: matchedImage.url_full,
      })
      .eq('id', recipeId);
    
    if (recipeError) {
      res.status(500).json({ error: recipeError.message });
      return;
    }
    
    // Reject other candidates for this recipe
    await supabase
      .from('recipe_images_matched')
      .update({ status: 'rejected' })
      .eq('recipe_id', recipeId)
      .neq('id', matchedImageId);
    
    res.json({
      success: true,
      message: 'Image approved successfully',
      matchedImage,
    });
  } catch (error: any) {
    console.error('[ADMIN_IMAGE] Error approving image:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * Reject an image
 * POST /api/admin/recipe-images/:recipeId/reject
 */
export async function rejectImage(req: Request, res: Response): Promise<void> {
  try {
    const { recipeId } = req.params;
    const { matchedImageId, reviewedBy, reason } = req.body;
    
    if (!matchedImageId) {
      res.status(400).json({ error: 'matchedImageId is required' });
      return;
    }
    
    // Update the matched image status
    const { error: updateError } = await supabase
      .from('recipe_images_matched')
      .update({
        status: 'rejected',
        reviewed_by: reviewedBy || 'admin',
        reviewed_at: new Date().toISOString(),
        match_debug: supabase.rpc('jsonb_set', {
          target: 'match_debug',
          path: '{rejectionReason}',
          new_value: JSON.stringify(reason || 'Manual rejection'),
        }),
      })
      .eq('id', matchedImageId)
      .eq('recipe_id', recipeId);
    
    if (updateError) {
      res.status(500).json({ error: updateError.message });
      return;
    }
    
    // Check if there are other candidates
    const { data: otherCandidates } = await supabase
      .from('recipe_images_matched')
      .select('id')
      .eq('recipe_id', recipeId)
      .eq('status', 'needs_review');
    
    // If no other candidates, mark recipe as no_match
    if (!otherCandidates || otherCandidates.length === 0) {
      await supabase
        .from('recipes_core')
        .update({ image_match_status: 'no_match' })
        .eq('id', recipeId);
    }
    
    res.json({
      success: true,
      message: 'Image rejected successfully',
    });
  } catch (error: any) {
    console.error('[ADMIN_IMAGE] Error rejecting image:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * Upload manual image for a recipe
 * POST /api/admin/recipe-images/:recipeId/upload-manual
 */
export async function uploadManualImage(req: Request, res: Response): Promise<void> {
  try {
    const { recipeId } = req.params;
    const {
      imageUrl,
      authorName,
      sourceUrl,
      licenseType,
      licenseUrl,
      attributionRequired,
    } = req.body;
    
    if (!imageUrl) {
      res.status(400).json({ error: 'imageUrl is required' });
      return;
    }
    
    // Create a manual image record
    const { data: matchedImage, error: insertError } = await supabase
      .from('recipe_images_matched')
      .insert({
        recipe_id: recipeId,
        image_provider: 'manual',
        provider_asset_id: `manual-${Date.now()}`,
        url_full: imageUrl,
        url_thumb: imageUrl,
        width: 1920, // Assume minimum requirements met
        height: 1080,
        aspect_ratio: '16:9',
        license_type: licenseType || 'Manual Upload',
        license_url: licenseUrl,
        author_name: authorName,
        source_url: sourceUrl || imageUrl,
        attribution_required: attributionRequired ?? false,
        match_score: 100, // Manual = perfect match
        match_debug: { manual: true, uploadedAt: new Date().toISOString() },
        status: 'approved',
        reviewed_by: 'admin',
        reviewed_at: new Date().toISOString(),
      })
      .select()
      .single();
    
    if (insertError || !matchedImage) {
      res.status(500).json({ error: insertError?.message || 'Failed to create image record' });
      return;
    }
    
    // Update recipe
    const { error: recipeError } = await supabase
      .from('recipes_core')
      .update({
        matched_image_id: matchedImage.id,
        image_match_status: 'manual',
        image_url: imageUrl,
      })
      .eq('id', recipeId);
    
    if (recipeError) {
      res.status(500).json({ error: recipeError.message });
      return;
    }
    
    res.json({
      success: true,
      message: 'Manual image uploaded successfully',
      matchedImage,
    });
  } catch (error: any) {
    console.error('[ADMIN_IMAGE] Error uploading manual image:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * Get matching statistics
 * GET /api/admin/recipe-images/stats
 */
export async function getStats(req: Request, res: Response): Promise<void> {
  try {
    // Get recipe status counts
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('image_match_status');
    
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    
    const stats = {
      total: recipes?.length || 0,
      pending: 0,
      processing: 0,
      matched: 0,
      needsReview: 0,
      noMatch: 0,
      manual: 0,
    };
    
    for (const recipe of recipes || []) {
      switch (recipe.image_match_status) {
        case 'pending': stats.pending++; break;
        case 'processing': stats.processing++; break;
        case 'matched': stats.matched++; break;
        case 'needs_review': stats.needsReview++; break;
        case 'no_match': stats.noMatch++; break;
        case 'manual': stats.manual++; break;
        default: stats.pending++; // Treat null as pending
      }
    }
    
    // Calculate coverage
    const coverage = stats.total > 0
      ? ((stats.matched + stats.manual) / stats.total * 100).toFixed(1)
      : '0';
    
    res.json({
      ...stats,
      coverage: parseFloat(coverage),
    });
  } catch (error: any) {
    console.error('[ADMIN_IMAGE] Error getting stats:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * Re-run matching for a recipe
 * POST /api/admin/recipe-images/:recipeId/rematch
 */
export async function rematchRecipe(req: Request, res: Response): Promise<void> {
  try {
    const { recipeId } = req.params;
    
    // Reset recipe status
    const { error } = await supabase
      .from('recipes_core')
      .update({
        image_match_status: 'pending',
        matched_image_id: null,
      })
      .eq('id', recipeId);
    
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    
    // Delete existing candidates
    await supabase
      .from('recipe_images_matched')
      .delete()
      .eq('recipe_id', recipeId);
    
    res.json({
      success: true,
      message: 'Recipe reset for re-matching',
    });
  } catch (error: any) {
    console.error('[ADMIN_IMAGE] Error re-matching recipe:', error);
    res.status(500).json({ error: error.message });
  }
}

// ============================================================================
// Audit-based Image Review (Phase 6)
// ============================================================================

/**
 * GET /api/admin/image-audit/stats
 * Audit summary: counts per decision, registry size, locked count.
 */
export async function getAuditStats(req: Request, res: Response): Promise<void> {
  try {
    const { count: totalRecipes } = await supabase
      .from('recipes_core')
      .select('id', { count: 'exact', head: true })
      .eq('core_exclude', false);

    const { data: auditRows } = await supabase
      .from('recipe_image_audit')
      .select('decision');

    const decisions = { keep: 0, replace: 0, manual_review: 0, pending: 0 };
    for (const row of auditRows || []) {
      const d = row.decision as keyof typeof decisions;
      if (d in decisions) decisions[d]++;
    }

    const { count: registryCount } = await supabase
      .from('recipe_image_registry')
      .select('id', { count: 'exact', head: true });

    const { count: lockedCount } = await supabase
      .from('recipes_core')
      .select('id', { count: 'exact', head: true })
      .eq('image_locked', true);

    res.json({
      totalRecipes: totalRecipes || 0,
      audited: (auditRows || []).length,
      ...decisions,
      registered: registryCount || 0,
      locked: lockedCount || 0,
    });
  } catch (error: any) {
    console.error('[ADMIN_AUDIT] Error getting audit stats:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * GET /api/admin/image-audit/review
 * Return recipes needing manual review from the audit table.
 * Query: ?limit=20&offset=0&decision=manual_review
 */
export async function getAuditReviewQueue(req: Request, res: Response): Promise<void> {
  try {
    const limit = parseInt(req.query.limit as string) || 20;
    const offset = parseInt(req.query.offset as string) || 0;
    const decision = (req.query.decision as string) || 'manual_review';

    const { data: auditRows, error: auditErr, count } = await supabase
      .from('recipe_image_audit')
      .select('*', { count: 'exact' })
      .eq('decision', decision)
      .order('match_score', { ascending: true })
      .range(offset, offset + limit - 1);

    if (auditErr) {
      res.status(500).json({ error: auditErr.message });
      return;
    }

    // Fetch recipe titles
    const recipeIds = (auditRows || []).map(r => r.recipe_id);
    const { data: recipes } = await supabase
      .from('recipes_core')
      .select('id, title, cuisine, meal_type, image_url, image_locked')
      .in('id', recipeIds);

    const recipeMap = new Map((recipes || []).map(r => [r.id, r]));

    const items = (auditRows || []).map(audit => ({
      ...audit,
      recipe: recipeMap.get(audit.recipe_id) || null,
    }));

    res.json({ items, total: count || 0, limit, offset });
  } catch (error: any) {
    console.error('[ADMIN_AUDIT] Error getting review queue:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * POST /api/admin/image-audit/:recipeId/approve
 * Approve the current image or a new one. Sets image_locked = true.
 * Body: { imageUrl?: string, source?: string }
 */
export async function approveAuditImage(req: Request, res: Response): Promise<void> {
  try {
    const { recipeId } = req.params;
    const { imageUrl, source } = req.body;

    // Update recipe
    const updateData: Record<string, any> = {
      image_locked: true,
      image_match_status: 'matched',
      updated_at: new Date().toISOString(),
    };
    if (imageUrl) {
      updateData.image_url = imageUrl;
    }

    const { error: recipeErr } = await supabase
      .from('recipes_core')
      .update(updateData)
      .eq('id', recipeId);

    if (recipeErr) {
      res.status(500).json({ error: recipeErr.message });
      return;
    }

    // Update audit decision
    await supabase
      .from('recipe_image_audit')
      .update({ decision: 'keep', audited_at: new Date().toISOString() })
      .eq('recipe_id', recipeId);

    // Update registry if new URL provided
    if (imageUrl) {
      await supabase
        .from('recipe_image_registry')
        .upsert({
          recipe_id: recipeId,
          image_source: (source as any) || 'manual',
          image_url: imageUrl,
          assigned_at: new Date().toISOString(),
        }, { onConflict: 'recipe_id' });
    }

    res.json({ success: true, message: 'Image approved and locked' });
  } catch (error: any) {
    console.error('[ADMIN_AUDIT] Error approving image:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * POST /api/admin/image-audit/:recipeId/regenerate
 * Mark the recipe for AI regeneration.
 */
export async function regenerateAuditImage(req: Request, res: Response): Promise<void> {
  try {
    const { recipeId } = req.params;

    // Reset audit decision to manual_review so the generate script picks it up
    await supabase
      .from('recipe_image_audit')
      .update({ decision: 'manual_review', audited_at: new Date().toISOString() })
      .eq('recipe_id', recipeId);

    // Unlock so pipelines can overwrite
    await supabase
      .from('recipes_core')
      .update({ image_locked: false })
      .eq('id', recipeId);

    res.json({ success: true, message: 'Recipe marked for regeneration' });
  } catch (error: any) {
    console.error('[ADMIN_AUDIT] Error marking regeneration:', error);
    res.status(500).json({ error: error.message });
  }
}

/**
 * GET /api/admin/image-review
 * Serve the admin review HTML page.
 */
export async function getAdminReviewPage(_req: Request, res: Response): Promise<void> {
  const html = buildAdminReviewHtml();
  res.setHeader('Content-Type', 'text/html');
  res.send(html);
}

function buildAdminReviewHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Recipe Image Review</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f7; color: #1d1d1f; }
  .header { background: #fff; padding: 20px 32px; border-bottom: 1px solid #d2d2d7; display: flex; justify-content: space-between; align-items: center; }
  .header h1 { font-size: 24px; font-weight: 600; }
  .stats { display: flex; gap: 24px; font-size: 14px; color: #86868b; }
  .stats span { font-weight: 600; color: #1d1d1f; }
  .container { max-width: 1200px; margin: 24px auto; padding: 0 24px; }
  .card { background: #fff; border-radius: 12px; padding: 24px; margin-bottom: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); display: flex; gap: 24px; align-items: flex-start; }
  .card img { width: 200px; height: 150px; object-fit: cover; border-radius: 8px; flex-shrink: 0; }
  .card-info { flex: 1; }
  .card-info h3 { font-size: 16px; margin-bottom: 6px; }
  .card-info .meta { font-size: 13px; color: #86868b; margin-bottom: 8px; }
  .card-info .caption { font-size: 13px; color: #515154; background: #f5f5f7; padding: 8px 12px; border-radius: 6px; margin-bottom: 8px; }
  .card-info .scores { display: flex; gap: 16px; font-size: 13px; margin-bottom: 12px; }
  .score-tag { padding: 2px 8px; border-radius: 4px; font-weight: 500; }
  .score-good { background: #d1fae5; color: #065f46; }
  .score-warn { background: #fef3c7; color: #92400e; }
  .score-bad { background: #fee2e2; color: #991b1b; }
  .actions { display: flex; gap: 8px; }
  .btn { padding: 8px 16px; border: none; border-radius: 8px; font-size: 13px; font-weight: 500; cursor: pointer; transition: opacity 0.2s; }
  .btn:hover { opacity: 0.8; }
  .btn-approve { background: #34d399; color: #fff; }
  .btn-regen { background: #60a5fa; color: #fff; }
  .btn-skip { background: #e5e7eb; color: #374151; }
  .nav-bar { display: flex; justify-content: center; gap: 12px; margin: 24px 0; }
  .loading { text-align: center; padding: 48px; color: #86868b; }
  .empty { text-align: center; padding: 48px; color: #86868b; font-size: 18px; }
</style>
</head>
<body>
<div class="header">
  <h1>Recipe Image Review</h1>
  <div class="stats" id="stats">Loading...</div>
</div>
<div class="container">
  <div id="list"><div class="loading">Loading recipes...</div></div>
  <div class="nav-bar">
    <button class="btn btn-skip" id="prevBtn" onclick="prevPage()">Previous</button>
    <span id="pageInfo"></span>
    <button class="btn btn-skip" id="nextBtn" onclick="nextPage()">Next</button>
  </div>
</div>
<script>
const API_BASE = window.location.origin + '/api/admin/image-audit';
let currentOffset = 0;
const PAGE_SIZE = 20;

async function loadStats() {
  const r = await fetch(API_BASE + '/stats');
  const d = await r.json();
  document.getElementById('stats').innerHTML =
    'Total: <span>' + d.totalRecipes + '</span> | ' +
    'Audited: <span>' + d.audited + '</span> | ' +
    'Keep: <span>' + d.keep + '</span> | ' +
    'Replace: <span>' + d.replace + '</span> | ' +
    'Review: <span>' + d.manual_review + '</span> | ' +
    'Locked: <span>' + d.locked + '</span>';
}

async function loadQueue() {
  const r = await fetch(API_BASE + '/review?limit=' + PAGE_SIZE + '&offset=' + currentOffset);
  const d = await r.json();
  const list = document.getElementById('list');

  if (!d.items || d.items.length === 0) {
    list.innerHTML = '<div class="empty">No recipes need review</div>';
    return;
  }

  list.innerHTML = d.items.map(item => {
    const recipe = item.recipe || {};
    const matchClass = item.match_score >= 60 ? 'score-good' : item.match_score >= 30 ? 'score-warn' : 'score-bad';
    const foodClass = item.is_food_score >= 0.8 ? 'score-good' : item.is_food_score >= 0.5 ? 'score-warn' : 'score-bad';

    return '<div class="card" id="card-' + item.recipe_id + '">' +
      '<img src="' + (item.image_url || '') + '" alt="recipe" onerror="this.style.background=\\'#f0f0f0\\'">' +
      '<div class="card-info">' +
        '<h3>' + (recipe.title || 'Unknown') + '</h3>' +
        '<div class="meta">' + (recipe.cuisine || '') + ' | ' + (recipe.meal_type || '') + ' | ' + item.decision + '</div>' +
        '<div class="caption">AI: ' + (item.ai_caption || 'No caption') + '</div>' +
        '<div class="scores">' +
          '<span class="score-tag ' + matchClass + '">Match: ' + (item.match_score || 0) + '</span>' +
          '<span class="score-tag ' + foodClass + '">Food: ' + ((item.is_food_score || 0) * 100).toFixed(0) + '%</span>' +
          (item.has_people ? '<span class="score-tag score-bad">People</span>' : '') +
          (item.has_text_watermark ? '<span class="score-tag score-bad">Watermark</span>' : '') +
          (item.duplicate_group_id ? '<span class="score-tag score-warn">Dup: ' + item.duplicate_group_id + '</span>' : '') +
        '</div>' +
        '<div class="actions">' +
          '<button class="btn btn-approve" onclick="approve(\\'' + item.recipe_id + '\\')">Approve & Lock</button>' +
          '<button class="btn btn-regen" onclick="regenerate(\\'' + item.recipe_id + '\\')">Regenerate</button>' +
          '<button class="btn btn-skip" onclick="skip(\\'' + item.recipe_id + '\\')">Skip</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');

  document.getElementById('pageInfo').textContent =
    'Showing ' + (currentOffset + 1) + '-' + Math.min(currentOffset + PAGE_SIZE, d.total) + ' of ' + d.total;
}

async function approve(recipeId) {
  await fetch(API_BASE + '/' + recipeId + '/approve', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' });
  document.getElementById('card-' + recipeId).style.opacity = '0.3';
  loadStats();
}

async function regenerate(recipeId) {
  await fetch(API_BASE + '/' + recipeId + '/regenerate', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' });
  document.getElementById('card-' + recipeId).style.opacity = '0.3';
  document.getElementById('card-' + recipeId).querySelector('.meta').textContent += ' (queued for regen)';
}

function skip(recipeId) {
  document.getElementById('card-' + recipeId).style.display = 'none';
}

function nextPage() { currentOffset += PAGE_SIZE; loadQueue(); }
function prevPage() { currentOffset = Math.max(0, currentOffset - PAGE_SIZE); loadQueue(); }

loadStats();
loadQueue();
</script>
</body>
</html>`;
}
