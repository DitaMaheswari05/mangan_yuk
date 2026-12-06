import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import {
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { fontFamily } from '@/constants/theme';
import { CONTENT_ASSETS } from '@/data/assets';
import { formatPoiRating } from '@/features/passport';
import { isOpenAt } from '@/features/poi';
import type { Poi } from '@/types/content';

export type PoiDetailPopupProps = {
  poi: Poi | null;
  distanceM?: number | null;
  rating?: number;
  visited?: boolean;
  onClose: () => void;
  onViewDetail: (poi: Poi) => void;
  onNavigate?: (poi: Poi) => void;
};

function formatRupiah(amount: number): string {
  return `Rp${amount.toLocaleString('id-ID')}`;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

export function PoiDetailPopup({
  poi,
  distanceM = null,
  rating,
  visited = false,
  onClose,
  onViewDetail,
  onNavigate,
}: PoiDetailPopupProps) {
  const openNow = useMemo(() => (poi ? isOpenAt(poi, new Date()) : false), [poi]);

  if (!poi) return null;

  const preferredPhoto =
    poi.photos.find((p) => p.kind === 'food') ??
    poi.photos.find((p) => p.kind === 'tenant') ??
    poi.photos[0];
  const photoSource = preferredPhoto ? CONTENT_ASSETS[preferredPhoto.assetKey] : null;

  const signatureItems = poi.menu.filter((item) => item.isSignature);
  const featuredMenu = (signatureItems.length > 0 ? signatureItems : poi.menu).slice(0, 2);

  const priceRangeLabel =
    poi.priceMinIdr > 0
      ? poi.priceMaxIdr > poi.priceMinIdr
        ? `${formatRupiah(poi.priceMinIdr)} – ${formatRupiah(poi.priceMaxIdr)}`
        : formatRupiah(poi.priceMinIdr)
      : null;

  const descriptionText =
    poi.description ||
    poi.culturalStory ||
    `Temukan sajian khas dari ${poi.name} di kawasan Sudirman Street Food.`;

  return (
    <Modal
      visible={!!poi}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Tutup pop-up tenant"
        />

        <View style={styles.card}>
          {/* Hero Photo */}
          <View style={styles.imageWrapper}>
            {photoSource ? (
              <Image source={photoSource} style={styles.image} resizeMode="cover" />
            ) : (
              <View style={styles.imagePlaceholder}>
                <MaterialCommunityIcons name="storefront-outline" size={48} color="#FF8316" />
              </View>
            )}

            <View style={styles.ratingBadge}>
              <Ionicons name="star" size={13} color="#FFCC24" />
              <Text style={styles.ratingText}>{formatPoiRating(rating)}</Text>
            </View>

            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Tutup"
            >
              <Ionicons name="close" size={18} color="#1E1E1E" />
            </Pressable>

            {visited ? (
              <View style={styles.visitedBadge}>
                <MaterialCommunityIcons name="check-circle" size={13} color="#FFFFFF" />
                <Text style={styles.visitedBadgeText}>Sudah Dikunjungi</Text>
              </View>
            ) : null}
          </View>

          {/* Tenant Details */}
          <View style={styles.body}>
            <View style={styles.titleRow}>
              <View style={styles.titleCol}>
                <Text style={styles.title} numberOfLines={2}>
                  {poi.name}
                </Text>
                <Text style={styles.category} numberOfLines={1}>
                  {poi.categoryLabel}
                </Text>
              </View>
              {distanceM !== null ? (
                <View style={styles.distancePill}>
                  <Ionicons name="location-outline" size={13} color="#FF8316" />
                  <Text style={styles.distanceText}>~{formatDistance(distanceM)}</Text>
                </View>
              ) : null}
            </View>

            {/* Badges: Open status, Halal, Price */}
            <View style={styles.badgeRow}>
              <View
                style={[
                  styles.metaBadge,
                  openNow ? styles.metaBadgeOpen : styles.metaBadgeClosed,
                ]}
              >
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: openNow ? '#2E9E4F' : '#8A8A8A' },
                  ]}
                />
                <Text
                  style={[
                    styles.metaBadgeText,
                    openNow ? styles.metaBadgeTextOpen : styles.metaBadgeTextClosed,
                  ]}
                >
                  {openNow ? 'Buka' : 'Tutup'}
                </Text>
              </View>

              {poi.isHalal !== null ? (
                <View
                  style={[
                    styles.metaBadge,
                    poi.isHalal ? styles.metaBadgeOpen : styles.metaBadgeWarn,
                  ]}
                >
                  <Text
                    style={[
                      styles.metaBadgeText,
                      poi.isHalal ? styles.metaBadgeTextOpen : styles.metaBadgeTextWarn,
                    ]}
                  >
                    {poi.isHalal ? 'Halal' : 'Non-Halal'}
                  </Text>
                </View>
              ) : null}

              {priceRangeLabel ? (
                <View style={[styles.metaBadge, styles.metaBadgeNeutral]}>
                  <Text style={styles.metaBadgeTextNeutral}>{priceRangeLabel}</Text>
                </View>
              ) : null}
            </View>

            {/* Description */}
            <Text style={styles.description} numberOfLines={3}>
              {descriptionText}
            </Text>

            {/* Signature Menu Preview */}
            {featuredMenu.length > 0 ? (
              <View style={styles.menuBox}>
                <Text style={styles.menuHeading}>Menu Andalan</Text>
                {featuredMenu.map((item) => (
                  <View key={item.id} style={styles.menuRow}>
                    <Text style={styles.menuName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.menuPrice}>{formatRupiah(item.priceIdr)}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {/* CTA Row */}
            <View style={styles.actionsRow}>
              {onNavigate ? (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => onNavigate(poi)}
                  accessibilityRole="button"
                  accessibilityLabel={`Navigasi ke ${poi.name}`}
                >
                  <Ionicons name="navigate-outline" size={16} color="#FF8316" />
                  <Text style={styles.secondaryBtnText}>Navigasi</Text>
                </Pressable>
              ) : null}

              <Pressable
                style={styles.primaryBtn}
                onPress={() => onViewDetail(poi)}
                accessibilityRole="button"
                accessibilityLabel={`Lihat detail ${poi.name}`}
              >
                <Text style={styles.primaryBtnText}>Lihat Detail</Text>
                <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    overflow: 'hidden',
    elevation: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
  },
  imageWrapper: {
    width: '100%',
    height: 164,
    backgroundColor: '#FFF4EA',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imagePlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
    elevation: 2,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
  },
  ratingText: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: '#1E1E1E',
    includeFontPadding: false,
  },
  closeBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  visitedBadge: {
    position: 'absolute',
    bottom: 10,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(46, 158, 79, 0.92)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
  },
  visitedBadgeText: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 14,
    color: '#FFFFFF',
    includeFontPadding: false,
  },
  body: {
    padding: 16,
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    lineHeight: 24,
    color: '#1E1E1E',
  },
  category: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#707070',
  },
  distancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFF4EA',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 100,
    marginTop: 2,
  },
  distanceText: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 16,
    color: '#FF8316',
    includeFontPadding: false,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 100,
  },
  metaBadgeOpen: {
    backgroundColor: '#E9F7EE',
  },
  metaBadgeClosed: {
    backgroundColor: '#F0EDED',
  },
  metaBadgeWarn: {
    backgroundColor: '#FFEAEA',
  },
  metaBadgeNeutral: {
    backgroundColor: '#F5F5F5',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  metaBadgeText: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 15,
    includeFontPadding: false,
  },
  metaBadgeTextOpen: {
    color: '#237A3D',
  },
  metaBadgeTextClosed: {
    color: '#666666',
  },
  metaBadgeTextWarn: {
    color: '#B3261E',
  },
  metaBadgeTextNeutral: {
    fontFamily: fontFamily.medium,
    fontSize: 11,
    lineHeight: 15,
    color: '#4D4D4D',
    includeFontPadding: false,
  },
  description: {
    fontFamily: fontFamily.regular,
    fontSize: 13,
    lineHeight: 19,
    color: '#5A5A5A',
  },
  menuBox: {
    backgroundColor: '#FCF9F8',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: '#F0E6DE',
  },
  menuHeading: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: '#FF8316',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  menuName: {
    flex: 1,
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 18,
    color: '#1E1E1E',
  },
  menuPrice: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 18,
    color: '#FF8316',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.2,
    borderColor: '#FF8316',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryBtnText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
    color: '#FF8316',
    includeFontPadding: false,
  },
  primaryBtn: {
    flex: 1.2,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FF8316',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnText: {
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    lineHeight: 20,
    color: '#FFFFFF',
    includeFontPadding: false,
  },
});
