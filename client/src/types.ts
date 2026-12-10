export type UserRole = 'user' | 'admin';
export type AiMode = 'gemini' | 'mock';

export type PageKey =
  | 'dashboard'
  | 'report-lost'
  | 'report-found'
  | 'browse'
  | 'matches'
  | 'notifications'
  | 'my-reports'
  | 'verification'
  | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  phone?: string;
  status?: 'active' | 'suspended';
}

export interface ItemReport {
  id: string;
  user_id: string;
  reporter_name?: string;
  type: 'lost' | 'found';
  title: string;
  category: string;
  description: string;
  private_details?: string;
  private_details_redacted?: boolean;
  storage_location?: string | null;
  images: string[];
  location_name: string;
  latitude: number;
  longitude: number;
  occurred_at: string;
  status: 'open' | 'matched' | 'verifying' | 'recovery_scheduled' | 'recovered' | 'flagged';
  ai_mode: AiMode;
  ai_image_analysis?: {
    objectType: string;
    primaryColor: string;
    brand: string;
    condition: string;
    visibleCharacteristics: string[];
    confidence: number;
    mode: AiMode;
    summary: string;
  } | null;
  ai_text_analysis?: {
    category: string;
    brand: string;
    color: string;
    keywords: string[];
    distinguishingFeatures: string[];
    verificationClues: string[];
    mode: AiMode;
    summary: string;
  } | null;
  created_at: string;
}

export interface MatchItem {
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
  status: string;
  created_at: string;
  lost_title: string;
  lost_category: string;
  lost_description: string;
  lost_images: string[];
  lost_location: string;
  lost_occurred_at: string;
  lost_user_name: string;
  found_title: string;
  found_category: string;
  found_description: string;
  found_images: string[];
  found_location: string;
  found_occurred_at: string;
  found_user_name: string;
}

export interface VerificationItem {
  id: string;
  match_id: string;
  claimant_id: string;
  claimant_name: string;
  overall_confidence: number;
  lost_title: string;
  found_title: string;
  lost_images: string[];
  found_images: string[];
  lost_location: string;
  found_location: string;
  questions: Array<{ id: string; question: string }>;
  answers: Record<string, string> | null;
  confidence_score: number | null;
  evaluation_summary: string | null;
  status: 'pending_answers' | 'passed' | 'flagged_for_admin' | 'admin_approved' | 'admin_rejected';
  ai_mode: AiMode;
  admin_notes: string | null;
  updated_at: string;
}

export interface RecoveryItem {
  id: string;
  match_id: string;
  verification_id: string;
  lost_title: string;
  found_title: string;
  owner_name: string;
  finder_name: string;
  suggested_location: string;
  pickup_code: string;
  status: 'coordinating' | 'scheduled' | 'handover_confirmed' | 'cancelled';
  messages: Array<{
    id: string;
    sender_id: string;
    sender_name: string;
    sender_role: string;
    text: string;
    created_at: string;
  }>;
  updated_at: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string;
  is_read: boolean;
  created_at: string;
}

export interface AgentLogItem {
  id: string;
  agent_name: string;
  action: string;
  status: string;
  ai_mode: AiMode;
  duration_ms: number;
  related_item_id: string | null;
  related_match_id: string | null;
  input_summary: string;
  decision_summary: string;
  created_at: string;
}
