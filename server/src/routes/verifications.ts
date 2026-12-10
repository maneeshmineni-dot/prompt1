import { Router } from 'express';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { getSupabase, isSupabaseEnabled } from '../supabase.js';
import { store } from '../store.js';
import { requireAuth, recordAudit } from '../middleware/auth.js';
import {
  evaluateVerificationAnswers,
  generateVerificationQuestions,
  getAiMode,
  runNotificationAgent,
  runRecoveryCoordinationAgent,
} from '../ai/engine.js';
import type { ItemReport, MatchRecord, VerificationQuestion } from '../types.js';

const router = Router();

function toItemReport(row: Record<string, unknown>): ItemReport {
  return {
    ...(row as unknown as ItemReport),
    images: typeof row.images === 'string' ? JSON.parse(row.images || '[]') : (row.images as string[]) || [],
    ai_image_analysis:
      typeof row.ai_image_analysis === 'string'
        ? JSON.parse(row.ai_image_analysis)
        : (row.ai_image_analysis as ItemReport['ai_image_analysis']) || null,
    ai_text_analysis:
      typeof row.ai_text_analysis === 'string'
        ? JSON.parse(row.ai_text_analysis)
        : (row.ai_text_analysis as ItemReport['ai_text_analysis']) || null,
    embedding: [],
  };
}

// List verifications & recoveries relevant to the user (or all for admin)
router.get('/', requireAuth, async (req, res) => {
  const isAdmin = req.user!.role === 'admin';

  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    const [{ data: verRows }, { data: recRows }] = await Promise.all([
      sb
        .from('verifications')
        .select(
          `*,
           claimant:users!verifications_claimant_id_fkey(name),
           match:matches!verifications_match_id_fkey(
             overall_confidence, lost_item_id, found_item_id,
             lost_item:items!matches_lost_item_id_fkey(title, images, location_name, user_id),
             found_item:items!matches_found_item_id_fkey(title, images, location_name, user_id)
           )`
        )
        .order('updated_at', { ascending: false }),
      sb
        .from('recoveries')
        .select(
          `*,
           lost_item:items!recoveries_lost_item_id_fkey(title),
           found_item:items!recoveries_found_item_id_fkey(title),
           owner:users!recoveries_owner_id_fkey(name),
           finder:users!recoveries_finder_id_fkey(name)`
        )
        .order('updated_at', { ascending: false }),
    ]);

    const verifications = (verRows || [])
      .filter((v: Record<string, unknown>) => {
        const m = v.match as Record<string, unknown>;
        const li = m?.lost_item as Record<string, unknown>;
        const fi = m?.found_item as Record<string, unknown>;
        return isAdmin || v.claimant_id === req.user!.userId || li?.user_id === req.user!.userId || fi?.user_id === req.user!.userId;
      })
      .map((v: Record<string, unknown>) => {
        const m = v.match as Record<string, unknown>;
        const li = m?.lost_item as Record<string, unknown>;
        const fi = m?.found_item as Record<string, unknown>;
        return {
          ...v,
          claimant_name: (v.claimant as { name?: string })?.name || 'Claimant',
          overall_confidence: m?.overall_confidence,
          lost_item_id: m?.lost_item_id,
          found_item_id: m?.found_item_id,
          lost_title: li?.title,
          lost_images: li?.images || [],
          lost_location: li?.location_name,
          found_title: fi?.title,
          found_images: fi?.images || [],
          found_location: fi?.location_name,
        };
      });

    const recoveries = (recRows || [])
      .filter((r: Record<string, unknown>) => isAdmin || r.owner_id === req.user!.userId || r.finder_id === req.user!.userId)
      .map((r: Record<string, unknown>) => ({
        ...r,
        lost_title: (r.lost_item as { title?: string })?.title,
        found_title: (r.found_item as { title?: string })?.title,
        owner_name: (r.owner as { name?: string })?.name,
        finder_name: (r.finder as { name?: string })?.name,
      }));

    res.json({ verifications, recoveries });
    return;
  }

  const verifications = db
    .prepare(
      `SELECT v.*, m.overall_confidence, m.lost_item_id, m.found_item_id,
        li.title as lost_title, li.images as lost_images, li.location_name as lost_location, li.user_id as owner_id,
        fi.title as found_title, fi.images as found_images, fi.location_name as found_location, fi.user_id as finder_id,
        u.name as claimant_name
       FROM verifications v
       JOIN matches m ON v.match_id = m.id
       JOIN items li ON m.lost_item_id = li.id
       JOIN items fi ON m.found_item_id = fi.id
       JOIN users u ON v.claimant_id = u.id
       ORDER BY v.updated_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const filteredVerifications = verifications
    .filter((v) => isAdmin || v.claimant_id === req.user!.userId || v.owner_id === req.user!.userId || v.finder_id === req.user!.userId)
    .map((v) => ({
      ...v,
      questions: JSON.parse((v.questions as string) || '[]'),
      answers: v.answers ? JSON.parse(v.answers as string) : null,
      lost_images: JSON.parse((v.lost_images as string) || '[]'),
      found_images: JSON.parse((v.found_images as string) || '[]'),
    }));

  const recoveries = db
    .prepare(
      `SELECT r.*, li.title as lost_title, fi.title as found_title,
        ou.name as owner_name, fu.name as finder_name
       FROM recoveries r
       JOIN items li ON r.lost_item_id = li.id
       JOIN items fi ON r.found_item_id = fi.id
       JOIN users ou ON r.owner_id = ou.id
       JOIN users fu ON r.finder_id = fu.id
       ORDER BY r.updated_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const filteredRecoveries = recoveries
    .filter((r) => isAdmin || r.owner_id === req.user!.userId || r.finder_id === req.user!.userId)
    .map((r) => ({
      ...r,
      messages: JSON.parse((r.messages as string) || '[]'),
    }));

  res.json({ verifications: filteredVerifications, recoveries: filteredRecoveries });
});

