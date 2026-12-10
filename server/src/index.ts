import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { initDatabase, seedDatabaseIfEmpty } from './db.js';
import { getDbMode, isSupabaseEnabled, seedSupabaseIfEmpty } from './supabase.js';
import { getAiMode } from './ai/engine.js';
import authRoutes from './routes/auth.js';
import itemRoutes from './routes/items.js';
import matchRoutes from './routes/matches.js';
import verificationRoutes from './routes/verifications.js';
import notificationRoutes from './routes/notifications.js';
import adminRoutes from './routes/admin.js';
import dashboardRoutes from './routes/dashboard.js';

let initPromise: Promise<void> | null = null;
function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      if (isSupabaseEnabled()) {
        await seedSupabaseIfEmpty();
      } else {
        initDatabase();
        seedDatabaseIfEmpty();
      }
    })().catch((err) => {
      console.error('Initialization error:', err);
      initPromise = null;
    });
  }
  return initPromise;
}

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));
app.use(async (_req, _res, next) => {
  await ensureInitialized();
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', aiMode: getAiMode(), dbMode: getDbMode(), timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/verifications', verificationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(400).json({ error: err.message || 'Unexpected server error' });
});

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`ReclaimAI Server running on http://localhost:${PORT} (DB: ${getDbMode().toUpperCase()} | AI: ${getAiMode().toUpperCase()})`);
  });
}

export default app;
