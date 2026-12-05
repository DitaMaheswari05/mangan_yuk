import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadSecure } from '@/storage/secure';
import { PreferenceRepository } from '../index';

jest.mock('@/storage/secure', () => ({
  SECURE_KEYS: { ACCESS_TOKEN: 'access_token', REFRESH_TOKEN: 'refresh_token', USER_SESSION: 'user_session' },
  loadSecure: jest.fn(async () => null),
  saveSecure: jest.fn(async () => {}),
  deleteSecure: jest.fn(async () => {}),
}));

const mockFetch = jest.fn();
globalThis.fetch = mockFetch as unknown as typeof fetch;

const res = (status: number, body: unknown = {}) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

const prefs = { tasteTags: ['pedas' as const], foodTypes: ['makanan' as const], halalOnly: true };

describe('PreferenceRepository sinkron server', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    (loadSecure as jest.Mock).mockResolvedValue(null);
  });

  it('mode tamu: simpan lokal saja, tanpa request', async () => {
    await PreferenceRepository.save(prefs);
    expect(mockFetch).not.toHaveBeenCalled();
    const sync = await PreferenceRepository.sync();
    expect(sync.ok && sync.data.tasteTags).toEqual(['pedas']);
  });

  it('login: save() mengirim PUT ke server', async () => {
    (loadSecure as jest.Mock).mockResolvedValue('at');
    mockFetch.mockResolvedValueOnce(res(200));
    await PreferenceRepository.save(prefs);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/auth\/me\/preferences$/),
      expect.objectContaining({ method: 'PUT', body: JSON.stringify(prefs) }),
    );
  });

  it('offline saat save → sync() berikutnya mengirim ulang, bukan menimpa dengan versi server', async () => {
    (loadSecure as jest.Mock).mockResolvedValue('at');
    mockFetch.mockRejectedValueOnce(new Error('offline'));
    await PreferenceRepository.save(prefs);

    mockFetch.mockResolvedValueOnce(res(200));
    const sync = await PreferenceRepository.sync();
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.stringMatching(/\/auth\/me\/preferences$/),
      expect.objectContaining({ method: 'PUT' }),
    );
    expect(sync.ok && sync.data.halalOnly).toBe(true);
  });

  it('sync() tanpa perubahan lokal mengambil preferensi dari server', async () => {
    (loadSecure as jest.Mock).mockResolvedValue('at');
    mockFetch.mockResolvedValueOnce(
      res(200, { tasteTags: ['manis'], foodTypes: ['minuman'], halalOnly: false, updatedAt: '2026-12-05T00:00:00.000Z' }),
    );
    const sync = await PreferenceRepository.sync();
    expect(sync.ok && sync.data).toMatchObject({ tasteTags: ['manis'], foodTypes: ['minuman'], skipped: false });
    const local = await PreferenceRepository.get();
    expect(local.ok && local.data.tasteTags).toEqual(['manis']);
  });
});
