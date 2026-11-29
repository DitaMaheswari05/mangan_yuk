import {
  computePoiRating,
  INITIAL_POI_RATING,
  PoiRatingStore,
} from '../ratings';
import type { PoiReview } from '../index';

describe('Rating Calculation & Store', () => {
  describe('computePoiRating', () => {
    it('mengembalikan nilai awal 4.0 saat belum ada ulasan', () => {
      expect(computePoiRating()).toBe(4.0);
      expect(computePoiRating([])).toBe(4.0);
      expect(INITIAL_POI_RATING).toBe(4.0);
    });

    it('menghitung rating baru dengan nilai awal 4 sebagai baseline', () => {
      // 1 ulasan bintang 5: (4 + 5) / 2 = 4.5
      expect(computePoiRating([{ rating: 5 }])).toBe(4.5);

      // 1 ulasan bintang 4: (4 + 4) / 2 = 4.0
      expect(computePoiRating([{ rating: 4 }])).toBe(4.0);

      // 1 ulasan bintang 3: (4 + 3) / 2 = 3.5
      expect(computePoiRating([{ rating: 3 }])).toBe(3.5);

      // 2 ulasan (5 dan 4): (4 + 5 + 4) / 3 = 13 / 3 = 4.3
      expect(computePoiRating([{ rating: 5 }, { rating: 4 }])).toBe(4.3);

      // 3 ulasan (5, 5, 5): (4 + 15) / 4 = 19 / 4 = 4.75 -> 4.8
      expect(computePoiRating([{ rating: 5 }, { rating: 5 }, { rating: 5 }])).toBe(4.8);
    });
  });

  describe('PoiRatingStore', () => {
    it('mengembalikan 4.0 default untuk POI tanpa ulasan', () => {
      expect(PoiRatingStore.get('P99')).toBe(4.0);
      expect(PoiRatingStore.getFormatted('P99')).toBe('4.0');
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

      expect(PoiRatingStore.get('P01')).toBe(4.5);
      expect(PoiRatingStore.getFormatted('P01')).toBe('4.5');
      expect(listener).toHaveBeenCalledWith(
        expect.objectContaining({
          P01: 4.5,
        }),
      );

      unsub();
    });
  });
});
