import { Router } from 'express';
import { db } from '../db.js';
import { getSupabase, isSupabaseEnabled } from '../supabase.js';
import { store } from '../store.js';
import { requireAdmin, requireAuth, recordAudit } from '../middleware/auth.js';
import { runNotificationAgent, runRecoveryCoordinationAgent } from '../ai/engine.js';
import type { ItemReport, MatchRecord } from '../types.js';

const router = Router();
router.use(requireAuth, requireAdmin);

router.get('/overview', async (_req, res) => {
  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    const [users, { data: verRows }, { data: agentLogs }, { data: auditLogs }] = await Promise.all([
      store.listUsers(),
      sb
        .from('verifications')
        .select(
          `*,
           claimant:users!verifications_claimant_id_fkey(name, email),
           match:matches!verifications_match_id_fkey(
             overall_confidence, lost_item_id, found_item_id,
             lost_item:items!matches_lost_item_id_fkey(title, private_details),
             found_item:items!matches_found_item_id_fkey(title, private_details)
           )`
        )
        .order('updated_at', { ascending: false }),
      sb.from('agent_logs').select('*').order('created_at', { ascending: false }).limit(60),
      sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(60),
    ]);

    const verifications = (verRows || []).map((v: Record<string, unknown>) => {
      const m = v.match as Record<string, unknown>;
      const li = m?.lost_item as Record<string, unknown>;
      const fi = m?.found_item as Record<string, unknown>;
      const cl = v.claimant as { name?: string; email?: string };
      return {
        ...v,
        overall_confidence: m?.overall_confidence,
        lost_item_id: m?.lost_item_id,
        found_item_id: m?.found_item_id,
        lost_title: li?.title,
        lost_private: li?.private_details,
        found_title: fi?.title,
        found_private: fi?.private_details,
        claimant_name: cl?.name,
        claimant_email: cl?.email,
      };
    });

    res.json({ users, verifications, agentLogs: agentLogs || [], auditLogs: auditLogs || [] });
    return;
  }

  const users = await store.listUsers();
  const flaggedVerifications = db
    .prepare(
      `SELECT v.*, m.overall_confidence, m.lost_item_id, m.found_item_id,
        li.title as lost_title, li.private_details as lost_private,
        fi.title as found_title, fi.private_details as found_private,
        u.name as claimant_name, u.email as claimant_email
       FROM verifications v
       JOIN matches m ON v.match_id = m.id
       JOIN items li ON m.lost_item_id = li.id
       JOIN items fi ON m.found_item_id = fi.id
       JOIN users u ON v.claimant_id = u.id
       ORDER BY v.updated_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const agentLogs = db.prepare('SELECT * FROM agent_logs ORDER BY created_at DESC LIMIT 60').all();
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 60').all();

  res.json({
    users,
    verifications: flaggedVerifications.map((v) => ({
      ...v,
      questions: JSON.parse((v.questions as string) || '[]'),
      answers: v.answers ? JSON.parse(v.answers as string) : null,
    })),
    agentLogs,
    auditLogs,
  });
});

router.post('/verifications/:id/decision', async (req, res) => {
  const { decision, notes } = req.body as { decision?: 'approve' | 'reject'; notes?: string };
  if (!decision || !['approve', 'reject'].includes(decision)) {
    res.status(400).json({ error: 'Decision must be approve or reject' });
    return;
  }

  const verId = String(req.params.id);
  const now = new Date().toISOString();
  const newStatus = decision === 'approve' ? 'admin_approved' : 'admin_rejected';

  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    const { data: ver } = await sb.from('verifications').select('*').eq('id', verId).maybeSingle();
    if (!ver) {
      res.status(404).json({ error: 'Verification not found' });
      return;
    }
    await sb
      .from('verifications')
      .update({ status: newStatus, reviewed_by: req.user!.userId, admin_notes: notes?.trim() || null, updated_at: now })
      .eq('id', verId);

    const { data: match } = await sb.from('matches').select('*').eq('id', ver.match_id).single();
    if (decision === 'approve') {
      const [{ data: lostItem }, { data: foundItem }] = await Promise.all([
        sb.from('items').select('*').eq('id', match.lost_item_id).single(),
        sb.from('items').select('*').eq('id', match.found_item_id).single(),
      ]);
      runRecoveryCoordinationAgent(match as MatchRecord, verId, lostItem as ItemReport, foundItem as ItemReport);
    } else {
      await sb.from('matches').update({ status: 'rejected' }).eq('id', match.id);
      await store.updateItemsStatus([match.lost_item_id, match.found_item_id], 'open');
      runNotificationAgent(
        ver.claimant_id,
        'admin_review',
        'Claim Rejected by Administrator',
        notes?.trim() || 'Your ownership claim could not be verified by the administrator.',
        '/verification',
        match.lost_item_id,
        match.id
      );
    }

    recordAudit(req.user!, `ADMIN_${decision.toUpperCase()}_CLAIM`, 'verification', verId, notes || newStatus);
    res.json({ success: true, status: newStatus });
    return;
  }

  const ver = db.prepare('SELECT * FROM verifications WHERE id = ?').get(verId) as Record<string, unknown> | undefined;
  if (!ver) {
    res.status(404).json({ error: 'Verification not found' });
    return;
  }

  db.prepare('UPDATE verifications SET status = ?, reviewed_by = ?, admin_notes = ?, updated_at = ? WHERE id = ?').run(
    newStatus,
    req.user!.userId,
    notes?.trim() || null,
    now,
    verId
  );

  const match = db.prepare('SELECT * FROM matches WHERE id = ?').get(ver.match_id as string) as unknown as MatchRecord;
  const lostRow = db.prepare('SELECT * FROM items WHERE id = ?').get(match.lost_item_id) as Record<string, unknown>;
  const foundRow = db.prepare('SELECT * FROM items WHERE id = ?').get(match.found_item_id) as Record<string, unknown>;

  if (decision === 'approve') {
    const lostItem = { ...(lostRow as unknown as ItemReport), images: JSON.parse((lostRow.images as string) || '[]') };
    const foundItem = { ...(foundRow as unknown as ItemReport), images: JSON.parse((foundRow.images as string) || '[]') };
    runRecoveryCoordinationAgent(match, verId, lostItem, foundItem);
  } else {
    db.prepare(`UPDATE matches SET status = 'rejected' WHERE id = ?`).run(match.id);
    db.prepare(`UPDATE items SET status = 'open', updated_at = ? WHERE id IN (?, ?)`).run(now, match.lost_item_id, match.found_item_id);
    runNotificationAgent(
      ver.claimant_id as string,
      'admin_review',
      'Claim Rejected by Administrator',
      notes?.trim() || 'Your ownership claim could not be verified by the administrator.',
      '/verification',
      match.lost_item_id,
      match.id
    );
  }

  recordAudit(req.user!, `ADMIN_${decision.toUpperCase()}_CLAIM`, 'verification', verId, notes || newStatus);
  res.json({ success: true, status: newStatus });
});

router.patch('/users/:id/status', async (req, res) => {
  const { status } = req.body as { status?: 'active' | 'suspended' };
  if (!status || !['active', 'suspended'].includes(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  await store.updateUserStatus(String(req.params.id), status);
  recordAudit(req.user!, 'UPDATE_USER_STATUS', 'user', String(req.params.id), `Set user status to ${status}`);
  res.json({ success: true });
});

export default router;
