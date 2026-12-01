import { loadSecure, SECURE_KEYS } from './secure';

// Data paspor & kunjungan disimpan per akun di perangkat yang sama.
// Pemiliknya email, karena id user lokal dibuat ulang setiap login.
const GUEST_OWNER = 'guest';

export type AccountProfile = {
  owner: string;
  displayName: string | null;
};

let cachedProfile: AccountProfile | null = null;
const listeners = new Set<() => void>();

async function readProfileFromSession(): Promise<AccountProfile> {
  try {
    const raw = await loadSecure(SECURE_KEYS.USER_SESSION);
    if (!raw) return { owner: GUEST_OWNER, displayName: null };
    const user = (JSON.parse(raw) as { user?: { email?: unknown; displayName?: unknown } }).user;
    const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : '';
    const displayName =
      typeof user?.displayName === 'string' && user.displayName.trim() ? user.displayName.trim() : null;
    return { owner: email || GUEST_OWNER, displayName };
  } catch {
    return { owner: GUEST_OWNER, displayName: null };
  }
}

export async function currentAccountProfile(): Promise<AccountProfile> {
  cachedProfile ??= await readProfileFromSession();
  return cachedProfile;
}

export async function currentAccountOwner(): Promise<string> {
  return (await currentAccountProfile()).owner;
}

export async function accountScopedKey(baseKey: string): Promise<string> {
  return `${baseKey}:${await currentAccountOwner()}`;
}

/** Dipanggil setelah login, register, atau logout agar data akun lain tidak ikut terbaca. */
export function notifyAccountChanged(): void {
  cachedProfile = null;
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
