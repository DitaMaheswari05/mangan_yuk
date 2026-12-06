import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fontFamily } from '@/constants/theme';
import { ExploreModeController } from '@/features/geofence';
import { NotificationService } from '@/features/notifications';
import {
  AppStateRepository,
  PermissionService,
  type PermStatus,
} from '@/features/onboarding';
import { AppSettingsRepository, useAppSettings } from '@/features/settings';
import { useAppStore } from '@/store/useAppStore';

type SettingsModalProps = {
  visible: boolean;
  onClose: () => void;
};

type SettingKind = 'location' | 'notification';

const BLOCKED_MESSAGE: Record<SettingKind, string> = {
  notification:
    'Izin notifikasi sedang diblokir oleh sistem HP. Izinkan notifikasi untuk Mangan Yuk di pengaturan HP, lalu nyalakan lagi.',
  location:
    'Izin lokasi sedang diblokir oleh sistem HP. Izinkan lokasi untuk Mangan Yuk di pengaturan HP, lalu nyalakan lagi.',
};

export function SettingsModal({ visible, onClose }: SettingsModalProps) {
  const permissions = useAppStore((s) => s.permissions);
  const setPermissions = useAppStore((s) => s.setPermissions);
  const appSettings = useAppSettings();
  const walkMode = useAppStore((s) => s.walkMode);
  const setWalkMode = useAppStore((s) => s.setWalkMode);

  const [locationStatus, setLocationStatus] = useState<PermStatus>(permissions.locationForeground);
  const [notificationStatus, setNotificationStatus] = useState<PermStatus>(permissions.notification);
  const [loadingAction, setLoadingAction] = useState<SettingKind | null>(null);
  const [blocked, setBlocked] = useState<SettingKind | null>(null);

  // Izin OS bisa berubah dari luar app, jadi dibaca ulang saat modal dibuka dan saat app kembali aktif.
  const applyStatuses = useCallback(
    ([loc, notif]: [PermStatus, PermStatus]) => {
      setLocationStatus(loc);
      setNotificationStatus(notif);
      setPermissions({ locationForeground: loc, notification: notif });
      void AppStateRepository.savePermissions({ locationForeground: loc, notification: notif });
    },
    [setPermissions],
  );

  const refreshStatuses = useCallback(() => {
    let current = true;
    void Promise.all([
      PermissionService.getLocationStatus(),
      PermissionService.getNotificationStatus(),
    ]).then((statuses) => {
      if (current) applyStatuses(statuses);
    });
    return () => {
      current = false;
    };
  }, [applyStatuses]);

  useEffect(() => {
    if (visible) return refreshStatuses();
  }, [visible, refreshStatuses]);

  const handleClose = () => {
    setBlocked(null);
    onClose();
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active' && visible) refreshStatuses();
    });
    return () => {
      sub.remove();
    };
  }, [visible, refreshStatuses]);

  const ensureNotificationPermission = async (): Promise<boolean> => {
    if (notificationStatus === 'granted') return true;
    const res = await PermissionService.requestNotification();
    const status: PermStatus = res.ok ? res.data : 'denied';
    setNotificationStatus(status);
    setPermissions({ notification: status });
    await AppStateRepository.savePermissions({ notification: status });
    return status === 'granted';
  };

  const ensureLocationPermission = async (): Promise<boolean> => {
    if (locationStatus === 'granted') return true;
    const res = await PermissionService.requestLocationForeground();
    const status: PermStatus = res.ok ? res.data : 'denied';
    setLocationStatus(status);
    setPermissions({ locationForeground: status });
    await AppStateRepository.savePermissions({ locationForeground: status });
    return status === 'granted';
  };

  // Menyalakan hanya memunculkan dialog izin sistem bila perlu; tidak pernah membuka halaman pengaturan Android.
  const handleToggle = async (kind: SettingKind, next: boolean) => {
    setLoadingAction(kind);
    setBlocked(null);
    try {
      if (kind === 'notification') {
        if (!next) {
          await AppSettingsRepository.update({ notificationsEnabled: false });
          await NotificationService.dismissPersistentExploreNotification();
          return;
        }
        if (!(await ensureNotificationPermission())) {
          setBlocked('notification');
          return;
        }
        await AppSettingsRepository.update({ notificationsEnabled: true });
        return;
      }

      if (!next) {
        if (ExploreModeController.isActive()) await ExploreModeController.stop();
        await AppSettingsRepository.update({ locationEnabled: false });
        return;
      }
      if (!(await ensureLocationPermission())) {
        setBlocked('location');
        return;
      }
      await AppSettingsRepository.update({ locationEnabled: true });
    } finally {
      setLoadingAction(null);
    }
  };

  const isNotifOn = appSettings.notificationsEnabled && notificationStatus === 'granted';
  const isLocOn = appSettings.locationEnabled && locationStatus === 'granted';

  const renderSetting = (
    kind: SettingKind | 'walk',
    opts: {
      on: boolean;
      onToggle?: (next: boolean) => void;
      name: string;
      description: string;
      iconOn: keyof typeof Ionicons.glyphMap;
      iconOff: keyof typeof Ionicons.glyphMap;
    },
  ) => (
    <View style={styles.settingCard}>
      <View style={styles.iconCircle}>
        <Ionicons name={opts.on ? opts.iconOn : opts.iconOff} size={24} color="#FF8316" />
      </View>
      <View style={styles.settingTextCol}>
        <View style={styles.labelRow}>
          <Text style={styles.settingName}>{opts.name}</Text>
          {loadingAction === kind ? (
            <ActivityIndicator size="small" color="#FF8316" style={styles.switchSpinner} />
          ) : (
            <Switch
              value={opts.on}
              onValueChange={(next) => {
                if (opts.onToggle) opts.onToggle(next);
                else if (kind !== 'walk') void handleToggle(kind, next);
              }}
              disabled={loadingAction !== null}
              trackColor={{ false: '#D9D9D9', true: '#FFC69D' }}
              thumbColor={opts.on ? '#FF8316' : '#F5F5F5'}
              ios_backgroundColor="#D9D9D9"
              accessibilityLabel={opts.name}
            />
          )}
        </View>
        <Text style={styles.settingDesc}>{opts.description}</Text>
        {kind !== 'walk' && blocked === kind ? <Text style={styles.blockedText}>{BLOCKED_MESSAGE[kind]}</Text> : null}
      </View>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <View style={styles.accentBadge}>
                <Ionicons name="settings-sharp" size={18} color="#FF8316" />
              </View>
              <View>
                <Text style={styles.title}>Pengaturan</Text>
                <Text style={styles.subtitle}>Atur notifikasi, lokasi, dan Mode Jalan</Text>
              </View>
            </View>
            <Pressable
              style={styles.closeBtn}
              onPress={handleClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Tutup pengaturan"
            >
              <Ionicons name="close" size={22} color="#8F8F8F" />
            </Pressable>
          </View>

          <View style={styles.content}>
            {renderSetting('notification', {
              on: isNotifOn,
              name: 'Notifikasi',
              description:
                'Dapatkan info rekomendasi kuliner dan pemberitahuan saat sampai di tenant.',
              iconOn: 'notifications',
              iconOff: 'notifications-off-outline',
            })}
            {renderSetting('location', {
              on: isLocOn,
              name: 'Lokasi (GPS)',
              description:
                'Digunakan untuk Mode Jelajah, panduan kompas rute, dan deteksi tenant terdekat.',
              iconOn: 'location',
              iconOff: 'location-outline',
            })}
            {renderSetting('walk', {
              on: walkMode,
              onToggle: setWalkMode,
              name: 'Mode Jalan',
              description:
                'Putar cerita audio tenant otomatis saat kamu mendekat ketika Mode Jelajah aktif.',
              iconOn: 'walk',
              iconOff: 'walk-outline',
            })}
          </View>

          <Pressable
            style={styles.closeFooterBtn}
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel="Tutup modal pengaturan"
          >
            <Text style={styles.closeFooterBtnText}>Tutup</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F0EDED',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  accentBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFF0DC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    lineHeight: 36,
    color: '#212121',
  },
  subtitle: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 24,
    color: '#8A8A8A',
  },
  closeBtn: {
    padding: 4,
  },
  content: {
    paddingVertical: 16,
    gap: 14,
  },
  settingCard: {
    flexDirection: 'row',
    backgroundColor: '#FCF9F8',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F3EAE3',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFF0DC',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  settingTextCol: {
    flex: 1,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  settingName: {
    fontFamily: fontFamily.bold,
    fontSize: 15,
    color: '#212121',
  },
  switchSpinner: {
    marginRight: 12,
  },
  settingDesc: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    color: '#6B6B6B',
    lineHeight: 16,
  },
  blockedText: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#BA1A1A',
    marginTop: 6,
  },
  closeFooterBtn: {
    backgroundColor: '#FF8316',
    borderRadius: 16,
    paddingVertical: 8,
    alignItems: 'center',
    marginTop: 4,
  },
  closeFooterBtnText: {
    fontFamily: fontFamily.medium,
    fontSize: 16,
    color: '#fff',
  },
});
