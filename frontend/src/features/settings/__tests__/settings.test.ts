import {
  APP_SETTINGS_KEY,
  AppSettingsRepository,
  DEFAULT_APP_SETTINGS,
} from '../index';
import { save } from '@/storage/kv';

describe('AppSettingsRepository (in-app toggles)', () => {
  beforeEach(async () => {
    await AppSettingsRepository.update({ ...DEFAULT_APP_SETTINGS });
  });

  it('memakai nilai default aktif untuk notifikasi dan lokasi', async () => {
    const current = await AppSettingsRepository.get();
    expect(current).toEqual({
      notificationsEnabled: true,
      locationEnabled: true,
    });
  });

  it('dapat mematikan dan menyalakan notifikasi dan lokasi langsung dari aplikasi', async () => {
    const listener = jest.fn();
    const unsub = AppSettingsRepository.subscribe(listener);

    const afterDisable = await AppSettingsRepository.update({
      notificationsEnabled: false,
      locationEnabled: false,
    });
    expect(afterDisable).toEqual({
      notificationsEnabled: false,
      locationEnabled: false,
    });
    expect(listener).toHaveBeenCalledWith({
      notificationsEnabled: false,
      locationEnabled: false,
    });

    const afterEnableLocation = await AppSettingsRepository.update({ locationEnabled: true });
    expect(afterEnableLocation).toEqual({
      notificationsEnabled: false,
      locationEnabled: true,
    });

    unsub();
  });

  it('tetap konsisten saat update parsial dan tidak menimpa field lain', async () => {
    await save(APP_SETTINGS_KEY, DEFAULT_APP_SETTINGS);
    await AppSettingsRepository.update({ notificationsEnabled: false });
    const current = await AppSettingsRepository.get();
    expect(current.notificationsEnabled).toBe(false);
    expect(current.locationEnabled).toBe(true);
  });
});
