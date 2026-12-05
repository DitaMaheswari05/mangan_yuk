// Client HTTP ke backend Mangan Yuk (/v1). Menyisipkan access token dan memperbarui token
// otomatis lewat /auth/refresh saat server membalas TOKEN_EXPIRED (access token berlaku 15 menit).

import { deleteSecure, loadSecure, saveSecure, SECURE_KEYS } from '@/storage/secure';
import type { ErrorCode } from './result';

// `||` (bukan `??`): EXPO_PUBLIC_API_URL kosong di .env terbaca sebagai string kosong.
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') || 'http://localhost:3000/v1';

export type ApiErrorBody = { error?: { code?: string; message?: string } };

export function mapApiErrorCode(code?: string): ErrorCode {
  switch (code) {
    case 'PAYLOAD_TOO_LARGE':
      return 'VALIDATION_ERROR';
    case 'VALIDATION_ERROR':
    case 'NOT_FOUND':
    case 'RATE_LIMITED':
    case 'INVALID_CREDENTIALS':
    case 'EMAIL_TAKEN':
      return code;
    case 'FORBIDDEN':
      return 'PERMISSION_DENIED';
    case 'TOKEN_EXPIRED':
    case 'TOKEN_INVALID':
    case 'REFRESH_REUSE_DETECTED':
      return 'SESSION_EXPIRED';
    default:
      return 'NETWORK_ERROR';
  }
}

/** `serverCode` = kode asli backend (mis. TOKEN_INVALID), `code` = padanannya di sisi app. */
export async function readApiError(
  res: Response,
): Promise<{ code: ErrorCode; serverCode?: string; message?: string }> {
  const body = (await res.json().catch(() => null)) as ApiErrorBody | null;
  return { code: mapApiErrorCode(body?.error?.code), serverCode: body?.error?.code, message: body?.error?.message };
}

export async function hasAuthToken(): Promise<boolean> {
  return Boolean(await loadSecure(SECURE_KEYS.ACCESS_TOKEN));
}

let refreshing: Promise<string | null> | null = null;

/** Satu refresh untuk semua request yang kedaluwarsa bersamaan (refresh token dirotasi server). */
function refreshAccessToken(baseUrl: string): Promise<string | null> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await loadSecure(SECURE_KEYS.REFRESH_TOKEN);
      if (!refreshToken) return null;
      const res = await fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        // Server menolak refresh token: sesi tidak bisa dipulihkan, pengguna harus masuk lagi.
        if (res.status === 401) {
          await deleteSecure(SECURE_KEYS.ACCESS_TOKEN);
          await deleteSecure(SECURE_KEYS.REFRESH_TOKEN);
        }
        return null;
      }
      const { tokens } = (await res.json()) as { tokens: { accessToken: string; refreshToken: string } };
      await saveSecure(SECURE_KEYS.ACCESS_TOKEN, tokens.accessToken);
      await saveSecure(SECURE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
      return tokens.accessToken;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function isTokenExpired(res: Response): Promise<boolean> {
  if (res.status !== 401 || typeof res.clone !== 'function') return false;
  try {
    const body = (await res.clone().json()) as ApiErrorBody | null;
    return body?.error?.code === 'TOKEN_EXPIRED';
  } catch {
    return false;
  }
}

/**
 * fetch ke `${baseUrl}${path}` dengan Bearer token (bila ada). `body` dikirim sebagai JSON;
 * `raw` untuk body biner (mis. foto) dengan Content-Type sendiri.
 * Melempar error jaringan apa adanya; respons non-2xx dikembalikan ke pemanggil.
 */
export async function apiFetch(
  path: string,
  init: { method?: string; body?: unknown; raw?: { body: Blob; contentType: string } } = {},
  baseUrl: string = API_BASE_URL,
): Promise<Response> {
  const send = (token: string | null) =>
    fetch(`${baseUrl}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        'Content-Type': init.raw?.contentType ?? 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(init.raw
        ? { body: init.raw.body }
        : init.body === undefined
          ? {}
          : { body: JSON.stringify(init.body) }),
    });

  const token = await loadSecure(SECURE_KEYS.ACCESS_TOKEN);
  const res = await send(token);
  if (!token || !(await isTokenExpired(res))) return res;

  const fresh = await refreshAccessToken(baseUrl);
  return fresh ? send(fresh) : res;
}
