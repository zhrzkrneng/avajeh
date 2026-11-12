export interface Category { id: string; slug: string; title: string }

export interface PublicBook {
  id: string; slug: string; title: string; description: string | null; coverUrl: string | null;
  category: Category | null; publisher: string | null;
  authors: string[]; narrators: string[]; translators: string[];
  discountPercent: number;
  priceAudio: number; finalPriceAudio: number;
  priceBundle: number | null; finalPriceBundle: number | null;
  hasVideo: boolean;
  audio: { durationSeconds: number | null; sizeBytes: number | null; hasPreview: boolean } | null;
  video: { durationSeconds: number | null; sizeBytes: number | null; quality: string | null; hasPreview: boolean } | null;
  previewAudioSeconds: number; previewVideoSeconds: number;
  publishedAt: string | null;
}

export interface Paged<T> { items: T[]; total: number; page: number; limit: number }

export interface AdminBook {
  id: string; slug: string; title: string; description: string | null; coverUrl: string | null;
  status: 'draft' | 'published'; categoryId: string | null; category: Category | null; publisher: string | null;
  authors: string[]; narrators: string[]; translators: string[];
  priceAudio: number; priceBundle: number | null; discountPercent: number;
  previewAudioSeconds: number; previewVideoSeconds: number;
  audio: { status: string; durationSeconds: number | null; sizeBytes: number | null; quality: string | null; error?: string | null } | null;
  video: { status: string; error?: string | null; durationSeconds: number | null; sizeBytes: number | null; quality: string | null } | null;
  updatedAt: string; publishedAt: string | null;
}
