import AsyncStorage from '@react-native-async-storage/async-storage';
import { notifyAccountChanged } from './account';
import { clearAllSecureData } from './secure';

export * from './secure';
export * from './account';
export * from './kv';

/**
 * OWASP M9 & M6: Menghapus seluruh data lokal pengguna (AsyncStorage & SecureStore)
 * saat logout atau permintaan pembersihan data privasi.
 */
export async function clearAllUserData(): Promise<void> {
  try {
    await AsyncStorage.clear();
  } catch {
    // Abaikan kegagalan storage
  }
  await clearAllSecureData();
  notifyAccountChanged();
}
