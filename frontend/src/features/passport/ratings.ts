import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import type { PoiReview } from './index';
import { loadPublicReviews } from './publicReviews';

/**
 * Rating POI = rata-rata murni rating ulasan, dibulatkan 1 desimal (sama dengan backend).
 * `undefined` bila belum ada ulasan, supaya UI bisa menampilkan "-" alih-alih angka.
 */
export function computePoiRating(reviews?: { rating: number }[]): number | undefined {
  if (!reviews || reviews.length === 0) return undefined;
  const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
  return Math.round((sum / reviews.length) * 10) / 10;
}

/** Teks rating untuk kartu/badge: "4.5", atau "-" bila belum ada ulasan. */
export function formatPoiRating(rating: number | undefined): string {
  return rating === undefined ? '-' : rating.toFixed(1);
}

type RatingListener = (ratings: Record<string, number>) => void;

type ServerRatingsResponse = {
  ratings: Record<string, { averageRating: number; totalReviews: number }>;
};

/** Jeda minimal antar pengambilan ringkasan rating dari server saat layar dibuka. */
const SERVER_REFRESH_INTERVAL_MS = 60_000;

/**
 * Rating per POI untuk kartu tenant.
 * Sumber utama: ringkasan server (`GET /v1/pois/ratings`, mencakup ulasan semua pengguna).
 * Bila server belum pernah terjangkau, dihitung dari ulasan yang tersimpan di perangkat.
 */
class PoiRatingStoreSingleton {
  private localRatings: Record<string, number> = {};
  private serverRatings: Record<string, number> | null = null;
  private serverFetchedAt = 0;
  private inFlight: Promise<void> | null = null;
  private listeners = new Set<RatingListener>();
  private initialized = false;

  constructor() {
    void this.init();
  }

  private get ratings(): Record<string, number> {
    return this.serverRatings ?? this.localRatings;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    try {
      this.updateWithReviews(await loadPublicReviews());
      this.initialized = true;
    } catch {
      // fallback
    }
  }

  /**
   * Ambil ringkasan rating dari server. `maxAgeMs` melewati request bila data server
   * masih baru. Gagal (offline) → data yang ada tetap dipakai.
   */
  refreshFromServer(options: { maxAgeMs?: number } = {}): Promise<void> {
    const { maxAgeMs = 0 } = options;
    if (this.serverRatings && Date.now() - this.serverFetchedAt < maxAgeMs) return Promise.resolve();
    this.inFlight ??= (async () => {
      try {
        const res = await apiFetch('/pois/ratings');
        if (!res.ok) return;
        const data = (await res.json()) as ServerRatingsResponse;
        const next: Record<string, number> = {};
        for (const [poiId, r] of Object.entries(data.ratings)) next[poiId] = r.averageRating;
        this.serverRatings = next;
        this.serverFetchedAt = Date.now();
        this.emit();
      } catch {
        // offline: tetap pakai data terakhir
      } finally {
        this.inFlight = null;
      }
    })();
    return this.inFlight;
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
      const rating = computePoiRating(list);
      if (rating !== undefined) nextRatings[poiId] = rating;
    }

    this.localRatings = nextRatings;
    if (this.serverRatings) {
      // Ulasan pengguna berubah (tulis/ubah/hapus): ringkasan server juga ikut berubah.
      void this.refreshFromServer();
    } else {
      this.emit();
    }
  }

  get(poiId: string): number | undefined {
    return this.ratings[poiId];
  }

  getFormatted(poiId: string): string {
    return formatPoiRating(this.get(poiId));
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
    const ratings = this.ratings;
    this.listeners.forEach((listener) => {
      try {
        listener(ratings);
      } catch {
        // Abaikan error pada listener komponen unmounted
      }
    });
  }
}

export const PoiRatingStore = new PoiRatingStoreSingleton();

export function getPoiRating(poiId: string): number | undefined {
  return PoiRatingStore.get(poiId);
}

export function getPoiRatingFormatted(poiId: string): string {
  return PoiRatingStore.getFormatted(poiId);
}

export function usePoiRatings(): Record<string, number> {
  const [ratings, setRatings] = useState<Record<string, number>>(PoiRatingStore.getAll());

  useEffect(() => {
    void PoiRatingStore.refreshFromServer({ maxAgeMs: SERVER_REFRESH_INTERVAL_MS });
    return PoiRatingStore.subscribe((nextRatings) => {
      setRatings(nextRatings);
    });
  }, []);

  return ratings;
}

export function usePoiRating(poiId: string): number | undefined {
  const ratings = usePoiRatings();
  return ratings[poiId];
}

export function usePoiRatingFormatted(poiId: string): string {
  return formatPoiRating(usePoiRating(poiId));
}
