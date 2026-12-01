// Ulasan dari semua akun di perangkat ini, untuk ditampilkan di halaman tenant & rating.
// Paspor tetap per akun; login masih lokal, jadi ulasan belum tersinkron ke server.

import { load, save } from '@/storage/kv';
import type { PoiReview } from './index';

export const PUBLIC_REVIEWS_KEY = 'reviews.public.v1';

type StoredPublicReview = PoiReview & { ownerKey: string };

export async function loadPublicReviews(): Promise<PoiReview[]> {
  try {
    const stored = await load<StoredPublicReview[]>(PUBLIC_REVIEWS_KEY, []);
    return stored.map(({ ownerKey: _ownerKey, ...review }) => review);
  } catch {
    return [];
  }
}

/** Ganti seluruh ulasan milik `ownerKey` dengan daftar terbaru dari paspornya. */
export async function replaceOwnerPublicReviews(
  ownerKey: string,
  reviews: PoiReview[],
): Promise<PoiReview[]> {
  let stored: StoredPublicReview[] = [];
  try {
    stored = await load<StoredPublicReview[]>(PUBLIC_REVIEWS_KEY, []);
  } catch {
    stored = [];
  }
  const ownIds = new Set(reviews.map((r) => r.id));
  const next: StoredPublicReview[] = [
    ...reviews.map((r) => ({ ...r, ownerKey })),
    ...stored.filter((r) => r.ownerKey !== ownerKey && !ownIds.has(r.id)),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  await save(PUBLIC_REVIEWS_KEY, next);
  return next.map(({ ownerKey: _ownerKey, ...review }) => review);
}
