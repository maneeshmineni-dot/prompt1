import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { store } from '../store.js';
import type { UserRole } from '../types.js';

const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');

export interface AuthPayload {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 16) return configured;
  if (process.env.NODE_ENV === 'production' && !process.env.VERCEL) {
    throw new Error('JWT_SECRET environment variable (min 16 chars) is required in production.');
  }
  return configured || EPHEMERAL_DEV_SECRET;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, getJwtSecret()) as AuthPayload;
    const user = await store.findUserById(payload.userId);
    if (!user || user.status !== 'active') {
      res.status(403).json({ error: 'Account is inactive or suspended' });
      return;
    }
    req.user = { ...payload, role: user.role };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required' });
    return;
  }
  next();
}

export function recordAudit(
  actor: AuthPayload,
  action: string,
  targetType: string,
  targetId: string,
  details: string
) {
  store
    .insertAuditLog({
      actor_id: actor.userId,
      actor_name: actor.name,
      actor_role: actor.role,
      action,
      target_type: targetType,
      target_id: targetId,
      details,
    })
    .catch((err) => console.error('Audit log failed:', err));
}
