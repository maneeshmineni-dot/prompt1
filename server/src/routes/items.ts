import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { db } from '../db.js';
import { getSupabase, isSupabaseEnabled, uploadImageToSupabaseStorage } from '../supabase.js';
import { store } from '../store.js';
import { requireAuth, recordAudit } from '../middleware/auth.js';
import {
  getAiMode,
  runDescriptionAnalysisAgent,
  runImageAnalysisAgent,
  runMatchingAgentForItem,
} from '../ai/engine.js';
import type { ItemReport, ItemType } from '../types.js';

const router = Router();
const UPLOADS_DIR = path.resolve(process.env.VERCEL ? '/tmp' : process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, WEBP, or GIF images are allowed (max 5MB).'));
    }
  },
});

function parseItemRow(row: Record<string, unknown>, includePrivate: boolean): Record<string, unknown> {
  const images = typeof row.images === 'string' ? JSON.parse(row.images || '[]') : row.images || [];
  const aiImage =
    typeof row.ai_image_analysis === 'string'
      ? JSON.parse(row.ai_image_analysis)
      : row.ai_image_analysis || null;
  const aiText =
    typeof row.ai_text_analysis === 'string'
      ? JSON.parse(row.ai_text_analysis)
      : row.ai_text_analysis || null;

  const parsed: Record<string, unknown> = {
    id: row.id,
    user_id: row.user_id,
    reporter_name: row.reporter_name || (row.users as { name?: string } | undefined)?.name || 'Campus User',
    type: row.type,
    title: row.title,
    category: row.category,
    description: row.description,
    storage_location: includePrivate ? row.storage_location : row.storage_location ? 'Secured at designated facility' : null,
    images,
    location_name: row.location_name,
    latitude: row.latitude,
    longitude: row.longitude,
    occurred_at: row.occurred_at,
    status: row.status,
    ai_mode: row.ai_mode,
    ai_image_analysis: aiImage,
    ai_text_analysis: aiText,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  if (includePrivate) {
    parsed.private_details = row.private_details;
  } else {
    parsed.private_details_redacted = Boolean(row.private_details);
    if (parsed.ai_text_analysis && typeof parsed.ai_text_analysis === 'object') {
      (parsed.ai_text_analysis as Record<string, unknown>).verificationClues = ['[Protected for Ownership Verification]'];
    }
  }
  return parsed;
}

// Public / authenticated browse with privacy redaction
router.get('/', requireAuth, async (req, res) => {
  const { type, category, status, q } = req.query as Record<string, string | undefined>;
  const isAdmin = req.user!.role === 'admin';

  if (isSupabaseEnabled()) {
    let query = getSupabase().from('items').select('*, users(name)').order('created_at', { ascending: false });
    if (type && (type === 'lost' || type === 'found')) query = query.eq('type', type);
    if (category && category !== 'All') query = query.eq('category', category);
    if (status && status !== 'All') query = query.eq('status', status);
    const { data, error } = await query;
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    let rows = (data || []) as Array<Record<string, unknown>>;
    if (q?.trim()) {
      const term = q.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          String(r.title).toLowerCase().includes(term) ||
          String(r.description).toLowerCase().includes(term) ||
          String(r.location_name).toLowerCase().includes(term)
      );
    }
    res.json({ items: rows.map((r) => parseItemRow(r, isAdmin || r.user_id === req.user!.userId)) });
    return;
  }

  let sql = `SELECT i.*, u.name as reporter_name FROM items i JOIN users u ON i.user_id = u.id WHERE 1=1`;
  const params: string[] = [];

  if (type && (type === 'lost' || type === 'found')) {
    sql += ` AND i.type = ?`;
    params.push(type);
  }
  if (category && category !== 'All') {
    sql += ` AND i.category = ?`;
    params.push(category);
  }
  if (status && status !== 'All') {
    sql += ` AND i.status = ?`;
    params.push(status);
  }
  if (q?.trim()) {
    sql += ` AND (LOWER(i.title) LIKE ? OR LOWER(i.description) LIKE ? OR LOWER(i.location_name) LIKE ?)`;
    const term = `%${q.trim().toLowerCase()}%`;
    params.push(term, term, term);
  }
  sql += ` ORDER BY i.created_at DESC`;

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  const items = rows.map((r) => parseItemRow(r, isAdmin || r.user_id === req.user!.userId));
  res.json({ items });
});

// My Reports
router.get('/mine', requireAuth, async (req, res) => {
  if (isSupabaseEnabled()) {
    const { data, error } = await getSupabase()
      .from('items')
      .select('*, users(name)')
      .eq('user_id', req.user!.userId)
      .order('created_at', { ascending: false });
    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.json({ items: (data || []).map((r) => parseItemRow(r as Record<string, unknown>, true)) });
    return;
  }

  const rows = db
    .prepare(`SELECT i.*, u.name as reporter_name FROM items i JOIN users u ON i.user_id = u.id WHERE i.user_id = ? ORDER BY i.created_at DESC`)
    .all(req.user!.userId) as Array<Record<string, unknown>>;
  res.json({ items: rows.map((r) => parseItemRow(r, true)) });
});

