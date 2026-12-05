import { computePoiRating, formatPoiRating, PoiRatingStore } from '../ratings';
import type { PoiReview } from '../index';

jest.mock('@/storage/secure', () => ({
  SECURE_KEYS: { ACCESS_TOKEN: 'access_token', REFRESH_TOKEN: 'refresh_token', USER_SESSION: 'user_session' },
  loadSecure: jest.fn(async () => null),
  saveSecure: jest.fn(async () => {}),
  deleteSecure: jest.fn(async () => {}),
}));

const mockFetch = jest.fn();
globalThis.fetch = mockFetch as unknown as typeof fetch;

const ratingsResponse = (ratings: Record<string, { averageRating: number; totalReviews: number }>) =>
  ({ ok: true, status: 200, json: async () => ({ ratings }) }) as unknown as Response;

const review = (poiId: string, rating: 1 | 2 | 3 | 4 | 5): PoiReview => ({
  id: `${poiId}-${rating}`,
  poiId,
  rating,
  reviewText: null,
  photoPath: null,
  menuItemIds: [],
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
});

describe('Rating Calculation & Store', () => {
  describe('computePoiRating', () => {
    it('mengembalikan undefined saat belum ada ulasan', () => {
      expect(computePoiRating()).toBeUndefined();
      expect(computePoiRating([])).toBeUndefined();
    });

    it('menghitung rata-rata murni, dibulatkan 1 desimal', () => {
      expect(computePoiRating([{ rating: 5 }])).toBe(5);
      expect(computePoiRating([{ rating: 3 }])).toBe(3);
      // (5 + 4) / 2 = 4.5
      expect(computePoiRating([{ rating: 5 }, { rating: 4 }])).toBe(4.5);
      // (5 + 4 + 4) / 3 = 4.333 -> 4.3
      expect(computePoiRating([{ rating: 5 }, { rating: 4 }, { rating: 4 }])).toBe(4.3);
      // (5 + 5 + 4) / 3 = 4.667 -> 4.7
      expect(computePoiRating([{ rating: 5 }, { rating: 5 }, { rating: 4 }])).toBe(4.7);
    });
  });

  describe('formatPoiRating', () => {
    it('menampilkan "-" bila belum ada ulasan, selain itu 1 desimal', () => {
      expect(formatPoiRating(undefined)).toBe('-');
      expect(formatPoiRating(5)).toBe('5.0');
      expect(formatPoiRating(4.3)).toBe('4.3');
    });
  });

  describe('PoiRatingStore', () => {
    it('tanpa ulasan: tidak ada angka rating, tampil "-"', () => {
      expect(PoiRatingStore.get('P99')).toBeUndefined();
      expect(PoiRatingStore.getFormatted('P99')).toBe('-');
    });

    it('memperbarui rating POI saat menerima daftar ulasan dan memicu subscriber', () => {
      const listener = jest.fn();
      const unsub = PoiRatingStore.subscribe(listener);

      const sampleReviews: PoiReview[] = [
        {
          id: 'r1',
          poiId: 'P01',
          rating: 5,
          reviewText: 'Enak',
          photoPath: null,
          menuItemIds: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ];

      PoiRatingStore.updateWithReviews(sampleReviews);

      expect(PoiRatingStore.get('P01')).toBe(5);
      expect(PoiRatingStore.getFormatted('P01')).toBe('5.0');
      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({
          P01: 5,
        }),
      );

      unsub();
    });
  });

  // Urutan penting: PoiRatingStore singleton, dan setelah data server dimuat ia tetap jadi sumber utama.
  describe('PoiRatingStore + ringkasan server', () => {
    beforeEach(() => mockFetch.mockReset());

    it('offline: tetap memakai rating dari ulasan lokal', async () => {
      mockFetch.mockRejectedValueOnce(new Error('offline'));
      PoiRatingStore.updateWithReviews([review('P05', 2)]);
      await PoiRatingStore.refreshFromServer();
      expect(PoiRatingStore.get('P05')).toBe(2);
    });

    it('server menjadi sumber utama, termasuk ulasan pengguna lain', async () => {
      mockFetch.mockResolvedValueOnce(ratingsResponse({ P01: { averageRating: 3.7, totalReviews: 3 } }));
      await PoiRatingStore.refreshFromServer();

      expect(mockFetch).toHaveBeenCalledWith(expect.stringMatching(/\/pois\/ratings$/), expect.anything());
      expect(PoiRatingStore.get('P01')).toBe(3.7);
      // P05 hanya ada di ulasan lokal; server tidak mengenalnya → belum ada rating.
      expect(PoiRatingStore.getFormatted('P05')).toBe('-');
    });

    it('maxAgeMs melewati request bila data server masih baru', async () => {
      await PoiRatingStore.refreshFromServer({ maxAgeMs: 60_000 });
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('ulasan berubah setelah data server ada → ambil ulang ringkasan server', async () => {
      mockFetch.mockResolvedValueOnce(ratingsResponse({ P01: { averageRating: 4, totalReviews: 4 } }));
      PoiRatingStore.updateWithReviews([review('P01', 5)]);
      await PoiRatingStore.refreshFromServer();
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(PoiRatingStore.get('P01')).toBe(4);
    });
  });
});
