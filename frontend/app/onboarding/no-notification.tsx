import React, { useCallback, useEffect, useRef } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { OnboardingScaffold } from '@/components/ui/OnboardingScaffold';
import { colors, typography } from '@/constants/theme';
import { AppStateRepository, PermissionService } from '@/features/onboarding';
import { AppSettingsRepository } from '@/features/settings';
import { useAppStore } from '@/store/useAppStore';

const notificationIllustration = require('../../assets/images/person.png');

export default function NoNotificationScreen() {
  const router = useRouter();
  const setOnboardingStep = useAppStore((s) => s.setOnboardingStep);
  const setPermissions = useAppStore((s) => s.setPermissions);
  const advancingRef = useRef(false);

  const checkAndAdvance = useCallback(async () => {
    if (advancingRef.current) return;
    const status = await PermissionService.getNotificationStatus();
    if (status === 'granted') {
      advancingRef.current = true;
      await AppStateRepository.savePermissions({ notification: 'granted' });
      setPermissions({ notification: 'granted' });
      await AppSettingsRepository.update({ notificationsEnabled: true });
      await AppStateRepository.setOnboardingStep('preference');
      setOnboardingStep('preference');
      router.replace('/onboarding/preferences');
    }
  }, [router, setOnboardingStep, setPermissions]);

  useEffect(() => {
    void checkAndAdvance();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void checkAndAdvance();
      }
    });
    return () => sub.remove();
  }, [checkAndAdvance]);

  const handleBack = async () => {
    await AppStateRepository.setOnboardingStep('notification');
    setOnboardingStep('notification');
    router.replace('/onboarding/notification');
  };

  const handleOpenSettings = async () => {
    await PermissionService.openAppSettings();
  };

  return (
    <OnboardingScaffold
      stepIndex={3}
      title="Notifikasi Belum"
      titleAccent="Diaktifkan"
      subtitle="Mangan Yuk membutuhkan izin notifikasi aktif agar cerita kuliner dan status Mode Jelajah dapat muncul otomatis."
      illustration={notificationIllustration}
      illustrationVariant="error"
      onBack={handleBack}
      primaryLabel="Buka Pengaturan"
      onPrimaryPress={handleOpenSettings}
    >
      <View style={styles.warningBanner}>
        <Text style={styles.warningTitle}>Kenapa notifikasi wajib aktif?</Text>
        <Text style={styles.warningText}>
          • Memberi tahu otomatis saat kamu berjalan di dekat tenant legendaris.{'\n'}
          • Menampilkan tombol cepat untuk langsung memutar narasi audio.{'\n'}
          • Menjaga status Mode Jelajah tetap terlihat saat layar terkunci.
        </Text>
      </View>

      <View style={styles.noteCard}>
        <Text style={styles.noteLabel}>Cara Mengaktifkan</Text>
        <Text style={styles.noteDescription}>
          Tekan Buka Pengaturan di bawah, pilih Notifikasi, lalu aktifkan izin notifikasi untuk Mangan Yuk. Setelah aktif, kamu akan otomatis lanjut ke langkah berikutnya.
        </Text>
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  warningBanner: {
    backgroundColor: colors.errorContainer,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.error,
    gap: 6,
  },
  warningTitle: {
    ...typography.textSmBold,
    color: colors.onErrorContainer,
  },
  warningText: {
    ...typography.textXsRegular,
    color: colors.onErrorContainer,
    lineHeight: 18,
  },
  noteCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: 4,
  },
  noteLabel: {
    ...typography.textXsSemibold,
    color: colors.primary,
  },
  noteDescription: {
    ...typography.textXsRegular,
    color: colors.onSurfaceVariant,
  },
});
