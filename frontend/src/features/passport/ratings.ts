import { useEffect, useState } from 'react';
import { accountScopedKey, load, onAccountChanged } from '@/storage';
import type { PoiReview } from './index';

export const INITIAL_POI_RATING = 4.0;
const PASSPORT_STORAGE_KEY = 'passport.v1';

/**
 * Menghitung rating suatu POI.
 * Nilai awal semua rating adalah 4 (bukan nol).
 * Setiap ada ulasan baru, nilai dihitung bertambah dari nilai awal:
 *   (INITIAL_POI_RATING + sum(rating)) / (1 + count(reviews))
 */
export function computePoiRating(reviews?: { rating: number }[]): number {
  if (!reviews || reviews.length === 0) {
    return INITIAL_POI_RATING;
  }
  const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
  return Math.round(((INITIAL_POI_RATING + sum) / (1 + reviews.length)) * 10) / 10;
}

type RatingListener = (ratings: Record<string, number>) => void;

class PoiRatingStoreSingleton {
  private ratings: Record<string, number> = {};
  private listeners = new Set<RatingListener>();
  private initialized = false;

  constructor() {
    void this.init();
    onAccountChanged(() => {
      this.initialized = false;
      void this.init();
    });
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    try {
      const key = await accountScopedKey(PASSPORT_STORAGE_KEY);
      const saved = await load<{ reviews?: PoiReview[] } | null>(key, null);
      this.updateWithReviews(saved?.reviews && Array.isArray(saved.reviews) ? saved.reviews : []);
      this.initialized = true;
    } catch {
      // fallback
    }
  }

  updateWithReviews(reviews: PoiReview[]): void {
    const reviewsByPoi = new Map<string, { rating: number }[]>();
    for (const r of reviews) {
      if (!reviewsByPoi.has(r.poiId)) {
        reviewsByPoi.set(r.poiId, []);
      }
      reviewsByPoi.get(r.poiId)!.push({ rating: r.rating });
    }

    const nextRatings: Record<string, number> = {};
    for (const [poiId, list] of reviewsByPoi.entries()) {
      nextRatings[poiId] = computePoiRating(list);
    }

    this.ratings = nextRatings;
    this.emit();
  }

  get(poiId: string): number {
    return this.ratings[poiId] ?? INITIAL_POI_RATING;
  }

  getFormatted(poiId: string): string {
    return this.get(poiId).toFixed(1);
  }

  getAll(): Record<string, number> {
    return { ...this.ratings };
  }

  subscribe(listener: RatingListener): () => void {
    this.listeners.add(listener);
    listener(this.ratings);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    this.listeners.forEach((listener) => {
      try {
        listener(this.ratings);
      } catch {
        // Abaikan error pada listener komponen unmounted
      }
    });
  }
}

export const PoiRatingStore = new PoiRatingStoreSingleton();

export function getPoiRating(poiId: string): number {
  return PoiRatingStore.get(poiId);
}

export function getPoiRatingFormatted(poiId: string): string {
  return PoiRatingStore.getFormatted(poiId);
}

export function usePoiRatings(): Record<string, number> {
  const [ratings, setRatings] = useState<Record<string, number>>(PoiRatingStore.getAll());

  useEffect(() => {
    return PoiRatingStore.subscribe((nextRatings) => {
      setRatings(nextRatings);
    });
  }, []);

  return ratings;
}

export function usePoiRating(poiId: string): number {
  const ratings = usePoiRatings();
  return ratings[poiId] ?? INITIAL_POI_RATING;
}

export function usePoiRatingFormatted(poiId: string): string {
  const rating = usePoiRating(poiId);
  return rating.toFixed(1);
}
