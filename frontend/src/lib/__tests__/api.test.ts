import { loadSecure, saveSecure } from '@/storage/secure';
import { apiFetch } from '../api';

jest.mock('@/storage/secure', () => ({
  SECURE_KEYS: { ACCESS_TOKEN: 'access_token', REFRESH_TOKEN: 'refresh_token', USER_SESSION: 'user_session' },
  loadSecure: jest.fn(),
  saveSecure: jest.fn(async () => {}),
  deleteSecure: jest.fn(async () => {}),
}));

const mockFetch = jest.fn();
globalThis.fetch = mockFetch as unknown as typeof fetch;

const jsonResponse = (status: number, body: unknown) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    clone() {
      return this;
    },
  }) as unknown as Response;

describe('apiFetch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const store: Record<string, string> = { access_token: 'old_at', refresh_token: 'old_rt' };
    (loadSecure as jest.Mock).mockImplementation(async (key: string) => store[key] ?? null);
  });

  it('memperbarui token saat TOKEN_EXPIRED lalu mengulang request dengan token baru', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: 'TOKEN_EXPIRED' } }))
      .mockResolvedValueOnce(jsonResponse(200, { tokens: { accessToken: 'new_at', refreshToken: 'new_rt' } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));

    const res = await apiFetch('/passport', {}, 'http://api.test/v1');

    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      'http://api.test/v1/auth/refresh',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ refreshToken: 'old_rt' }) }),
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      3,
      'http://api.test/v1/passport',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer new_at' }) }),
    );
    expect(saveSecure).toHaveBeenCalledWith('refresh_token', 'new_rt');
  });

  it('mengembalikan 401 asli bila refresh ditolak server', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: 'TOKEN_EXPIRED' } }))
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: 'TOKEN_INVALID' } }));

    const res = await apiFetch('/passport', {}, 'http://api.test/v1');

    expect(res.status).toBe(401);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('tidak mencoba refresh untuk error 401 selain TOKEN_EXPIRED', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse(401, { error: { code: 'TOKEN_INVALID' } }));

    const res = await apiFetch('/passport', {}, 'http://api.test/v1');

    expect(res.status).toBe(401);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
