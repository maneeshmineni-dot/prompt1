import { Router } from 'express';
import { db } from '../db.js';
import { getDbMode, getSupabase, isSupabaseEnabled } from '../supabase.js';
import { requireAuth } from '../middleware/auth.js';
import { getAiMode } from '../ai/engine.js';

const router = Router();

router.get('/', requireAuth, async (_req, res) => {
  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    const [
      { count: totalLost },
      { count: totalFound },
      { count: potentialMatches },
      { count: recoveredItems },
      { count: pendingVerifications },
      { data: recentAgentLogs },
      { data: recentItems },
      { data: allCategories },
    ] = await Promise.all([
      sb.from('items').select('id', { count: 'exact', head: true }).eq('type', 'lost'),
      sb.from('items').select('id', { count: 'exact', head: true }).eq('type', 'found'),
      sb.from('matches').select('id', { count: 'exact', head: true }).in('status', ['pending', 'verifying', 'verified']),
      sb.from('items').select('id', { count: 'exact', head: true }).eq('status', 'recovered'),
      sb.from('verifications').select('id', { count: 'exact', head: true }).in('status', ['pending_answers', 'flagged_for_admin']),
      sb.from('agent_logs').select('*').order('created_at', { ascending: false }).limit(12),
      sb.from('items').select('id, type, title, category, location_name, status, created_at').order('created_at', { ascending: false }).limit(6),
      sb.from('items').select('category'),
    ]);

    const counts: Record<string, number> = {};
    for (const row of (allCategories || []) as Array<{ category: string }>) {
      counts[row.category] = (counts[row.category] || 0) + 1;
    }
    const categoryBreakdown = Object.entries(counts)
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    res.json({
      aiMode: getAiMode(),
      dbMode: getDbMode(),
      stats: {
        totalLost: totalLost || 0,
        totalFound: totalFound || 0,
        potentialMatches: potentialMatches || 0,
        recoveredItems: recoveredItems || 0,
        pendingVerifications: pendingVerifications || 0,
      },
      recentAgentLogs: recentAgentLogs || [],
      recentItems: recentItems || [],
      categoryBreakdown,
    });
    return;
  }

  const totalLost = (db.prepare(`SELECT COUNT(*) as c FROM items WHERE type = 'lost'`).get() as { c: number }).c;
  const totalFound = (db.prepare(`SELECT COUNT(*) as c FROM items WHERE type = 'found'`).get() as { c: number }).c;
  const potentialMatches = (db.prepare(`SELECT COUNT(*) as c FROM matches WHERE status IN ('pending', 'verifying', 'verified')`).get() as { c: number }).c;
  const recoveredItems = (db.prepare(`SELECT COUNT(*) as c FROM items WHERE status = 'recovered'`).get() as { c: number }).c;
  const pendingVerifications = (db.prepare(`SELECT COUNT(*) as c FROM verifications WHERE status IN ('pending_answers', 'flagged_for_admin')`).get() as { c: number }).c;

  const recentAgentLogs = db.prepare('SELECT * FROM agent_logs ORDER BY created_at DESC LIMIT 12').all();
  const recentItems = db
    .prepare(`SELECT id, type, title, category, location_name, status, created_at FROM items ORDER BY created_at DESC LIMIT 6`)
    .all();

  const categoryBreakdown = db
    .prepare(`SELECT category, COUNT(*) as count FROM items GROUP BY category ORDER BY count DESC`)
    .all();

  res.json({
    aiMode: getAiMode(),
    dbMode: getDbMode(),
    stats: {
      totalLost,
      totalFound,
      potentialMatches,
      recoveredItems,
      pendingVerifications,
    },
    recentAgentLogs,
    recentItems,
    categoryBreakdown,
  });
});

export default router;
