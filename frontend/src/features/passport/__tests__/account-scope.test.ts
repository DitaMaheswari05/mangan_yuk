import { VisitRepository } from '@/features/visits';
import { notifyAccountChanged } from '@/storage/account';
import { loadSecure } from '@/storage/secure';
import { PassportReviewApi } from '../api';
import { INITIAL_PASSPORT_STATE, recordStamp } from '../index';

jest.mock('@/storage/secure', () => ({
  SECURE_KEYS: { ACCESS_TOKEN: 'access_token', USER_SESSION: 'user_session' },
  loadSecure: jest.fn(async () => null),
}));

function loginAs(email: string | null, displayName?: string) {
  (loadSecure as jest.Mock).mockImplementation(async (key: string) =>
    key === 'user_session' && email
      ? JSON.stringify({ user: { id: `usr_${Date.now()}`, email, displayName } })
      : null,
  );
  notifyAccountChanged();
}

describe('Ulasan antar akun', () => {
  it('ulasan akun A terlihat oleh akun B di halaman tenant, tapi tidak masuk paspor B', async () => {
    loginAs('ani@example.com', 'Ani');
    const submitted = await PassportReviewApi.submitReview({ poiId: 'P03', rating: 5, reviewText: 'Enak!' });
    expect(submitted.ok).toBe(true);
    if (submitted.ok) expect(submitted.data.review.userDisplayName).toBe('Ani');

    loginAs('budi@example.com', 'Budi');
    const tenant = await PassportReviewApi.getPoiReviews('P03', 'http://api.invalid/v1');
    expect(tenant.ok).toBe(true);
    if (tenant.ok) {
      expect(tenant.data.reviews.map((r) => r.userDisplayName)).toContain('Ani');
      expect(tenant.data.stats.totalReviews).toBe(1);
    }
    expect((await PassportReviewApi.loadLocalPassport()).reviews).toEqual([]);
  });

  it('ulasan yang dihapus pemiliknya ikut hilang dari halaman tenant', async () => {
    loginAs('ani@example.com', 'Ani');
    const submitted = await PassportReviewApi.submitReview({ poiId: 'P04', rating: 4 });
    if (!submitted.ok) throw new Error('submit gagal');
    await PassportReviewApi.deleteReview(submitted.data.review.id, 'http://api.invalid/v1');

    loginAs('budi@example.com', 'Budi');
    const tenant = await PassportReviewApi.getPoiReviews('P04', 'http://api.invalid/v1');
    if (tenant.ok) expect(tenant.data.reviews).toHaveLength(0);
  });
});

describe('Paspor & riwayat kunjungan per akun', () => {
  it('akun lain di perangkat yang sama tidak melihat stempel & kunjungan akun sebelumnya', async () => {
    loginAs('dita@example.com');
    await PassportReviewApi.saveLocalPassport(recordStamp(INITIAL_PASSPORT_STATE, 'P01'));
    await VisitRepository.markVisited('P01');

    loginAs('budi@example.com');
    expect((await PassportReviewApi.loadLocalPassport()).stamps).toEqual({});
    expect(await VisitRepository.getAll()).toEqual({});

    loginAs('Dita@Example.com');
    expect(Object.keys((await PassportReviewApi.loadLocalPassport()).stamps)).toEqual(['P01']);
    expect(await VisitRepository.isVisited('P01')).toBe(true);
  });

  it('mode tamu memakai penyimpanan terpisah dari akun yang login', async () => {
    loginAs('dita@example.com');
    await VisitRepository.markVisited('P02');

    loginAs(null);
    expect(await VisitRepository.isVisited('P02')).toBe(false);
  });
});
