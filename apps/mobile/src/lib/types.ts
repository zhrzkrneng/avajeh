export interface Category { id: string; slug: string; title: string }
export interface PublicBook {
  id: string; slug: string; title: string; description: string | null; coverUrl: string | null;
  category: Category | null; publisher: string | null; authors: string[]; narrators: string[]; translators: string[];
  discountPercent: number; priceAudio: number; finalPriceAudio: number; priceBundle: number | null; finalPriceBundle: number | null;
  hasVideo: boolean;
  audio: { durationSeconds: number | null; sizeBytes: number | null; hasPreview: boolean } | null;
  video: { durationSeconds: number | null; sizeBytes: number | null; quality: string | null; hasPreview: boolean } | null;
  previewAudioSeconds: number; previewVideoSeconds: number;
}
export interface Paged<T> { items: T[]; total: number; page: number; limit: number }
export interface LibItem { bookId: string; slug: string; title: string; coverUrl: string | null; package: 'audio' | 'bundle'; purchase: 'audio' | 'bundle' | null; viaSubscription: boolean }
export interface SubStatus { active: { plan: { title: string }; endsAt: string; periodEnd: string; quota: number; used: number; remaining: number } | null; paidUntil: string | null }
export interface Access { purchase: 'audio' | 'bundle' | null; effective: 'audio' | 'bundle' | null; canUpgrade: boolean; upgradePrice: number | null; canRedeem: boolean; subscription: { remaining: number; quota: number } | null }
