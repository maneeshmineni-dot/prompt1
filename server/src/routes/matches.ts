import { Router } from 'express';
import { db } from '../db.js';
import { getSupabase, isSupabaseEnabled } from '../supabase.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const isAdmin = req.user!.role === 'admin';

  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    const { data, error } = await sb
      .from('matches')
      .select(
        `*,
         lost_item:items!matches_lost_item_id_fkey(id, title, category, description, images, location_name, occurred_at, user_id, ai_image_analysis, users(name)),
         found_item:items!matches_found_item_id_fkey(id, title, category, description, images, location_name, occurred_at, user_id, ai_image_analysis, users(name))`
      )
      .order('overall_confidence', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    const matches = (data || [])
      .filter((r: Record<string, unknown>) => {
        const li = r.lost_item as Record<string, unknown>;
        const fi = r.found_item as Record<string, unknown>;
        return isAdmin || li?.user_id === req.user!.userId || fi?.user_id === req.user!.userId;
      })
      .map((r: Record<string, unknown>) => {
        const li = r.lost_item as Record<string, unknown>;
        const fi = r.found_item as Record<string, unknown>;
        return {
          ...r,
          lost_title: li?.title,
          lost_category: li?.category,
          lost_description: li?.description,
          lost_images: li?.images || [],
          lost_location: li?.location_name,
          lost_occurred_at: li?.occurred_at,
          lost_user_id: li?.user_id,
          lost_ai_image: li?.ai_image_analysis || null,
          lost_user_name: (li?.users as { name?: string })?.name || 'Owner',
          found_title: fi?.title,
          found_category: fi?.category,
          found_description: fi?.description,
          found_images: fi?.images || [],
          found_location: fi?.location_name,
          found_occurred_at: fi?.occurred_at,
          found_user_id: fi?.user_id,
          found_ai_image: fi?.ai_image_analysis || null,
          found_user_name: (fi?.users as { name?: string })?.name || 'Finder',
        };
      });

    res.json({ matches });
    return;
  }

  const rows = db
    .prepare(
      `SELECT m.*,
        li.title as lost_title, li.category as lost_category, li.description as lost_description,
        li.images as lost_images, li.location_name as lost_location, li.occurred_at as lost_occurred_at,
        li.user_id as lost_user_id, li.ai_image_analysis as lost_ai_image,
        fi.title as found_title, fi.category as found_category, fi.description as found_description,
        fi.images as found_images, fi.location_name as found_location, fi.occurred_at as found_occurred_at,
        fi.user_id as found_user_id, fi.ai_image_analysis as found_ai_image,
        lu.name as lost_user_name, fu.name as found_user_name
       FROM matches m
       JOIN items li ON m.lost_item_id = li.id
       JOIN items fi ON m.found_item_id = fi.id
       JOIN users lu ON li.user_id = lu.id
       JOIN users fu ON fi.user_id = fu.id
       ORDER BY m.overall_confidence DESC, m.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const matches = rows
    .filter((r) => isAdmin || r.lost_user_id === req.user!.userId || r.found_user_id === req.user!.userId)
    .map((r) => ({
      ...r,
      lost_images: JSON.parse((r.lost_images as string) || '[]'),
      found_images: JSON.parse((r.found_images as string) || '[]'),
      lost_ai_image: r.lost_ai_image ? JSON.parse(r.lost_ai_image as string) : null,
      found_ai_image: r.found_ai_image ? JSON.parse(r.found_ai_image as string) : null,
    }));

  res.json({ matches });
});

export default router;
