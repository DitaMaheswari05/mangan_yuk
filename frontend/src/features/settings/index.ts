// Sakelar notifikasi & lokasi di dalam aplikasi. Izin OS tidak bisa dicabut dari app,
// jadi mematikan sakelar berarti app berhenti mengirim notifikasi / membaca GPS.

import { useEffect, useState } from 'react';
import { load, save } from '@/storage/kv';

export type AppSettings = {
  notificationsEnabled: boolean;
  locationEnabled: boolean;
};

export const APP_SETTINGS_KEY = 'manganyuk:app-settings';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  notificationsEnabled: true,
  locationEnabled: true,
};

const listeners = new Set<(settings: AppSettings) => void>();
let cached: AppSettings | null = null;

async function get(): Promise<AppSettings> {
  if (cached) return cached;
  try {
    cached = { ...DEFAULT_APP_SETTINGS, ...(await load<Partial<AppSettings>>(APP_SETTINGS_KEY, {})) };
  } catch {
    cached = { ...DEFAULT_APP_SETTINGS };
  }
  return cached;
}

async function update(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = { ...(await get()), ...patch };
  cached = next;
  try {
    await save(APP_SETTINGS_KEY, next);
  } catch {
    // tetap berlaku untuk sesi ini walau gagal disimpan
  }
  listeners.forEach((listener) => listener(next));
  return next;
}

function subscribe(listener: (settings: AppSettings) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const AppSettingsRepository = { get, update, subscribe };

export function useAppSettings(): AppSettings {
  const [settings, setSettings] = useState<AppSettings>(cached ?? DEFAULT_APP_SETTINGS);

  useEffect(() => {
    let active = true;
    void get().then((s) => {
      if (active) setSettings(s);
    });
    const unsubscribe = subscribe(setSettings);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return settings;
}
