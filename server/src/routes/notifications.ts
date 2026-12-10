import { Router } from 'express';
import { db } from '../db.js';
import { getSupabase, isSupabaseEnabled } from '../supabase.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  if (isSupabaseEnabled()) {
    const { data } = await getSupabase()
      .from('notifications')
      .select('*')
      .eq('user_id', req.user!.userId)
      .order('created_at', { ascending: false })
      .limit(50);
    res.json({ notifications: data || [] });
    return;
  }

  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.user!.userId) as Array<Record<string, unknown>>;
  const notifications = rows.map((r) => ({ ...r, is_read: Boolean(r.is_read) }));
  res.json({ notifications });
});

router.post('/:id/read', requireAuth, async (req, res) => {
  if (isSupabaseEnabled()) {
    await getSupabase().from('notifications').update({ is_read: true }).eq('id', String(req.params.id)).eq('user_id', req.user!.userId);
    res.json({ success: true });
    return;
  }
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.userId);
  res.json({ success: true });
});

router.post('/read-all', requireAuth, async (req, res) => {
  if (isSupabaseEnabled()) {
    await getSupabase().from('notifications').update({ is_read: true }).eq('user_id', req.user!.userId);
    res.json({ success: true });
    return;
  }
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.userId);
  res.json({ success: true });
});

export default router;
