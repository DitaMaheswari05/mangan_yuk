import { loadSecure, SECURE_KEYS } from './secure';

// Data paspor & kunjungan disimpan per akun di perangkat yang sama.
// Pemiliknya email, karena id user lokal dibuat ulang setiap login.
const GUEST_OWNER = 'guest';

let cachedOwner: string | null = null;
const listeners = new Set<() => void>();

async function readOwnerFromSession(): Promise<string> {
  try {
    const raw = await loadSecure(SECURE_KEYS.USER_SESSION);
    if (!raw) return GUEST_OWNER;
    const email = (JSON.parse(raw) as { user?: { email?: unknown } }).user?.email;
    return typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : GUEST_OWNER;
  } catch {
    return GUEST_OWNER;
  }
}

export async function currentAccountOwner(): Promise<string> {
  cachedOwner ??= await readOwnerFromSession();
  return cachedOwner;
}

export async function accountScopedKey(baseKey: string): Promise<string> {
  return `${baseKey}:${await currentAccountOwner()}`;
}

/** Dipanggil setelah login, register, atau logout agar data akun lain tidak ikut terbaca. */
export function notifyAccountChanged(): void {
  cachedOwner = null;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // abaikan listener yang error
    }
  });
}

export function onAccountChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
