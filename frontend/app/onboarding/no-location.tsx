import React, { useCallback, useEffect, useRef } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { OnboardingScaffold } from '@/components/ui/OnboardingScaffold';
import { colors, typography } from '@/constants/theme';
import { AppStateRepository, PermissionService } from '@/features/onboarding';
import { AppSettingsRepository } from '@/features/settings';
import { useAppStore } from '@/store/useAppStore';

const locationIllustration = require('../../assets/images/rocket.png');

export default function NoLocationScreen() {
  const router = useRouter();
  const setOnboardingStep = useAppStore((s) => s.setOnboardingStep);
  const setPermissions = useAppStore((s) => s.setPermissions);
  const advancingRef = useRef(false);

  const checkAndAdvance = useCallback(async () => {
    if (advancingRef.current) return;
    const status = await PermissionService.getLocationStatus();
    if (status === 'granted') {
      advancingRef.current = true;
      await AppStateRepository.savePermissions({ locationForeground: 'granted' });
      setPermissions({ locationForeground: 'granted' });
      await AppSettingsRepository.update({ locationEnabled: true });
      await AppStateRepository.setOnboardingStep('notification');
      setOnboardingStep('notification');
      router.replace('/onboarding/notification');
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
    await AppStateRepository.setOnboardingStep('locationRationale');
    setOnboardingStep('locationRationale');
    router.replace('/onboarding/location');
  };

  const handleOpenSettings = async () => {
    await PermissionService.openAppSettings();
  };

  return (
    <OnboardingScaffold
      stepIndex={2}
      title="Lokasi Belum"
      titleAccent="Diaktifkan"
      subtitle="Mangan Yuk membutuhkan izin lokasi aktif agar peta interaktif, Mode Jelajah, dan navigasi kuliner dapat berjalan."
      illustration={locationIllustration}
      illustrationVariant="error"
      onBack={handleBack}
      primaryLabel="Buka Pengaturan"
      onPrimaryPress={handleOpenSettings}
    >
      <View style={styles.warningBanner}>
        <Text style={styles.warningTitle}>Kenapa izin lokasi wajib aktif?</Text>
        <Text style={styles.warningText}>
          • Menampilkan posisimu secara akurat di peta Sudirman Street Food.{'\n'}
          • Mendeteksi otomatis saat kamu mendekati tenant di Mode Jelajah.{'\n'}
          • Memandu arah jalan kaki menuju gerai kuliner pilihanmu.
        </Text>
      </View>

      <View style={styles.noteCard}>
        <Text style={styles.noteLabel}>Cara Mengaktifkan</Text>
        <Text style={styles.noteDescription}>
          Tekan Buka Pengaturan di bawah, pilih Izin lalu Lokasi, kemudian izinkan akses lokasi untuk Mangan Yuk. Setelah aktif, kamu akan otomatis lanjut ke langkah berikutnya.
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
