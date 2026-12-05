import { apiFetch, readApiError } from '@/lib/api';
import type { ErrorCode } from '@/lib/result';
import { notifyAccountChanged } from '@/storage/account';
import { SECURE_KEYS, deleteSecure, loadSecure, saveSecure } from '@/storage/secure';
import type { AuthSession, AuthUser, LoginCredentials, RegisterCredentials } from './types';

const USER_SESSION_KEY = SECURE_KEYS.USER_SESSION;
const ACCESS_TOKEN_KEY = SECURE_KEYS.ACCESS_TOKEN;
const REFRESH_TOKEN_KEY = SECURE_KEYS.REFRESH_TOKEN;
const REMEMBER_ME_EMAIL_KEY = 'manganyuk_remember_me_email';

const NETWORK_MESSAGE = 'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.';

/** Dilempar login/register; `message` sudah siap ditampilkan ke pengguna. */
export class AuthError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

type AuthResponse = {
  user: AuthUser & { emailVerified?: boolean };
  tokens: { accessToken: string; refreshToken: string };
};

/**
 * Kirim request dan lempar AuthError bila gagal. `messages` mengganti pesan server untuk
 * kode error mentah (mis. TOKEN_INVALID) yang tidak cocok ditampilkan apa adanya.
 */
async function send(
  path: string,
  init: { method: string; body?: unknown },
  fallbackMessage: string,
  messages: Record<string, string> = {},
): Promise<Response> {
  let res: Response;
  try {
    res = await apiFetch(path, init);
  } catch {
    throw new AuthError('NETWORK_ERROR', NETWORK_MESSAGE);
  }
  if (!res.ok) {
    const { code, serverCode, message } = await readApiError(res);
    const override = serverCode ? messages[serverCode] : undefined;
    throw new AuthError(code, override ?? message ?? fallbackMessage);
  }
  return res;
}

async function request(path: string, body: unknown, fallbackMessage: string): Promise<AuthResponse> {
  const res = await send(path, { method: 'POST', body }, fallbackMessage);
  return (await res.json()) as AuthResponse;
}

async function persistSession(data: AuthResponse, rememberMe: boolean): Promise<AuthSession> {
  const session: AuthSession = {
    user: {
      id: data.user.id,
      email: data.user.email,
      displayName: data.user.displayName,
      createdAt: data.user.createdAt,
    },
    tokens: data.tokens,
    rememberMe,
  };
  await saveSecure(USER_SESSION_KEY, JSON.stringify(session));
  await saveSecure(ACCESS_TOKEN_KEY, data.tokens.accessToken);
  await saveSecure(REFRESH_TOKEN_KEY, data.tokens.refreshToken);
  notifyAccountChanged();
  return session;
}

async function clearSession(): Promise<void> {
  await deleteSecure(USER_SESSION_KEY);
  await deleteSecure(ACCESS_TOKEN_KEY);
  await deleteSecure(REFRESH_TOKEN_KEY);
}

export const AuthService = {
  /**
   * Mengambil sesi login tersimpan dari SecureStore.
   * Sesi lama buatan versi offline (token `_local`, tidak dikenal server) dibuang agar pengguna masuk ulang.
   */
  async getStoredSession(): Promise<AuthSession | null> {
    try {
      const sessionRaw = await loadSecure(USER_SESSION_KEY);
      if (!sessionRaw) return null;
      const session = JSON.parse(sessionRaw) as AuthSession;
      const refreshToken = await loadSecure(REFRESH_TOKEN_KEY);
      if (!refreshToken || refreshToken.endsWith('_local')) {
        await clearSession();
        notifyAccountChanged();
        return null;
      }
      return session;
    } catch {
      return null;
    }
  },

  /**
   * Mengambil email yang disimpan untuk opsi 'Ingat Saya'.
   */
  async getSavedEmail(): Promise<string | null> {
    try {
      return await loadSecure(REMEMBER_ME_EMAIL_KEY);
    } catch {
      return null;
    }
  },

  /** Login ke backend (`POST /v1/auth/login`). */
  async login(credentials: LoginCredentials): Promise<AuthSession> {
    const email = credentials.email.trim().toLowerCase();
    const data = await request(
      '/auth/login',
      { email, password: credentials.password },
      'Gagal masuk. Silakan coba lagi.',
    );
    const session = await persistSession(data, credentials.rememberMe ?? false);

    if (credentials.rememberMe) {
      await saveSecure(REMEMBER_ME_EMAIL_KEY, email);
    } else {
      await deleteSecure(REMEMBER_ME_EMAIL_KEY);
    }
    return session;
  },

  /** Pendaftaran akun baru di backend (`POST /v1/auth/register`). */
  async register(credentials: RegisterCredentials): Promise<AuthSession> {
    const data = await request(
      '/auth/register',
      {
        email: credentials.email.trim().toLowerCase(),
        password: credentials.password,
        displayName: credentials.username.trim(),
      },
      'Gagal mendaftar. Silakan coba lagi.',
    );
    return persistSession(data, true);
  },

  /**
   * Menghapus akun di server (`DELETE /v1/auth/me`), lalu sesi lokal.
   * Data lokal lain (paspor, preferensi) dibersihkan pemanggil lewat clearAllUserData.
   */
  async deleteAccount(password: string): Promise<void> {
    await send(
      '/auth/me',
      { method: 'DELETE', body: { password } },
      'Gagal menghapus akun. Silakan coba lagi.',
      { INVALID_CREDENTIALS: 'Kata sandi salah.' },
    );
    await clearSession();
    notifyAccountChanged();
  },

  /**
   * Logout: mencabut refresh token di server (best effort, tetap keluar walau offline)
   * lalu menghapus sesi lokal.
   */
  async logout(): Promise<void> {
    const refreshToken = await loadSecure(REFRESH_TOKEN_KEY);
    if (refreshToken) {
      try {
        await apiFetch('/auth/logout', { method: 'POST', body: { refreshToken } });
      } catch {
        // Offline: sesi server akan kedaluwarsa sendiri.
      }
    }
    await clearSession();
    notifyAccountChanged();
  },
};
