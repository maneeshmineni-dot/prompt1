import crypto from 'node:crypto';
import { db } from './db.js';
import { getSupabase, isSupabaseEnabled } from './supabase.js';
import type {
  AgentLogRecord,
  AuditLogRecord,
  ItemReport,
  MatchRecord,
  NotificationRecord,
  User,
} from './types.js';

function to64Vector(vec: number[]): string | null {
  if (!vec || vec.length === 0) return null;
  const fixed = new Array<number>(64).fill(0);
  for (let i = 0; i < vec.length; i++) {
    fixed[i % 64] += vec[i];
  }
  const norm = Math.sqrt(fixed.reduce((s, v) => s + v * v, 0)) || 1;
  return `[${fixed.map((v) => Number((v / norm).toFixed(5))).join(',')}]`;
}

export const store = {
  // ---------- USERS ----------
  async findUserByEmail(email: string): Promise<User | undefined> {
    const normalized = email.trim().toLowerCase();
    if (isSupabaseEnabled()) {
      const { data } = await getSupabase().from('users').select('*').eq('email', normalized).maybeSingle();
      return (data as User) || undefined;
    }
    return db.prepare('SELECT * FROM users WHERE email = ?').get(normalized) as User | undefined;
  },

  async findUserById(id: string): Promise<User | undefined> {
    if (isSupabaseEnabled()) {
      const { data } = await getSupabase().from('users').select('*').eq('id', id).maybeSingle();
      return (data as User) || undefined;
    }
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
  },

  async createUser(user: User): Promise<void> {
    if (isSupabaseEnabled()) {
      const { error } = await getSupabase().from('users').insert(user);
      if (error) throw new Error(error.message);
      return;
    }
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, department, phone, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(user.id, user.name, user.email, user.password_hash, user.role, user.department, user.phone || null, user.status, user.created_at);
  },

  async listUsers(): Promise<Array<Omit<User, 'password_hash'>>> {
    if (isSupabaseEnabled()) {
      const { data } = await getSupabase()
        .from('users')
        .select('id, name, email, role, department, phone, status, created_at')
        .order('created_at', { ascending: false });
      return (data || []) as Array<Omit<User, 'password_hash'>>;
    }
    return db
      .prepare('SELECT id, name, email, role, department, phone, status, created_at FROM users ORDER BY created_at DESC')
      .all() as unknown as Array<Omit<User, 'password_hash'>>;
  },

  async listAdminIds(): Promise<string[]> {
    if (isSupabaseEnabled()) {
      const { data } = await getSupabase().from('users').select('id').eq('role', 'admin');
      return (data || []).map((r: { id: string }) => r.id);
    }
    const rows = db.prepare(`SELECT id FROM users WHERE role = 'admin'`).all() as Array<{ id: string }>;
    return rows.map((r) => r.id);
  },

  async updateUserStatus(id: string, status: 'active' | 'suspended'): Promise<void> {
    if (isSupabaseEnabled()) {
      await getSupabase().from('users').update({ status }).eq('id', id);
      return;
    }
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, id);
  },

  // ---------- ITEMS ----------
  async createItem(item: ItemReport): Promise<void> {
    if (isSupabaseEnabled()) {
      const { error } = await getSupabase().from('items').insert({
        id: item.id,
        user_id: item.user_id,
        type: item.type,
        title: item.title,
        category: item.category,
        description: item.description,
        private_details: item.private_details,
        storage_location: item.storage_location || null,
        images: item.images,
        location_name: item.location_name,
        latitude: item.latitude,
        longitude: item.longitude,
        occurred_at: item.occurred_at,
        status: item.status,
        ai_mode: item.ai_mode,
        ai_image_analysis: item.ai_image_analysis,
        ai_text_analysis: item.ai_text_analysis,
        embedding: to64Vector(item.embedding || []),
        embedding_raw: item.embedding || [],
        created_at: item.created_at,
        updated_at: item.updated_at,
      });
      if (error) throw new Error(error.message);
      return;
    }
    db.prepare(
      `INSERT INTO items (
        id, user_id, type, title, category, description, private_details, storage_location,
        images, location_name, latitude, longitude, occurred_at, status, ai_mode,
        ai_image_analysis, ai_text_analysis, embedding, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      item.id,
      item.user_id,
      item.type,
      item.title,
      item.category,
      item.description,
      item.private_details,
      item.storage_location || null,
      JSON.stringify(item.images),
      item.location_name,
      item.latitude,
      item.longitude,
      item.occurred_at,
      item.status,
      item.ai_mode,
      JSON.stringify(item.ai_image_analysis),
      JSON.stringify(item.ai_text_analysis),
      JSON.stringify(item.embedding || []),
      item.created_at,
      item.updated_at
    );
  },

  async listOpenCandidates(oppositeType: 'lost' | 'found', excludeId: string): Promise<ItemReport[]> {
    if (isSupabaseEnabled()) {
      const { data } = await getSupabase()
        .from('items')
        .select('*')
        .eq('type', oppositeType)
        .in('status', ['open', 'matched'])
        .neq('id', excludeId);
      return (data || []).map((row: Record<string, unknown>) => ({
        ...(row as unknown as ItemReport),
        embedding: (row.embedding_raw as number[]) || [],
      }));
    }
    const rows = db
      .prepare(`SELECT * FROM items WHERE type = ? AND status IN ('open', 'matched') AND id != ?`)
      .all(oppositeType, excludeId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      ...(row as unknown as ItemReport),
      images: JSON.parse((row.images as string) || '[]'),
      ai_image_analysis: row.ai_image_analysis ? JSON.parse(row.ai_image_analysis as string) : null,
      ai_text_analysis: row.ai_text_analysis ? JSON.parse(row.ai_text_analysis as string) : null,
      embedding: row.embedding ? JSON.parse(row.embedding as string) : [],
    }));
  },

  async updateItemsStatus(ids: string[], status: string): Promise<void> {
    const now = new Date().toISOString();
    if (isSupabaseEnabled()) {
      await getSupabase().from('items').update({ status, updated_at: now }).in('id', ids);
      return;
    }
    const placeholders = ids.map(() => '?').join(',');
    db.prepare(`UPDATE items SET status = ?, updated_at = ? WHERE id IN (${placeholders})`).run(status, now, ...ids);
  },

  // ---------- LOGS & NOTIFICATIONS ----------
  async insertAgentLog(entry: Omit<AgentLogRecord, 'id' | 'created_at'>): Promise<AgentLogRecord> {
    const record: AgentLogRecord = {
      id: `log-${crypto.randomUUID().slice(0, 8)}`,
      created_at: new Date().toISOString(),
      ...entry,
    };
    if (isSupabaseEnabled()) {
      await getSupabase().from('agent_logs').insert(record);
      return record;
    }
    db.prepare(
      `INSERT INTO agent_logs (
        id, agent_name, action, status, ai_mode, duration_ms,
        related_item_id, related_match_id, input_summary, decision_summary, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      record.id,
      record.agent_name,
      record.action,
      record.status,
      record.ai_mode,
      record.duration_ms,
      record.related_item_id,
      record.related_match_id,
      record.input_summary,
      record.decision_summary,
      record.created_at
    );
    return record;
  },

  async insertNotification(n: Omit<NotificationRecord, 'id' | 'created_at' | 'is_read'>): Promise<void> {
    const id = `ntf-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    if (isSupabaseEnabled()) {
      await getSupabase().from('notifications').insert({
        id,
        user_id: n.user_id,
        type: n.type,
        title: n.title,
        message: n.message,
        link: n.link,
        is_read: false,
        created_at: now,
      });
      return;
    }
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, message, link, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(id, n.user_id, n.type, n.title, n.message, n.link, now);
  },

  async insertAuditLog(entry: Omit<AuditLogRecord, 'id' | 'created_at'>): Promise<void> {
    const id = `aud-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    if (isSupabaseEnabled()) {
      await getSupabase().from('audit_logs').insert({ id, ...entry, created_at: now });
      return;
    }
    db.prepare(
      `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, target_type, target_id, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, entry.actor_id, entry.actor_name, entry.actor_role, entry.action, entry.target_type, entry.target_id, entry.details, now);
  },

  async createMatch(match: MatchRecord): Promise<boolean> {
    if (isSupabaseEnabled()) {
      const { data: existing } = await getSupabase()
        .from('matches')
        .select('id')
        .eq('lost_item_id', match.lost_item_id)
        .eq('found_item_id', match.found_item_id)
        .maybeSingle();
      if (existing) return false;
      await getSupabase().from('matches').insert(match);
      return true;
    }
    const existing = db
      .prepare(`SELECT id FROM matches WHERE lost_item_id = ? AND found_item_id = ?`)
      .get(match.lost_item_id, match.found_item_id);
    if (existing) return false;
    db.prepare(
      `INSERT INTO matches (
        id, lost_item_id, found_item_id, image_score, description_score, category_visual_score,
        time_score, location_score, overall_confidence, distance_meters, time_diff_hours,
        ai_comparison, recommended_action, ai_mode, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      match.id,
      match.lost_item_id,
      match.found_item_id,
      match.image_score,
      match.description_score,
      match.category_visual_score,
      match.time_score,
      match.location_score,
      match.overall_confidence,
      match.distance_meters,
      match.time_diff_hours,
      match.ai_comparison,
      match.recommended_action,
      match.ai_mode,
      match.status,
      match.created_at
    );
    return true;
  },
};
