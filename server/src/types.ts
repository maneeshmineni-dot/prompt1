export type UserRole = 'user' | 'admin';

export type ItemType = 'lost' | 'found';

export type ItemStatus =
  | 'open'
  | 'matched'
  | 'verifying'
  | 'recovery_scheduled'
  | 'recovered'
  | 'flagged';

export type AiMode = 'gemini' | 'mock';

export interface User {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  department: string;
  phone?: string;
  status: 'active' | 'suspended';
  created_at: string;
}

export interface ItemReport {
  id: string;
  user_id: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  private_details: string; // Hidden from public browsing; used by Verification Agent
  storage_location?: string; // For found items
  images: string[]; // URLs like /uploads/...
  location_name: string;
  latitude: number;
  longitude: number;
  occurred_at: string;
  status: ItemStatus;
  ai_mode: AiMode;
  ai_image_analysis: ImageAnalysisResult | null;
  ai_text_analysis: TextAnalysisResult | null;
  embedding: number[] | null;
  created_at: string;
  updated_at: string;
}

export interface ImageAnalysisResult {
  objectType: string;
  primaryColor: string;
  brand: string;
  condition: string;
  visibleCharacteristics: string[];
  confidence: number;
  mode: AiMode;
  summary: string;
}

export interface TextAnalysisResult {
  category: string;
  brand: string;
  color: string;
  keywords: string[];
  distinguishingFeatures: string[];
  verificationClues: string[];
  mode: AiMode;
  summary: string;
}

export interface MatchRecord {
  id: string;
  lost_item_id: string;
  found_item_id: string;
  image_score: number;
  description_score: number;
  category_visual_score: number;
  time_score: number;
  location_score: number;
  overall_confidence: number;
  distance_meters: number;
  time_diff_hours: number;
  ai_comparison: string;
  recommended_action: string;
  ai_mode: AiMode;
  status: 'pending' | 'verifying' | 'verified' | 'flagged' | 'rejected' | 'recovered';
  created_at: string;
}

export interface VerificationQuestion {
  id: string;
  question: string;
  hint?: string;
}

export interface VerificationRecord {
  id: string;
  match_id: string;
  claimant_id: string;
  questions: VerificationQuestion[];
  answers: Record<string, string> | null;
  confidence_score: number | null;
  evaluation_summary: string | null;
  status: 'pending_answers' | 'passed' | 'flagged_for_admin' | 'admin_approved' | 'admin_rejected';
  ai_mode: AiMode;
  reviewed_by: string | null;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecoveryRecord {
  id: string;
  match_id: string;
  verification_id: string;
  lost_item_id: string;
  found_item_id: string;
  owner_id: string;
  finder_id: string;
  suggested_location: string;
  pickup_code: string;
  scheduled_time: string | null;
  status: 'coordinating' | 'scheduled' | 'handover_confirmed' | 'cancelled';
  messages: Array<{
    id: string;
    sender_id: string;
    sender_name: string;
    sender_role: string;
    text: string;
    created_at: string;
  }>;
  confirmed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: 'match_found' | 'verification_required' | 'verification_passed' | 'admin_review' | 'recovery_update';
  title: string;
  message: string;
  link: string;
  is_read: boolean;
  created_at: string;
}

export interface AgentLogRecord {
  id: string;
  agent_name:
    | 'Image Analysis Agent'
    | 'Description Analysis Agent'
    | 'Matching Agent'
    | 'Ownership Verification Agent'
    | 'Notification Agent'
    | 'Recovery Coordination Agent';
  action: string;
  status: 'completed' | 'error' | 'skipped';
  ai_mode: AiMode;
  duration_ms: number;
  related_item_id: string | null;
  related_match_id: string | null;
  input_summary: string;
  decision_summary: string;
  created_at: string;
}

export interface AuditLogRecord {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  created_at: string;
}
