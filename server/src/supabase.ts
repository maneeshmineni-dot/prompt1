import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import bcrypt from 'bcryptjs';

let client: SupabaseClient | null = null;

function getSupabaseKey(): string | undefined {
  return process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
}

export function isSupabaseEnabled(): boolean {
  const url = process.env.SUPABASE_URL?.trim();
  const key = getSupabaseKey();
  return Boolean(url && key && url.startsWith('http'));
}

export function getDbMode(): 'supabase' | 'sqlite' {
  return isSupabaseEnabled() ? 'supabase' : 'sqlite';
}

export function getSupabase(): SupabaseClient {
  if (!client) {
    const url = process.env.SUPABASE_URL!.trim();
    const key = getSupabaseKey()!;
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

export async function uploadImageToSupabaseStorage(
  buffer: Buffer,
  filename: string,
  mimeType: string
): Promise<string> {
  const supabase = getSupabase();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'item-images';
  const filePath = `reports/${filename}`;

  const { error } = await supabase.storage.from(bucket).upload(filePath, buffer, {
    contentType: mimeType,
    upsert: false,
  });
  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(filePath);
  return data.publicUrl;
}

export async function seedSupabaseIfEmpty() {
  if (!isSupabaseEnabled()) return;
  const supabase = getSupabase();

  const { count, error } = await supabase.from('users').select('id', { count: 'exact', head: true });
  if (error) {
    console.warn('Supabase seed check skipped (ensure supabase/schema.sql has been executed):', error.message);
    return;
  }
  if ((count ?? 0) > 0) return;

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const passwordHash = bcrypt.hashSync('Demo@1234', 10);

  await supabase.from('users').insert([
    {
      id: 'usr-maya',
      name: 'Maya Chen',
      email: 'maya.chen@university.edu',
      password_hash: passwordHash,
      role: 'user',
      department: 'Computer Science',
      phone: '+1 (555) 234-8811',
      status: 'active',
      created_at: hoursAgo(120),
    },
    {
      id: 'usr-alex',
      name: 'Alex Rivera',
      email: 'alex.rivera@university.edu',
      password_hash: passwordHash,
      role: 'user',
      department: 'Mechanical Engineering',
      phone: '+1 (555) 876-4410',
      status: 'active',
      created_at: hoursAgo(120),
    },
    {
      id: 'usr-admin',
      name: 'Dr. Elena Vance',
      email: 'admin@university.edu',
      password_hash: passwordHash,
      role: 'admin',
      department: 'Campus Security & Operations',
      phone: '+1 (555) 900-1100',
      status: 'active',
      created_at: hoursAgo(120),
    },
  ]);

  await supabase.from('items').insert([
    {
      id: 'itm-lost-1',
      user_id: 'usr-maya',
      type: 'lost',
      title: 'Black Samsung smartphone',
      category: 'Electronics',
      description: 'Black Samsung smartphone with a cracked screen on the bottom-left corner, lost near the college library study tables.',
      private_details: 'Lockscreen wallpaper is a golden retriever at the beach; matte black Spigen case has a small "MC" silver sticker inside.',
      storage_location: null,
      images: ['/uploads/seed-lost-samsung.svg'],
      location_name: 'Main College Library — 2nd Floor',
      latitude: 37.8719,
      longitude: -122.2595,
      occurred_at: hoursAgo(6),
      status: 'matched',
      ai_mode: 'mock',
      created_at: hoursAgo(6),
      updated_at: hoursAgo(6),
    },
    {
      id: 'itm-found-1',
      user_id: 'usr-alex',
      type: 'found',
      title: 'Black smartphone with damaged screen',
      category: 'Electronics',
      description: 'Black smartphone with a damaged screen and dark case, discovered near the library entrance steps.',
      private_details: 'Wallpaper shows a dog on sand; case has initials MC inside.',
      storage_location: 'Main Library Front Security Desk (Locker B4)',
      images: ['/uploads/seed-found-samsung.svg'],
      location_name: 'College Library Entrance',
      latitude: 37.8721,
      longitude: -122.2592,
      occurred_at: hoursAgo(4.5),
      status: 'matched',
      ai_mode: 'mock',
      created_at: hoursAgo(4.5),
      updated_at: hoursAgo(4.5),
    },
  ]);

  await supabase.from('matches').insert([
    {
      id: 'mtc-1',
      lost_item_id: 'itm-lost-1',
      found_item_id: 'itm-found-1',
      image_score: 92,
      description_score: 95,
      category_visual_score: 94,
      time_score: 93,
      location_score: 97,
      overall_confidence: 94,
      distance_meters: 34,
      time_diff_hours: 1.5,
      ai_comparison:
        'Strong multimodal alignment: Both reports describe a black smartphone with a cracked/damaged screen, discovered 34m from the Main College Library within 90 minutes of the loss report.',
      recommended_action: 'Initiate Ownership Verification (ask claimant about lockscreen wallpaper and inner case sticker).',
      ai_mode: 'mock',
      status: 'pending',
      created_at: hoursAgo(4),
    },
  ]);

  await supabase.from('notifications').insert([
    {
      id: 'ntf-1',
      user_id: 'usr-maya',
      type: 'match_found',
      title: '94% AI Match Found: Black Samsung smartphone',
      message: 'Our Matching Agent found a 94% match near College Library Entrance. Review in AI Match Center.',
      link: '/matches',
      is_read: false,
      created_at: hoursAgo(4),
    },
  ]);

  await supabase.from('agent_logs').insert([
    {
      id: 'log-1',
      agent_name: 'Matching Agent',
      action: 'Compute Multimodal Similarity (Supabase)',
      status: 'completed',
      ai_mode: 'mock',
      duration_ms: 145,
      related_item_id: 'itm-found-1',
      related_match_id: 'mtc-1',
      input_summary: 'Compare itm-lost-1 vs itm-found-1',
      decision_summary: 'Ranked Match #1: 94% overall confidence',
      created_at: hoursAgo(4),
    },
  ]);

  console.log('Seeded initial demo data into Supabase.');
}
