-- ReclaimAI Supabase PostgreSQL + pgvector + Storage Schema
-- Run this entire script in your Supabase Dashboard -> SQL Editor.

-- 1. Enable pgvector for semantic & multimodal embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Users table (role-based access control: 'user' | 'admin')
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  department TEXT NOT NULL DEFAULT 'General',
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Lost & Found Items table (with pgvector embedding column)
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('lost', 'found')),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  private_details TEXT NOT NULL DEFAULT '',
  storage_location TEXT,
  images JSONB NOT NULL DEFAULT '[]'::jsonb,
  location_name TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  ai_mode TEXT NOT NULL DEFAULT 'mock',
  ai_image_analysis JSONB,
  ai_text_analysis JSONB,
  embedding VECTOR(64), -- Stores 64-dim mock vector or resized/projected Gemini embedding
  embedding_raw JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_items_type_status ON items(type, status);

-- 4. AI Matches table
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  lost_item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  found_item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  image_score DOUBLE PRECISION NOT NULL,
  description_score DOUBLE PRECISION NOT NULL,
  category_visual_score DOUBLE PRECISION NOT NULL,
  time_score DOUBLE PRECISION NOT NULL,
  location_score DOUBLE PRECISION NOT NULL,
  overall_confidence DOUBLE PRECISION NOT NULL,
  distance_meters DOUBLE PRECISION NOT NULL,
  time_diff_hours DOUBLE PRECISION NOT NULL,
  ai_comparison TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  ai_mode TEXT NOT NULL DEFAULT 'mock',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(lost_item_id, found_item_id)
);

-- 5. Ownership Verifications table
CREATE TABLE IF NOT EXISTS verifications (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  claimant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  questions JSONB NOT NULL,
  answers JSONB,
  confidence_score DOUBLE PRECISION,
  evaluation_summary TEXT,
  status TEXT NOT NULL DEFAULT 'pending_answers',
  ai_mode TEXT NOT NULL DEFAULT 'mock',
  reviewed_by TEXT,
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Recovery Coordination table
CREATE TABLE IF NOT EXISTS recoveries (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  verification_id TEXT NOT NULL REFERENCES verifications(id) ON DELETE CASCADE,
  lost_item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  found_item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id),
  finder_id TEXT NOT NULL REFERENCES users(id),
  suggested_location TEXT NOT NULL,
  pickup_code TEXT NOT NULL,
  scheduled_time TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'coordinating',
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  confirmed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Notifications table
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. AI Agent Execution Logs
CREATE TABLE IF NOT EXISTS agent_logs (
  id TEXT PRIMARY KEY,
  agent_name TEXT NOT NULL,
  action TEXT NOT NULL,
  status TEXT NOT NULL,
  ai_mode TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  related_item_id TEXT,
  related_match_id TEXT,
  input_summary TEXT NOT NULL,
  decision_summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Security Audit Trail
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. pgvector similarity search RPC
CREATE OR REPLACE FUNCTION match_items(
  query_embedding VECTOR(64),
  target_type TEXT,
  match_limit INT DEFAULT 10
)
RETURNS TABLE (
  id TEXT,
  similarity DOUBLE PRECISION
)
LANGUAGE SQL STABLE
AS $$
  SELECT
    items.id,
    1 - (items.embedding <=> query_embedding) AS similarity
  FROM items
  WHERE items.type = target_type
    AND items.status IN ('open', 'matched')
    AND items.embedding IS NOT NULL
  ORDER BY items.embedding <=> query_embedding
  LIMIT match_limit;
$$;

-- 11. Supabase Storage bucket for item photos
INSERT INTO storage.buckets (id, name, public)
VALUES ('item-images', 'item-images', true)
ON CONFLICT (id) DO NOTHING;

-- Allow public read access to item-images bucket
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'objects' AND policyname = 'Public Read item-images'
  ) THEN
    CREATE POLICY "Public Read item-images"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'item-images');
  END IF;
END $$;
