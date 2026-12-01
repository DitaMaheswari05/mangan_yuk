import { VisitRepository } from '@/features/visits';
import { notifyAccountChanged } from '@/storage/account';
import { loadSecure } from '@/storage/secure';
import { PassportReviewApi } from '../api';
import { INITIAL_PASSPORT_STATE, recordStamp } from '../index';

jest.mock('@/storage/secure', () => ({
  SECURE_KEYS: { ACCESS_TOKEN: 'access_token', USER_SESSION: 'user_session' },
  loadSecure: jest.fn(async () => null),
}));

function loginAs(email: string | null) {
  (loadSecure as jest.Mock).mockImplementation(async (key: string) =>
    key === 'user_session' && email ? JSON.stringify({ user: { id: `usr_${Date.now()}`, email } }) : null,
  );
  notifyAccountChanged();
}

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