// Initiate Ownership Verification for a match
router.post('/initiate', requireAuth, async (req, res) => {
  const { matchId } = req.body as { matchId?: string };
  if (!matchId) {
    res.status(400).json({ error: 'matchId is required' });
    return;
  }

  let match: MatchRecord | undefined;
  let existing: Record<string, unknown> | undefined;
  let lostRow: Record<string, unknown>;
  let foundRow: Record<string, unknown>;

  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    const { data: mData } = await sb.from('matches').select('*').eq('id', matchId).maybeSingle();
    match = (mData as MatchRecord) || undefined;
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    const { data: exData } = await sb.from('verifications').select('*').eq('match_id', matchId).maybeSingle();
    if (exData) {
      res.json({ verification: exData });
      return;
    }
    const [{ data: lData }, { data: fData }] = await Promise.all([
      sb.from('items').select('*').eq('id', match.lost_item_id).single(),
      sb.from('items').select('*').eq('id', match.found_item_id).single(),
    ]);
    lostRow = lData as Record<string, unknown>;
    foundRow = fData as Record<string, unknown>;
  } else {
    match = db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId) as unknown as MatchRecord | undefined;
    if (!match) {
      res.status(404).json({ error: 'Match not found' });
      return;
    }
    existing = db.prepare('SELECT * FROM verifications WHERE match_id = ?').get(matchId) as Record<string, unknown> | undefined;
    if (existing) {
      res.json({
        verification: {
          ...existing,
          questions: JSON.parse((existing.questions as string) || '[]'),
          answers: existing.answers ? JSON.parse(existing.answers as string) : null,
        },
      });
      return;
    }
    lostRow = db.prepare('SELECT * FROM items WHERE id = ?').get(match.lost_item_id) as Record<string, unknown>;
    foundRow = db.prepare('SELECT * FROM items WHERE id = ?').get(match.found_item_id) as Record<string, unknown>;
  }

  const lostItem = toItemReport(lostRow);
  const foundItem = toItemReport(foundRow);
  const questions = await generateVerificationQuestions(match, lostItem, foundItem);
  const verId = `ver-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    await sb.from('verifications').insert({
      id: verId,
      match_id: matchId,
      claimant_id: lostItem.user_id,
      questions,
      answers: null,
      confidence_score: null,
      evaluation_summary: null,
      status: 'pending_answers',
      ai_mode: getAiMode(),
      reviewed_by: null,
      admin_notes: null,
      created_at: now,
      updated_at: now,
    });
    await sb.from('matches').update({ status: 'verifying' }).eq('id', matchId);
  } else {
    db.prepare(
      `INSERT INTO verifications (
        id, match_id, claimant_id, questions, answers, confidence_score, evaluation_summary,
        status, ai_mode, reviewed_by, admin_notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, NULL, NULL, NULL, 'pending_answers', ?, NULL, NULL, ?, ?)`
    ).run(verId, matchId, lostItem.user_id, JSON.stringify(questions), getAiMode(), now, now);
    db.prepare(`UPDATE matches SET status = 'verifying' WHERE id = ?`).run(matchId);
  }

  await store.updateItemsStatus([lostItem.id, foundItem.id], 'verifying');

  runNotificationAgent(
    lostItem.user_id,
    'verification_required',
    `Ownership Verification Ready: ${lostItem.title}`,
    `Please answer ${questions.length} AI-generated questions in Verification Center to confirm ownership.`,
    '/verification',
    lostItem.id,
    matchId
  );

  recordAudit(req.user!, 'INITIATE_VERIFICATION', 'verification', verId, `Initiated verification for match ${matchId}`);

  res.status(201).json({
    verification: {
      id: verId,
      match_id: matchId,
      claimant_id: lostItem.user_id,
      questions,
      answers: null,
      status: 'pending_answers',
      ai_mode: getAiMode(),
    },
  });
});

// Submit answers to verification questions
router.post('/:id/submit', requireAuth, async (req, res) => {
  const { answers } = req.body as { answers?: Record<string, string> };
  if (!answers || Object.keys(answers).length === 0) {
    res.status(400).json({ error: 'Answers are required' });
    return;
  }

  const verId = String(req.params.id);
  let verRow: Record<string, unknown> | undefined;
  let match: MatchRecord;
  let lostItem: ItemReport;
  let foundItem: ItemReport;
  let questions: VerificationQuestion[];

  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    const { data } = await sb.from('verifications').select('*').eq('id', verId).maybeSingle();
    verRow = (data as Record<string, unknown>) || undefined;
    if (!verRow) {
      res.status(404).json({ error: 'Verification not found' });
      return;
    }
    if (verRow.claimant_id !== req.user!.userId && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Only the claimant can submit verification answers' });
      return;
    }
    const { data: mData } = await sb.from('matches').select('*').eq('id', verRow.match_id as string).single();
    match = mData as MatchRecord;
    const [{ data: lData }, { data: fData }] = await Promise.all([
      sb.from('items').select('*').eq('id', match.lost_item_id).single(),
      sb.from('items').select('*').eq('id', match.found_item_id).single(),
    ]);
    lostItem = toItemReport(lData as Record<string, unknown>);
    foundItem = toItemReport(fData as Record<string, unknown>);
    questions = (verRow.questions as VerificationQuestion[]) || [];
  } else {
    verRow = db.prepare('SELECT * FROM verifications WHERE id = ?').get(verId) as Record<string, unknown> | undefined;
    if (!verRow) {
      res.status(404).json({ error: 'Verification not found' });
      return;
    }
    if (verRow.claimant_id !== req.user!.userId && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Only the claimant can submit verification answers' });
      return;
    }
    match = db.prepare('SELECT * FROM matches WHERE id = ?').get(verRow.match_id as string) as unknown as MatchRecord;
    lostItem = toItemReport(db.prepare('SELECT * FROM items WHERE id = ?').get(match.lost_item_id) as Record<string, unknown>);
    foundItem = toItemReport(db.prepare('SELECT * FROM items WHERE id = ?').get(match.found_item_id) as Record<string, unknown>);
    questions = JSON.parse((verRow.questions as string) || '[]') as VerificationQuestion[];
  }

  const evaluation = await evaluateVerificationAnswers(match, lostItem, foundItem, questions, answers);
  const newStatus = evaluation.passed ? 'passed' : 'flagged_for_admin';
  const now = new Date().toISOString();

  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    await sb
      .from('verifications')
      .update({
        answers,
        confidence_score: evaluation.confidenceScore,
        evaluation_summary: evaluation.summary,
        status: newStatus,
        ai_mode: evaluation.mode,
        updated_at: now,
      })
      .eq('id', verId);
  } else {
    db.prepare(
      `UPDATE verifications SET answers = ?, confidence_score = ?, evaluation_summary = ?, status = ?, ai_mode = ?, updated_at = ? WHERE id = ?`
    ).run(JSON.stringify(answers), evaluation.confidenceScore, evaluation.summary, newStatus, evaluation.mode, now, verId);
  }

  let recoveryId: string | null = null;
  if (evaluation.passed) {
    recoveryId = runRecoveryCoordinationAgent(match, verId, lostItem, foundItem);
  } else {
    if (isSupabaseEnabled()) {
      await getSupabase().from('matches').update({ status: 'flagged' }).eq('id', match.id);
    } else {
      db.prepare(`UPDATE matches SET status = 'flagged' WHERE id = ?`).run(match.id);
    }
    await store.updateItemsStatus([lostItem.id, foundItem.id], 'flagged');

    const adminIds = await store.listAdminIds();
    for (const admId of adminIds) {
      runNotificationAgent(
        admId,
        'admin_review',
        `Uncertain Claim Flagged (${evaluation.confidenceScore}%)`,
        `Verification for "${lostItem.title}" scored ${evaluation.confidenceScore}% and requires Administrator review.`,
        '/admin',
        lostItem.id,
        match.id
      );
    }
  }

  recordAudit(req.user!, 'SUBMIT_VERIFICATION', 'verification', verId, `Score ${evaluation.confidenceScore}% -> ${newStatus}`);

  res.json({
    status: newStatus,
    confidenceScore: evaluation.confidenceScore,
    summary: evaluation.summary,
    aiMode: evaluation.mode,
    recoveryId,
  });
});

// Send message in recovery coordination thread
router.post('/recoveries/:id/messages', requireAuth, async (req, res) => {
  const { text } = req.body as { text?: string };
  if (!text?.trim()) {
    res.status(400).json({ error: 'Message text is required' });
    return;
  }

  const recId = String(req.params.id);
  const newMsg = {
    id: `msg-${crypto.randomUUID().slice(0, 6)}`,
    sender_id: req.user!.userId,
    sender_name: req.user!.name,
    sender_role: req.user!.role,
    text: text.trim(),
    created_at: new Date().toISOString(),
  };

  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    const { data: rec } = await sb.from('recoveries').select('*').eq('id', recId).maybeSingle();
    if (!rec) {
      res.status(404).json({ error: 'Recovery thread not found' });
      return;
    }
    if (req.user!.role !== 'admin' && rec.owner_id !== req.user!.userId && rec.finder_id !== req.user!.userId) {
      res.status(403).json({ error: 'Not authorized' });
      return;
    }
    const messages = [...((rec.messages as Array<Record<string, unknown>>) || []), newMsg];
    await sb.from('recoveries').update({ messages, status: 'scheduled', updated_at: new Date().toISOString() }).eq('id', recId);
    res.json({ message: newMsg, messages });
    return;
  }

  const rec = db.prepare('SELECT * FROM recoveries WHERE id = ?').get(recId) as Record<string, unknown> | undefined;
  if (!rec) {
    res.status(404).json({ error: 'Recovery thread not found' });
    return;
  }
  if (req.user!.role !== 'admin' && rec.owner_id !== req.user!.userId && rec.finder_id !== req.user!.userId) {
    res.status(403).json({ error: 'Not authorized' });
    return;
  }

  const messages = JSON.parse((rec.messages as string) || '[]') as Array<Record<string, unknown>>;
  messages.push(newMsg);

  db.prepare(`UPDATE recoveries SET messages = ?, status = 'scheduled', updated_at = ? WHERE id = ?`).run(
    JSON.stringify(messages),
    new Date().toISOString(),
    recId
  );

  res.json({ message: newMsg, messages });
});

// Confirm handover
router.post('/recoveries/:id/confirm-handover', requireAuth, async (req, res) => {
  const recId = String(req.params.id);
  const now = new Date().toISOString();
  const confirmMsg = {
    id: `msg-${crypto.randomUUID().slice(0, 6)}`,
    sender_id: req.user!.userId,
    sender_name: req.user!.name,
    sender_role: req.user!.role,
    text: `Handover confirmed by ${req.user!.name} (${req.user!.role}). Both reports marked as Recovered.`,
    created_at: now,
  };

  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    const { data: rec } = await sb.from('recoveries').select('*').eq('id', recId).maybeSingle();
    if (!rec) {
      res.status(404).json({ error: 'Recovery record not found' });
      return;
    }
    if (req.user!.role !== 'admin' && rec.owner_id !== req.user!.userId && rec.finder_id !== req.user!.userId) {
      res.status(403).json({ error: 'Not authorized' });
      return;
    }
    const messages = [...((rec.messages as Array<Record<string, unknown>>) || []), confirmMsg];
    await sb
      .from('recoveries')
      .update({ status: 'handover_confirmed', confirmed_by: req.user!.userId, messages, updated_at: now })
      .eq('id', recId);
    await sb.from('matches').update({ status: 'recovered' }).eq('id', rec.match_id);
    await store.updateItemsStatus([rec.lost_item_id, rec.found_item_id], 'recovered');

    runNotificationAgent(
      rec.owner_id,
      'recovery_update',
      'Item Successfully Recovered!',
      `Handover confirmed for pickup code ${rec.pickup_code}. Your report is now marked Recovered.`,
      '/my-reports',
      rec.lost_item_id,
      rec.match_id
    );
    recordAudit(req.user!, 'CONFIRM_HANDOVER', 'recovery', recId, `Handover confirmed for match ${rec.match_id}`);
    res.json({ success: true });
    return;
  }

  const rec = db.prepare('SELECT * FROM recoveries WHERE id = ?').get(recId) as Record<string, unknown> | undefined;
  if (!rec) {
    res.status(404).json({ error: 'Recovery record not found' });
    return;
  }
  if (req.user!.role !== 'admin' && rec.owner_id !== req.user!.userId && rec.finder_id !== req.user!.userId) {
    res.status(403).json({ error: 'Not authorized' });
    return;
  }

  const messages = JSON.parse((rec.messages as string) || '[]') as Array<Record<string, unknown>>;
  messages.push(confirmMsg);

  db.prepare(`UPDATE recoveries SET status = 'handover_confirmed', confirmed_by = ?, messages = ?, updated_at = ? WHERE id = ?`).run(
    req.user!.userId,
    JSON.stringify(messages),
    now,
    recId
  );
  db.prepare(`UPDATE items SET status = 'recovered', updated_at = ? WHERE id IN (?, ?)`).run(
    now,
    rec.lost_item_id as string,
    rec.found_item_id as string
  );
  db.prepare(`UPDATE matches SET status = 'recovered' WHERE id = ?`).run(rec.match_id as string);

  runNotificationAgent(
    rec.owner_id as string,
    'recovery_update',
    'Item Successfully Recovered!',
    `Handover confirmed for pickup code ${rec.pickup_code}. Your report is now marked Recovered.`,
    '/my-reports',
    rec.lost_item_id as string,
    rec.match_id as string
  );

  recordAudit(req.user!, 'CONFIRM_HANDOVER', 'recovery', recId, `Handover confirmed for match ${rec.match_id}`);
  res.json({ success: true });
});

export default router;