// Report a Lost or Found Item -> Uploads to Supabase Storage (if enabled) or ./uploads, then runs AI Agents
router.post('/', requireAuth, upload.array('images', 5), async (req, res) => {
  try {
    const {
      type,
      title,
      category,
      description,
      private_details,
      storage_location,
      location_name,
      latitude,
      longitude,
      occurred_at,
    } = req.body as Record<string, string>;

    if (!type || !['lost', 'found'].includes(type) || !title?.trim() || !category?.trim() || !description?.trim() || !location_name?.trim()) {
      res.status(400).json({ error: 'Type, title, category, description, and location are required.' });
      return;
    }
    if (title.trim().length > 160 || description.trim().length > 2000) {
      res.status(400).json({ error: 'Title (max 160 chars) or description (max 2000 chars) exceeds limit.' });
      return;
    }

    const files = (req.files as Express.Multer.File[]) || [];
    const imageUrls: string[] = [];

    for (const f of files) {
      const safeExt = path.extname(f.originalname).toLowerCase() || '.jpg';
      const filename = `item-${Date.now()}-${crypto.randomUUID().slice(0, 6)}${safeExt}`;
      if (isSupabaseEnabled()) {
        const publicUrl = await uploadImageToSupabaseStorage(f.buffer, filename, f.mimetype);
        imageUrls.push(publicUrl);
      } else {
        fs.writeFileSync(path.join(UPLOADS_DIR, filename), f.buffer);
        imageUrls.push(`/uploads/${filename}`);
      }
    }

    const itemId = `itm-${type}-${crypto.randomUUID().slice(0, 6)}`;
    const now = new Date().toISOString();
    const lat = Number(latitude);
    const lng = Number(longitude);
    const safeLat = Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : 37.8719;
    const safeLng = Number.isFinite(lng) && lng >= -180 && lng <= 180 ? lng : -122.2595;
    if (occurred_at && Number.isNaN(Date.parse(occurred_at))) {
      res.status(400).json({ error: 'Invalid occurred_at date format.' });
      return;
    }
    const occurredIso = occurred_at ? new Date(occurred_at).toISOString() : now;
    const aiMode = getAiMode();

    const [imageAnalysis, textResult] = await Promise.all([
      runImageAnalysisAgent(itemId, imageUrls, title.trim(), category.trim()),
      runDescriptionAnalysisAgent(itemId, title.trim(), category.trim(), description.trim(), private_details?.trim() || ''),
    ]);

    const newItem: ItemReport = {
      id: itemId,
      user_id: req.user!.userId,
      type: type as ItemType,
      title: title.trim(),
      category: category.trim(),
      description: description.trim(),
      private_details: private_details?.trim() || '',
      storage_location: storage_location?.trim(),
      images: imageUrls,
      location_name: location_name.trim(),
      latitude: safeLat,
      longitude: safeLng,
      occurred_at: occurredIso,
      status: 'open',
      ai_mode: aiMode,
      ai_image_analysis: imageAnalysis,
      ai_text_analysis: textResult.analysis,
      embedding: textResult.embedding,
      created_at: now,
      updated_at: now,
    };

    await store.createItem(newItem);
    const matches = await runMatchingAgentForItem(newItem);

    recordAudit(req.user!, `CREATE_${type.toUpperCase()}_ITEM`, 'item', itemId, `Reported "${title.trim()}" at ${location_name.trim()}`);

    res.status(201).json({
      item: newItem,
      matchesFound: matches.length,
      matches,
      aiMode,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Failed to create report' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  const itemId = String(req.params.id);
  if (isSupabaseEnabled()) {
    const { data: item } = await getSupabase().from('items').select('id, user_id, title').eq('id', itemId).maybeSingle();
    if (!item) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    if (item.user_id !== req.user!.userId && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Not authorized to delete this report' });
      return;
    }
    await getSupabase().from('items').delete().eq('id', itemId);
    recordAudit(req.user!, 'DELETE_ITEM', 'item', itemId, `Deleted report "${item.title}"`);
    res.json({ success: true });
    return;
  }

  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(itemId) as { id: string; user_id: string; title: string } | undefined;
  if (!item) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  if (item.user_id !== req.user!.userId && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized to delete this report' });
    return;
  }
  db.prepare('DELETE FROM matches WHERE lost_item_id = ? OR found_item_id = ?').run(item.id, item.id);
  db.prepare('DELETE FROM items WHERE id = ?').run(item.id);
  recordAudit(req.user!, 'DELETE_ITEM', 'item', item.id, `Deleted report "${item.title}"`);
  res.json({ success: true });
});

export default router;
