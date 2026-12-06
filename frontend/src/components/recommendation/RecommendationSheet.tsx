import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fontFamily } from '@/constants/theme';
import { getPoiById } from '@/features/poi';
import { useExitRecommendation } from '@/features/recommendation/exit';

/** F07: sheet "3 Rekomendasi Berikutnya" setelah exit event. Dipasang sekali di root layout. */
export function RecommendationSheet() {
  const insets = useSafeAreaInsets();
  const { recommendation, dismiss } = useExitRecommendation();

  if (!recommendation) return null;

  const goTo = (poiId: string) => {
    dismiss();
    router.push(`/navigate/${poiId}`);
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={dismiss}>
      <Pressable style={styles.backdrop} onPress={dismiss} accessibilityLabel="Tutup rekomendasi" />
      <View style={[styles.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <View style={styles.handle} />

        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.title}>Mau ke mana lagi?</Text>
            <Text style={styles.subtitle} numberOfLines={2}>
              Setelah {recommendation.fromPoiName}, coba salah satu tenant ini.
            </Text>
          </View>
          <Pressable
            onPress={dismiss}
            hitSlop={8}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel="Tutup"
          >
            <Ionicons name="close" size={22} color="#707070" />
          </Pressable>
        </View>

        {recommendation.items.map((item, index) => {
          const poi = getPoiById(item.poiId);
          return (
            <View key={item.poiId} style={styles.card}>
              <View style={styles.rank}>
                <Text style={styles.rankText}>{index + 1}</Text>
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.poiName} numberOfLines={1}>
                  {item.poiName}
                </Text>
                {poi ? (
                  <Text style={styles.category} numberOfLines={1}>
                    {poi.categoryLabel}
                  </Text>
                ) : null}
                <Text style={styles.reason}>{item.reason}</Text>
              </View>
              <Pressable
                style={styles.goButton}
                onPress={() => goTo(item.poiId)}
                accessibilityRole="button"
                accessibilityLabel={`Jadikan ${item.poiName} tujuan`}
              >
                <Text style={styles.goButtonText}>Jadikan Tujuan</Text>
              </Pressable>
            </View>
          );
        })}

        <Pressable style={styles.laterButton} onPress={dismiss} accessibilityRole="button">
          <Text style={styles.laterText}>Nanti saja</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 48,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FFC999',
    marginBottom: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 4,
  },
  headerText: {
    flex: 1,
    gap: 3,
  },
  closeBtn: {
    padding: 2,
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    lineHeight: 24,
    color: '#1E1E1E',
    includeFontPadding: false,
  },
  subtitle: {
    fontFamily: fontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
    color: '#707070',
    includeFontPadding: false,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: '#FFFBF7',
    borderWidth: 1,
    borderColor: '#FFE4CC',
  },
  rank: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF0DC',
  },
  rankText: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    lineHeight: 18,
    color: '#FF8316',
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  cardBody: {
    flex: 1,
    gap: 3,
  },
  poiName: {
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: '#1E1E1E',
    includeFontPadding: false,
  },
  category: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#707070',
    includeFontPadding: false,
  },
  reason: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 16,
    color: '#FF8316',
    includeFontPadding: false,
  },
  goButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#FF8316',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goButtonText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: '#FFFFFF',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  laterButton: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 20,
    marginTop: 2,
  },
  laterText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
    color: '#707070',
    includeFontPadding: false,
  },
});
