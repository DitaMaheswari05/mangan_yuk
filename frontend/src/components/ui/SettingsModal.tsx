import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fontFamily } from '@/constants/theme';
import {
  AppStateRepository,
  PermissionService,
  type PermStatus,
} from '@/features/onboarding';
import { useAppStore } from '@/store/useAppStore';

type SettingsModalProps = {
  visible: boolean;
  onClose: () => void;
};

export function SettingsModal({ visible, onClose }: SettingsModalProps) {
  const permissions = useAppStore((s) => s.permissions);
  const setPermissions = useAppStore((s) => s.setPermissions);

  const [locationStatus, setLocationStatus] = useState<PermStatus>(permissions.locationForeground);
  const [notificationStatus, setNotificationStatus] = useState<PermStatus>(permissions.notification);
  const [loadingAction, setLoadingAction] = useState<'location' | 'notification' | null>(null);

  // Perbarui status izin saat modal dibuka atau saat kembali dari app settings sistem
  const refreshStatuses = useCallback(async () => {
    try {
      const [loc, notif] = await Promise.all([
        PermissionService.getLocationStatus(),
        PermissionService.getNotificationStatus(),
      ]);
      setLocationStatus((prev) => (prev !== loc ? loc : prev));
      setNotificationStatus((prev) => (prev !== notif ? notif : prev));
      setPermissions({ locationForeground: loc, notification: notif });
      void AppStateRepository.savePermissions({ locationForeground: loc, notification: notif });
    } catch {
      // abaikan fallback
    }
  }, [setPermissions]);

  useEffect(() => {
    let isMounted = true;
    if (visible) {
      void Promise.all([
        PermissionService.getLocationStatus(),
        PermissionService.getNotificationStatus(),
      ]).then(([loc, notif]) => {
        if (!isMounted) return;
        setLocationStatus((prev) => (prev !== loc ? loc : prev));
        setNotificationStatus((prev) => (prev !== notif ? notif : prev));
        setPermissions({ locationForeground: loc, notification: notif });
        void AppStateRepository.savePermissions({ locationForeground: loc, notification: notif });
      });
    }
    return () => {
      isMounted = false;
    };
  }, [visible, setPermissions]);

  useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active' && visible) {
        void refreshStatuses();
      }
    };

    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      sub.remove();
    };
  }, [visible, refreshStatuses]);

  // Handler Edit / Aktifkan Notifikasi
  const handleToggleNotification = async () => {
    setLoadingAction('notification');
    try {
      if (notificationStatus !== 'granted') {
        const res = await PermissionService.requestNotification();
        if (res.ok && res.data === 'granted') {
          setNotificationStatus('granted');
          setPermissions({ notification: 'granted' });
          await AppStateRepository.savePermissions({ notification: 'granted' });
        } else {
          // Jika ditolak oleh OS/pengguna sebelumnya, buka halaman pengaturan sistem
          await PermissionService.openAppSettings();
        }
      } else {
        // Jika sudah aktif, buka pengaturan aplikasi di perangkat untuk mengedit
        await PermissionService.openAppSettings();
      }
    } finally {
      setLoadingAction(null);
    }
  };

  // Handler Edit / Aktifkan Lokasi
  const handleToggleLocation = async () => {
    setLoadingAction('location');
    try {
      if (locationStatus !== 'granted') {
        const res = await PermissionService.requestLocationForeground();
        if (res.ok && res.data === 'granted') {
          setLocationStatus('granted');
          setPermissions({ locationForeground: 'granted' });
          await AppStateRepository.savePermissions({ locationForeground: 'granted' });
        } else {
          // Jika ditolak oleh OS/pengguna sebelumnya, buka halaman pengaturan sistem
          await PermissionService.openAppSettings();
        }
      } else {
        // Jika sudah aktif, buka pengaturan aplikasi di perangkat untuk mengedit
        await PermissionService.openAppSettings();
      }
    } finally {
      setLoadingAction(null);
    }
  };

  const isNotifGranted = notificationStatus === 'granted';
  const isLocGranted = locationStatus === 'granted';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {/* Header Modal */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <View style={styles.accentBadge}>
                <Ionicons name="settings-sharp" size={18} color="#FF8316" />
              </View>
              <View>
                <Text style={styles.title}>Pengaturan</Text>
                <Text style={styles.subtitle}>Kelola izin notifikasi dan lokasi</Text>
              </View>
            </View>
            <Pressable
              style={styles.closeBtn}
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Tutup pengaturan"
            >
              <Ionicons name="close" size={22} color="#8F8F8F" />
            </Pressable>
          </View>

          {/* List Dua Tombol Pengaturan */}
          <View style={styles.content}>
            {/* 1. Tombol Edit / Aktifkan Notifikasi */}
            <View style={styles.settingCard}>
              <View style={styles.iconCircle}>
                <Ionicons
                  name={isNotifGranted ? 'notifications' : 'notifications-outline'}
                  size={24}
                  color="#FF8316"
                />
              </View>
              <View style={styles.settingTextCol}>
                <View style={styles.labelRow}>
                  <Text style={styles.settingName}>Notifikasi</Text>
                  <View
                    style={[
                      styles.statusPill,
                      isNotifGranted ? styles.statusActive : styles.statusInactive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        isNotifGranted ? styles.statusTextActive : styles.statusTextInactive,
                      ]}
                    >
                      {isNotifGranted ? 'Aktif' : 'Nonaktif'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.settingDesc}>
                  Dapatkan info rekomendasi kuliner dan pemberitahuan saat sampai di tenant.
                </Text>
                <Pressable
                  style={[
                    styles.actionBtn,
                    isNotifGranted ? styles.actionBtnEdit : styles.actionBtnActivate,
                  ]}
                  onPress={handleToggleNotification}
                  disabled={loadingAction === 'notification'}
                  accessibilityRole="button"
                  accessibilityLabel="Edit atau aktifkan notifikasi"
                >
                  {loadingAction === 'notification' ? (
                    <ActivityIndicator
                      size="small"
                      color={isNotifGranted ? '#FF8316' : '#FFFFFF'}
                    />
                  ) : (
                    <>
                      <Ionicons
                        name={isNotifGranted ? 'options-outline' : 'notifications-circle'}
                        size={16}
                        color={isNotifGranted ? '#FF8316' : '#FFFFFF'}
                      />
                      <Text
                        style={[
                          styles.actionBtnText,
                          isNotifGranted
                            ? styles.actionBtnTextEdit
                            : styles.actionBtnTextActivate,
                        ]}
                      >
                        {isNotifGranted ? 'Edit Pengaturan Notifikasi' : 'Aktifkan Notifikasi'}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>
            </View>

            {/* 2. Tombol Edit / Aktifkan Lokasi */}
            <View style={styles.settingCard}>
              <View style={styles.iconCircle}>
                <Ionicons
                  name={isLocGranted ? 'location' : 'location-outline'}
                  size={24}
                  color="#FF8316"
                />
              </View>
              <View style={styles.settingTextCol}>
                <View style={styles.labelRow}>
                  <Text style={styles.settingName}>Lokasi (GPS)</Text>
                  <View
                    style={[
                      styles.statusPill,
                      isLocGranted ? styles.statusActive : styles.statusInactive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        isLocGranted ? styles.statusTextActive : styles.statusTextInactive,
                      ]}
                    >
                      {isLocGranted ? 'Aktif' : 'Nonaktif'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.settingDesc}>
                  Digunakan untuk fitur Mode Jelajah, panduan kompas rute, dan deteksi tenant terdekat.
                </Text>
                <Pressable
                  style={[
                    styles.actionBtn,
                    isLocGranted ? styles.actionBtnEdit : styles.actionBtnActivate,
                  ]}
                  onPress={handleToggleLocation}
                  disabled={loadingAction === 'location'}
                  accessibilityRole="button"
                  accessibilityLabel="Edit atau aktifkan lokasi"
                >
                  {loadingAction === 'location' ? (
                    <ActivityIndicator
                      size="small"
                      color={isLocGranted ? '#FF8316' : '#FFFFFF'}
                    />
                  ) : (
                    <>
                      <Ionicons
                        name={isLocGranted ? 'options-outline' : 'navigate-circle'}
                        size={16}
                        color={isLocGranted ? '#FF8316' : '#FFFFFF'}
                      />
                      <Text
                        style={[
                          styles.actionBtnText,
                          isLocGranted
                            ? styles.actionBtnTextEdit
                            : styles.actionBtnTextActivate,
                        ]}
                      >
                        {isLocGranted ? 'Edit Pengaturan Lokasi' : 'Aktifkan Lokasi'}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>
            </View>
          </View>

          {/* Footer Tombol Tutup */}
          <Pressable
            style={styles.closeFooterBtn}
            onPress={onClose}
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
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 0,
    borderRadius: 20,
  },
  statusActive: {
    backgroundColor: '#E6F4EA',
  },
  statusInactive: {
    backgroundColor: '#F1F3F4',
  },
  statusText: {
    fontFamily: fontFamily.bold,
    fontSize: 11,
  },
  statusTextActive: {
    color: '#137333',
  },
  statusTextInactive: {
    color: '#5F6368',
  },
  settingDesc: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    color: '#6B6B6B',
    lineHeight: 16,
    marginBottom: 10,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  actionBtnActivate: {
    backgroundColor: '#FF8316',
  },
  actionBtnEdit: {
    backgroundColor: '#FFF0DC',
    borderWidth: 1,
    borderColor: '#FFD7B5',
    paddingVertical: 4,
  },
  actionBtnText: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
  },
  actionBtnTextActivate: {
    color: '#FFFFFF',
  },
  actionBtnTextEdit: {
    color: '#D96500',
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
