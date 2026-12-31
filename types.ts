export interface Video {
  id: string;
  title: string;
  creator: string;
  image_url: string;
  video_url: string | null;
  poster_url: string | null;
  category: string;
  status: 'pending' | 'approved' | 'hidden';
  likes_count: number;
  comments_count: number;
  views_count: number;
  reports_count: number;
  saves_count?: number;
  created_at: string;
  user_id?: string | null;
  sound_id?: string | null;
  remix_of?: string | null;
  remix_type?: 'duet' | 'stitch' | null;
  allow_remix?: boolean;
  moderation_note?: string | null;
  moderated_at?: string | null;
}

export interface NoorTokUser {
  id: string;
  user_id: string;
  phone: string;
  display_name: string;
  is_admin: boolean;
  created_at: string;
  bio?: string | null;
  avatar_url?: string | null;
}

export interface Wallet {
  id: string;
  user_id: string;
  balance: number;
  created_at: string;
  updated_at: string;
}

export interface Ad {
  id: string;
  company_name: string;
  title: string;
  image_url: string;
  video_url: string | null;
  cta_link: string;
  cta_label: string;
  budget_fcfa: number;
  cost_per_view: number;
  total_views_purchased: number;
  views_count: number;
  remaining_budget: number;
  status: 'pending' | 'approved' | 'rejected' | 'paused' | 'completed';
  payment_method: string;
  payment_status: string;
  earnings_total: number;
  created_at: string;
  updated_at: string;
}
