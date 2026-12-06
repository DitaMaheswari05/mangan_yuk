import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Image,
  Keyboard,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { CameraRef } from '@maplibre/maplibre-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OsmMap } from '@/components/map/OsmMap';
import { PoiDetailPopup } from '@/components/map/PoiDetailPopup';
import { NarrationPlayer } from '@/components/poi/NarrationPlayer';
import { INITIAL_CAMERA, RECENTER_ZOOM } from '@/constants/map';
import { colors, fontFamily, typography } from '@/constants/theme';
import areaJson from '@/data/area.json';
import { CONTENT_ASSETS } from '@/data/assets';
import { ExploreModeController, getNearbyPoisSorted } from '@/features/geofence';
import { haversineM, useUserLocation } from '@/features/location';
import { AppStateRepository, PermissionService } from '@/features/onboarding';
import { filterByHalalPreference, getAll, getPois } from '@/features/poi';
import { getSearchSuggestions } from '@/features/search';
import { AppSettingsRepository } from '@/features/settings';
import { useVisitedPoiIds } from '@/features/visits';
import { formatPoiRating, usePoiRatings } from '@/features/passport';
import { useAppStore } from '@/store/useAppStore';
import type { Poi } from '@/types/content';

const SCREEN_WIDTH = Dimensions.get('window').width;
const SCREEN_HEIGHT = Dimensions.get('window').height;
const CAROUSEL_CARD_WIDTH = 189;
const CAROUSEL_CARD_GAP = 16;
const CAROUSEL_ITEM_SIZE = CAROUSEL_CARD_WIDTH + CAROUSEL_CARD_GAP;
const CAROUSEL_SIDE_SPACING = (SCREEN_WIDTH - CAROUSEL_CARD_WIDTH) / 2;
const TAB_BAR_HEIGHT = 72;
const SUGGEST_DEBOUNCE_MS = 350;

function formatDistanceLabel(meters: number | null): string {
  if (meters === null) return '';
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)}km`;
  }
  return `${Math.round(meters)}m`;
}

function formatRupiah(amount: number): string {
  return `Rp${amount.toLocaleString('id-ID')}`;
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<CameraRef | null>(null);

  const setPermissions = useAppStore((s) => s.setPermissions);

  // State lokasi pengguna (saat ini di-set ke Sudirman Street Food untuk testing dev)
  const { permission, position, areaStatus, distanceToAreaM } = useUserLocation();

  // Dataset POI (PB04 repository)
  const [allPois, setPois] = useState<Poi[]>(() => getPois());
  const preferences = useAppStore((s) => s.preferences);
  const halalOnly = preferences.halalOnly;
  const hasActivePreferences =
    preferences.tasteTags.length > 0 || preferences.foodTypes.length > 0 || halalOnly;
  // Marker, carousel, dan Mode Jelajah mengikuti preferensi halal.
  const pois = useMemo(() => filterByHalalPreference(allPois, halalOnly), [allPois, halalOnly]);
  const [selectedPoi, setSelectedPoi] = useState<Poi | null>(null);
  const [popupPoi, setPopupPoi] = useState<Poi | null>(null);
  const visitedPoiIds = useVisitedPoiIds();
  const poiRatings = usePoiRatings();

  // State Mode Jelajah & Modal Sambutan (Figma Section pb3 #174:80571)
  const [exploreMode, setExploreMode] = useState(false);
  const [arrivedModalVisible, setArrivedModalVisible] = useState(false);
  const hasShownArrivedModalRef = useRef(false);
  const carouselScrollX = useRef(new Animated.Value(0)).current;
  const exploreModeRef = useRef(exploreMode);
  exploreModeRef.current = exploreMode;

  // Search bar Explore: saran muncul setelah jeda mengetik (≈ tiap kata selesai), tanpa pindah halaman.
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestQuery, setSuggestQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setSuggestQuery(searchQuery.trim()), SUGGEST_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const suggestions = useMemo(() => getSearchSuggestions(pois, suggestQuery), [pois, suggestQuery]);
  const showSuggestions =
    !exploreMode && searchFocused && suggestQuery.length >= 2 && searchQuery.trim().length >= 2;

  // Jarak area bawah dari tepi layar agar tidak tertutup tab bar mengambang.
  const tabBarClearance = Math.max(insets.bottom, 16) + TAB_BAR_HEIGHT + 18;

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await getAll();
      if (active && res.ok) {
        setPois(res.data);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Daftar POI terdekat yang diurutkan berdasarkan jarak dari posisi pengguna
  const nearbyPois = useMemo(() => {
    if (!position || pois.length === 0) return [];
    return getNearbyPoisSorted(position.coordinate, pois, 6);
  }, [position, pois]);

  const nearestPoiInfo = nearbyPois[0] ?? null;

  // Hentikan pelacakan & hapus notifikasi permanen ketika komponen unmount
  useEffect(() => {
    return () => {
      void ExploreModeController.stop();
    };
  }, []);

  // Tampilkan modal sambutan saat pertama kali berada di dalam area SSF
  useEffect(() => {
    if (areaStatus === 'INSIDE' && !hasShownArrivedModalRef.current) {
      hasShownArrivedModalRef.current = true;
      // Kalau Mode Jelajah masih aktif (pengguna keluar lalu masuk lagi), tawaran tidak perlu muncul.
      if (!exploreModeRef.current) setArrivedModalVisible(true);
    } else if (areaStatus === 'OUTSIDE') {
      hasShownArrivedModalRef.current = false;
      setArrivedModalVisible(false);
      // Mode Jelajah sengaja tidak dimatikan di luar kawasan: pelacakan tetap jalan supaya entry
      // event (notifikasi sambutan) muncul saat pengguna kembali masuk, termasuk di background (F02-AC1).
      setSelectedPoi(null);
    }
  }, [areaStatus]);

  const handleRecenterMap = useCallback(() => {
    const target = position?.coordinate ?? areaJson.center;
    mapRef.current?.easeTo({
      center: [target.longitude, target.latitude],
      zoom: RECENTER_ZOOM,
      duration: 450,
    });
  }, [position]);

  const handleSelectSuggestion = useCallback((poi: Poi, label: string) => {
    Keyboard.dismiss();
    setSearchQuery(label);
    setSearchFocused(false);
    setSelectedPoi(null);
    setPopupPoi(poi);
    mapRef.current?.easeTo({
      center: [poi.longitude, poi.latitude],
      zoom: RECENTER_ZOOM,
      duration: 450,
    });
  }, []);

  const handleFocusSsfArea = useCallback(() => {
    mapRef.current?.easeTo({ ...INITIAL_CAMERA, duration: 500 });
  }, []);

  const handleEnableLocation = async () => {
    const res = await PermissionService.requestLocationForeground();
    if (res.ok && res.data === 'granted') {
      await AppStateRepository.savePermissions({ locationForeground: 'granted' });
      setPermissions({ locationForeground: 'granted' });
      await AppSettingsRepository.update({ locationEnabled: true });
    } else {
      await PermissionService.openAppSettings();
    }
  };

  /**
   * Mengaktifkan Mode Jelajah:
   * - Memulai pelacakan lokasi Mode Jelajah
   * - Mengubah tampilan ke Mode Jelajah sesuai Figma #174:43799
   */
  const handleActivateExploreMode = useCallback(async () => {
    setArrivedModalVisible(false);
    setExploreMode(true);
    setSelectedPoi(null);
    setPopupPoi(null);

    handleRecenterMap();

    await ExploreModeController.start({
      initialPosition: position,
      pois,
      onEnterPoiGeofence: (poi) => {
        setSelectedPoi((prev) => prev ?? poi);
      },
    });
  }, [handleRecenterMap, pois, position]);

  /**
   * Mematikan Mode Jelajah:
   * - Menghentikan pelacakan lokasi Mode Jelajah
   * - Mengembalikan UI Beranda ke mode standar
   */
  const handleDeactivateExploreMode = useCallback(async () => {
    setExploreMode(false);
    setSelectedPoi(null);
    setPopupPoi(null);

    await ExploreModeController.stop();
  }, []);

  // Lokasi dimatikan dari Pengaturan (atau izin dicabut) saat Mode Jelajah aktif.
  useEffect(() => {
    if (exploreMode && permission !== 'granted') void handleDeactivateExploreMode();
  }, [exploreMode, permission, handleDeactivateExploreMode]);

  const selectedPoiDistanceM = useMemo(() => {
    if (!selectedPoi || !position) return null;
    return Math.round(
      haversineM(position.coordinate, {
        latitude: selectedPoi.latitude,
        longitude: selectedPoi.longitude,
      }),
    );
  }, [selectedPoi, position]);

  const popupPoiDistanceM = useMemo(() => {
    if (!popupPoi || !position) return null;
    return Math.round(
      haversineM(position.coordinate, {
        latitude: popupPoi.latitude,
        longitude: popupPoi.longitude,
      }),
    );
  }, [popupPoi, position]);

  // Teks status area & lokasi di header atas (mengikuti Figma pb3 #174:80571)
  const renderLocationHeaderContent = () => {
    if (permission !== 'granted') {
      return (
        <>
          <View style={styles.locationTextCol}>
            <Text style={styles.locationLabel}>Lokasimu</Text>
            <Text style={styles.locationValue} numberOfLines={1}>
              Izin lokasi tidak aktif
            </Text>
          </View>
          <View style={[styles.statusBadge, styles.statusBadgeNeutral]}>
            <Text style={styles.statusBadgeTextNeutral}>Tanpa Lokasi</Text>
          </View>
        </>
      );
    }

    if (areaStatus === 'INSIDE') {
      // State Mode Jelajah Aktif (Figma Frame #174:43799 / #174:43413 / #174:43619)
      if (exploreMode) {
        const activePoi = selectedPoi;
        const activeDist = selectedPoiDistanceM ?? nearestPoiInfo?.distanceM ?? 0;

        return (
          <>
            <View style={styles.locationTextCol}>
              <Text style={styles.locationLabel}>Mode Jelajah Aktif</Text>
              <Text style={styles.locationValueAccent} numberOfLines={1}>
                {activePoi ? `${activePoi.name} (~${activeDist}m)` : 'Jln. Sudirman'}
              </Text>
            </View>
            <Pressable
              onPress={handleDeactivateExploreMode}
              style={styles.closeExploreButton}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Matikan Mode Jelajah"
            >
              <Ionicons name="close" size={24} color="#1E1E1E" />
            </Pressable>
          </>
        );
      }

      // State Di Dalam Area SSF, Mode Jelajah Belum Aktif (Figma Frame #174:43354)
      return (
        <>
          <View style={styles.locationTextCol}>
            <Text style={styles.locationLabel}>Lokasimu</Text>
            <Text style={styles.locationValue} numberOfLines={1}>
              Jl. Sudirman
            </Text>
          </View>
          <View style={[styles.statusBadge, styles.statusBadgeInside]}>
            <View style={styles.statusDotInside} />
            <Text style={styles.statusBadgeTextInside}>Di Dalam Area</Text>
          </View>
        </>
      );
    }

    if (areaStatus === 'OUTSIDE') {
      const distText = formatDistanceLabel(distanceToAreaM);
      return (
        <>
          <View style={styles.locationTextCol}>
            <Text style={styles.locationLabel}>Lokasimu</Text>
            <Text style={styles.locationValue} numberOfLines={1}>
              Jl. Tamansari
            </Text>
          </View>
          <View style={styles.distanceRightCol}>
            <Text style={styles.distanceRightText}>
              {distText ? `${distText} ke ` : 'Menuju '}Sudirman Street Food
            </Text>
          </View>
        </>
      );
    }

    return (
      <>
        <View style={styles.locationTextCol}>
          <Text style={styles.locationLabel}>Lokasimu</Text>
          <Text style={styles.locationValue} numberOfLines={1}>
            {position
              ? `Akurasi GPS ±${Math.round(position.accuracyM)}m`
              : 'Mencari posisi GPS...'}
          </Text>
        </View>
        <View style={[styles.statusBadge, styles.statusBadgeNeutral]}>
          <Text style={styles.statusBadgeTextNeutral}>Memuat status SSF</Text>
        </View>
      </>
    );
  };

  return (
    <View style={styles.container}>
      {/* Peta OSM + Batas Kawasan + Marker POI Dataset + Titik Pengguna & Radar Mode Jelajah */}
      <OsmMap
        mapRef={mapRef}
        pois={pois}
        userPosition={permission === 'granted' ? position : null}
        selectedPoiId={popupPoi?.id ?? selectedPoi?.id ?? null}
        visitedPoiIds={visitedPoiIds}
        exploreMode={exploreMode}
        onSelectPoi={(poi) => {
          setPopupPoi(poi);
        }}
        onMapPress={() => {
          setSelectedPoi(null);
          setPopupPoi(null);
        }}
      />

      {/* Header Kartu Atas (Sesuai Desain Figma pb3) */}
      <View
        style={[styles.topHeaderCard, { paddingTop: insets.top + 12 }]}
        onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
      >
        <View style={styles.topHeaderContent}>
          {/* Baris 1: Ikon GPS + Info Lokasi / Mode Jelajah Aktif + Tombol Matikan */}
          <View style={styles.locationRow}>
            <Pressable
              onPress={handleRecenterMap}
              style={styles.gpsIconButton}
              accessibilityRole="button"
              accessibilityLabel="Pusatkan ke lokasi saya"
            >
              <Ionicons name="locate" size={18} color="#FF8316" />
            </Pressable>

            {renderLocationHeaderContent()}
          </View>

          {/* Baris 2: Search Bar + Tombol Filter (hanya ditampilkan saat Mode Jelajah OFF) */}
          {!exploreMode ? (
            <View style={styles.searchBarRow}>
              <View style={styles.searchBarInput}>
                <Ionicons name="search-outline" size={18} color="#666666" />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  onSubmitEditing={() => {
                    if (searchQuery.trim()) {
                      router.push({ pathname: '/(tabs)/search', params: { q: searchQuery.trim() } });
                    }
                  }}
                  placeholder="Cari tenant atau menu"
                  placeholderTextColor="#666666"
                  returnKeyType="search"
                  autoCorrect={false}
                  style={styles.searchTextInput}
                  accessibilityLabel="Cari tenant atau menu"
                />
                {searchQuery ? (
                  <Pressable
                    onPress={() => setSearchQuery('')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Hapus pencarian"
                  >
                    <Ionicons name="close-circle" size={18} color="#A0A0A0" />
                  </Pressable>
                ) : null}
              </View>
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/(tabs)/search', params: { openFilter: '1' } })
                }
                hitSlop={8}
                style={styles.searchFilterBtn}
                accessibilityRole="button"
                accessibilityLabel="Filter tenant"
              >
                <Ionicons
                  name="options-outline"
                  size={21}
                  color={hasActivePreferences ? '#FF8316' : '#1E1E1E'}
                />
                {hasActivePreferences ? <View style={styles.searchFilterDot} /> : null}
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>

      {/* Dropdown saran tenant & menu dari search bar */}
      {showSuggestions ? (
        <View style={[styles.suggestionPanel, { top: headerHeight + 8 }]}>
          {suggestions.tenants.length === 0 && suggestions.menus.length === 0 ? (
            <Text style={styles.suggestionEmpty}>
              Tidak ada tenant atau menu yang cocok dengan “{suggestQuery}”.
            </Text>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.suggestionScroll}>
              {suggestions.tenants.length > 0 ? (
                <Text style={styles.suggestionSectionLabel}>Tenant</Text>
              ) : null}
              {suggestions.tenants.map((poi) => (
                <Pressable
                  key={`t-${poi.id}`}
                  style={styles.suggestionRow}
                  onPress={() => handleSelectSuggestion(poi, poi.name)}
                  accessibilityRole="button"
                >
                  <View style={styles.suggestionIcon}>
                    <MaterialCommunityIcons name="storefront-outline" size={18} color="#FF8316" />
                  </View>
                  <View style={styles.suggestionTextCol}>
                    <Text style={styles.suggestionTitle} numberOfLines={1}>
                      {poi.name}
                    </Text>
                    <Text style={styles.suggestionSub} numberOfLines={1}>
                      {poi.categoryLabel}
                    </Text>
                  </View>
                </Pressable>
              ))}
              {suggestions.menus.length > 0 ? (
                <Text style={styles.suggestionSectionLabel}>Menu</Text>
              ) : null}
              {suggestions.menus.map(({ item, poi }) => (
                <Pressable
                  key={`m-${poi.id}-${item.id}`}
                  style={styles.suggestionRow}
                  onPress={() => handleSelectSuggestion(poi, item.name)}
                  accessibilityRole="button"
                >
                  <View style={styles.suggestionIcon}>
                    <MaterialCommunityIcons name="silverware-fork-knife" size={17} color="#FF8316" />
                  </View>
                  <View style={styles.suggestionTextCol}>
                    <Text style={styles.suggestionTitle} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.suggestionSub} numberOfLines={1}>
                      di {poi.name}
                    </Text>
                  </View>
                  <Text style={styles.suggestionPrice}>{formatRupiah(item.priceIdr)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          <Pressable
            style={styles.suggestionSeeAll}
            onPress={() => {
              Keyboard.dismiss();
              router.push({ pathname: '/(tabs)/search', params: { q: searchQuery.trim() } });
            }}
            accessibilityRole="button"
          >
            <Text style={styles.suggestionSeeAllText}>Lihat semua hasil</Text>
            <Ionicons name="arrow-forward" size={16} color="#FF8316" />
          </Pressable>
        </View>
      ) : null}

      {/* Area Bawah: Tombol Mode Jelajah / Carousel Trigger POI / Bottom Sheet POI */}
      <View
        style={[
          styles.bottomOverlay,
          { bottom: tabBarClearance },
          exploreMode && selectedPoi ? styles.bottomOverlaySheet : null,
        ]}
        pointerEvents="box-none"
      >
        {/* 1A. Saat Mode Jelajah AKTIF & POI dipilih → Bottom Sheet "Kamu Lagi di {POI}!" */}
        {exploreMode && selectedPoi ? (
          <View style={styles.explorePoiSheet}>
            <View style={styles.sheetDragHandleArea}>
              <View style={styles.sheetDragHandle} />
            </View>

            <View style={styles.sheetHeaderRow}>
              <View style={styles.sheetTitleCol}>
                <Text style={styles.sheetHeadingText}>
                  Kamu Lagi di{' '}
                  <Text style={styles.sheetHeadingBold}>{selectedPoi.name}</Text>!
                </Text>
                <Text style={styles.sheetCategoryText} numberOfLines={1}>
                  Kategori: {selectedPoi.categoryLabel}
                </Text>
              </View>

              <View style={styles.sheetRightHeaderGroup}>
                <View style={styles.ratingPill}>
                  <Ionicons name="star" size={14} color="#FFCC24" />
                  <Text style={styles.ratingPillText}>
                    {formatPoiRating(poiRatings[selectedPoi.id])}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setSelectedPoi(null)}
                  hitSlop={8}
                  style={styles.sheetCloseIcon}
                >
                  <Ionicons name="close" size={20} color="#707070" />
                </Pressable>
              </View>
            </View>

            {/* Konten Scrollable: Audio narasi -> Gambar Tenant -> Deskripsi -> List Menu -> Tombol Aksi */}
            <ScrollView
              style={styles.sheetScrollArea}
              contentContainerStyle={styles.sheetScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Audio narasi */}
              <NarrationPlayer key={selectedPoi.id} poi={selectedPoi} />

              {/* 1. Gambar Tenant */}
              {(() => {
                const firstPhotoKey =
                  selectedPoi.photos && selectedPoi.photos.length > 0
                    ? selectedPoi.photos[0].assetKey
                    : null;
                const photoSource = firstPhotoKey ? CONTENT_ASSETS[firstPhotoKey] : null;

                if (photoSource) {
                  return (
                    <View style={styles.sheetBannerImageWrapper}>
                      <Image
                        source={photoSource}
                        style={styles.sheetBannerImage}
                        resizeMode="cover"
                      />
                    </View>
                  );
                }
                return null;
              })()}

              {/* 2. Deskripsi */}
              <Text style={styles.sheetStoryText}>
                {selectedPoi.culturalStory ||
                  selectedPoi.description ||
                  `Temukan cita rasa khas dari ${selectedPoi.name} (${selectedPoi.categoryLabel}) yang menjadi salah satu kuliner favorit di kawasan Sudirman Street Food!`}
              </Text>

              {/* 3. List Menu (Ambil 3 menu teratas, menu lengkap di halaman detail) */}
              {selectedPoi.menu && selectedPoi.menu.length > 0 ? (
                <View style={styles.sheetMenuSection}>
                  <Text style={styles.sheetMenuHeading}>Menu Unggulan</Text>
                  {selectedPoi.menu.slice(0, 3).map((item) => (
                    <View key={item.id} style={styles.sheetMenuListRow}>
                      <View style={styles.sheetMenuNameCol}>
                        <Text style={styles.sheetMenuNameText}>
                          {item.name}
                          {item.isSignature ? '  ' : ''}
                          {item.isSignature ? (
                            <Ionicons name="star" size={12} color="#FFB800" />
                          ) : null}
                        </Text>
                        {item.description ? (
                          <Text style={styles.sheetMenuDescText} numberOfLines={2}>
                            {item.description}
                          </Text>
                        ) : null}
                        {item.tastes && item.tastes.length > 0 ? (
                          <Text style={styles.sheetMenuTastesText}>
                            {item.tastes.join(' · ')}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={styles.sheetMenuPriceText}>
                        {formatRupiah(item.priceIdr)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {/* 4. Tombol Aksi */}
              <View style={styles.poiPreviewActions}>
                <Pressable
                  style={styles.poiSecondaryButton}
                  onPress={() => router.push(`/poi/${selectedPoi.id}`)}
                >
                  <Text style={styles.poiSecondaryButtonText}>Lihat Detail</Text>
                </Pressable>
                <Pressable
                  style={styles.poiPrimaryButton}
                  onPress={() => router.push(`/navigate/${selectedPoi.id}`)}
                >
                  <Text style={styles.poiPrimaryButtonText}>Navigasi</Text>
                  <Ionicons name="paper-plane-outline" size={16} color="#FFFFFF" />
                </Pressable>
              </View>
            </ScrollView>
          </View>
        ) : null}

        {/* 1B. Saat Mode Jelajah AKTIF & belum ada POI tunggal dibuka → Carousel Kartu Trigger POI (Figma #174:43799 / #57:55848) */}
        {exploreMode && !selectedPoi && nearbyPois.length > 0 ? (
          <Animated.ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={CAROUSEL_ITEM_SIZE}
            decelerationRate="fast"
            contentContainerStyle={styles.triggerCarouselContent}
            style={styles.triggerCarouselScroll}
            onScroll={Animated.event(
              [{ nativeEvent: { contentOffset: { x: carouselScrollX } } }],
              { useNativeDriver: true }
            )}
            scrollEventThrottle={16}
          >
            {nearbyPois.map(({ poi, distanceM }, index) => {
              const firstPhotoKey = poi.photos && poi.photos.length > 0 ? poi.photos[0].assetKey : null;
              const photoSource = firstPhotoKey ? CONTENT_ASSETS[firstPhotoKey] : null;

              const inputRange = [
                (index - 1) * CAROUSEL_ITEM_SIZE,
                index * CAROUSEL_ITEM_SIZE,
                (index + 1) * CAROUSEL_ITEM_SIZE,
              ];

              // Efek lengkungan circular sesuai Figma #57:55848:
              // Kartu tengah berukuran 1.0 (w=189), kartu samping mengecil ke ~0.71 (w=133.7)
              const scale = carouselScrollX.interpolate({
                inputRange,
                outputRange: [0.72, 1, 0.72],
                extrapolate: 'clamp',
              });

              // Kartu samping agak terangkat/melengkung dan berotasi halus mengikuti busur circular
              const translateY = carouselScrollX.interpolate({
                inputRange,
                outputRange: [18, 0, 18],
                extrapolate: 'clamp',
              });

              const rotate = carouselScrollX.interpolate({
                inputRange,
                outputRange: ['-6deg', '0deg', '6deg'],
                extrapolate: 'clamp',
              });

              const opacity = carouselScrollX.interpolate({
                inputRange,
                outputRange: [0.82, 1, 0.82],
                extrapolate: 'clamp',
              });

              return (
                <Animated.View
                  key={poi.id}
                  style={[
                    styles.triggerPoiCardWrapper,
                    {
                      transform: [{ translateY }, { scale }, { rotate }],
                      opacity,
                    },
                  ]}
                >
                  <Pressable
                    style={styles.triggerPoiCard}
                    onPress={() => {
                      setSelectedPoi(poi);
                    }}
                  >
                    <View style={styles.triggerPoiImageContainer}>
                      {photoSource ? (
                        <Image source={photoSource} style={styles.triggerPoiImage} resizeMode="cover" />
                      ) : (
                        <View style={styles.triggerPoiImagePlaceholder}>
                          <MaterialCommunityIcons
                            name="storefront-outline"
                            size={40}
                            color="#FF8316"
                          />
                        </View>
                      )}
                      <View style={styles.triggerRatingBadge}>
                        <Ionicons name="star" size={13} color="#FFCC24" />
                        <Text style={styles.triggerRatingText}>
                          {formatPoiRating(poiRatings[poi.id])}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.triggerPoiInfoRow}>
                      <View style={styles.triggerPoiTextCol}>
                        <Text style={styles.triggerPoiName} numberOfLines={1}>
                          {poi.name}
                        </Text>
                        <Text style={styles.triggerPoiCategory} numberOfLines={1}>
                          {poi.categoryLabel}
                        </Text>
                      </View>
                      <Text style={styles.triggerPoiDistance}>~{distanceM}m</Text>
                    </View>

                    <Pressable
                      style={styles.triggerNavButton}
                      onPress={() => router.push(`/navigate/${poi.id}`)}
                    >
                      <Text style={styles.triggerNavButtonText}>Navigasi</Text>
                      <Svg width={16} height={16} viewBox="0 0 18 18" fill="none">
                        <Path
                          d="M5.07071 1.11099C2.55686 -0.170245 -0.176385 2.41873 1.09425 4.87516L2.57514 7.73806C2.9865 8.5333 2.9865 9.46993 2.57514 10.2652L1.09425 13.1281C-0.176385 15.5845 2.55686 18.1646 5.07071 16.8922L15.6655 11.5022C17.7497 10.4419 17.7497 7.56133 15.6655 6.501L9.29398 3.25816"
                          stroke="#FFFFFF"
                          strokeWidth={1.54}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                    </Pressable>
                  </Pressable>
                </Animated.View>
              );
            })}
          </Animated.ScrollView>
        ) : null}

        {/* 2. Banner Mode Tanpa Lokasi jika permission !== 'granted' */}
        {!selectedPoi && permission !== 'granted' ? (
          <View style={styles.noLocationBanner}>
            <View style={styles.noLocationTextCol}>
              <Text style={styles.noLocationTitle}>Mode Tanpa Lokasi</Text>
              <Text style={styles.noLocationBody}>
                Aktifkan izin lokasi untuk melihat titik biru posisimu dan status area Sudirman
                Street Food.
              </Text>
            </View>
            <Pressable style={styles.outsideCtaButton} onPress={handleEnableLocation}>
              <Text style={styles.outsideCtaButtonText}>Aktifkan Lokasi</Text>
              <Ionicons name="location-outline" size={16} color="#FF8316" />
            </Pressable>
          </View>
        ) : null}

        {/* 3. Kartu Oranye saat berada di LUAR area SSF (Figma Frame "Explore" #174:43274) */}
        {!selectedPoi && permission === 'granted' && areaStatus === 'OUTSIDE' ? (
          <View style={styles.outsideBannerCard}>
            <Image
              source={require('@/../assets/images/rocket.png')}
              style={styles.outsideIllustration}
              resizeMode="contain"
            />
            <View style={styles.outsideContentCol}>
              <Text style={styles.outsideBannerText}>
                Kamu belum berada di{' '}
                <Text style={styles.outsideBannerTextBold}>Sudirman Street Food</Text>. Yuk,
                kunjungi lokasinya untuk mulai menjelajah!
              </Text>
              <Pressable style={styles.outsideCtaButton} onPress={handleFocusSsfArea}>
                <Text style={styles.outsideCtaButtonText}>Mulai Navigasi</Text>
                <Ionicons name="paper-plane-outline" size={16} color="#FF8316" />
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* 4. Tombol Floating "Mode Jelajah" saat di DALAM area SSF (Figma Frame #174:43354) */}
        {!selectedPoi &&
          permission === 'granted' &&
          areaStatus === 'INSIDE' &&
          !exploreMode ? (
          <Pressable
            style={styles.exploreModeFab}
            onPress={handleActivateExploreMode}
            accessibilityRole="button"
            accessibilityLabel="Aktifkan Mode Jelajah"
          >
            <Text style={styles.exploreModeFabText}>Mode Jelajah</Text>
            <Ionicons name="locate" size={18} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>

      {/* Pop-up Informasi Detail Tenant saat marker tenant di peta diklik */}
      <PoiDetailPopup
        poi={popupPoi}
        distanceM={popupPoiDistanceM}
        rating={popupPoi ? poiRatings[popupPoi.id] : undefined}
        visited={popupPoi ? visitedPoiIds.has(popupPoi.id) : false}
        onClose={() => setPopupPoi(null)}
        onViewDetail={(poi) => {
          setPopupPoi(null);
          router.push(`/poi/${poi.id}`);
        }}
        onNavigate={(poi) => {
          setPopupPoi(null);
          router.push(`/navigate/${poi.id}`);
        }}
      />

      {/* Modal Sambutan Saat Tiba di Area SSF (Figma Frame "Explore/Arrived" #174:43344) */}
      <Modal
        visible={arrivedModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setArrivedModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.arrivedModalCard}>
            <Pressable
              style={styles.arrivedModalClose}
              onPress={() => setArrivedModalVisible(false)}
              hitSlop={8}
            >
              <Ionicons name="close" size={22} color="#FFFFFF" />
            </Pressable>

            <Image
              source={require('@/../assets/images/search.png')}
              style={styles.arrivedIllustrationImage}
              resizeMode="contain"
            />

            <Text style={styles.arrivedModalText}>
              Hore! Kamu sudah sampai di Sudirman Street Food. Aktifkan{' '}
              <Text style={styles.arrivedModalTextBold}>mode jelajah</Text> untuk pengalaman
              yang lebih intuitif.
            </Text>

            <Pressable style={styles.arrivedModalButton} onPress={handleActivateExploreMode}>
              <Text style={styles.arrivedModalButtonText}>Aktifkan Mode Jelajah</Text>
              <Ionicons name="locate" size={18} color="#FF8316" />
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topHeaderCard: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    paddingHorizontal: 16,
    paddingBottom: 16,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  topHeaderContent: {
    gap: 14,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 36,
  },
  gpsIconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F6F6F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locationTextCol: {
    flex: 1,
    gap: 2,
  },
  locationLabel: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#707070',
  },
  locationValue: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 18,
    color: '#1E1E1E',
  },
  locationValueAccent: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 18,
    color: '#FF8316',
  },
  closeExploreButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusBadgeInside: {
    backgroundColor: '#FFF4EA',
    borderWidth: 1,
    borderColor: '#FFC69D',
  },
  statusDotInside: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#FF8316',
  },
  statusBadgeTextInside: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 16,
    color: '#FF8316',
  },
  statusBadgeNeutral: {
    backgroundColor: '#F0EDED',
  },
  statusBadgeTextNeutral: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 16,
    color: '#5A4136',
  },
  distanceRightCol: {
    maxWidth: 124,
    alignItems: 'flex-end',
  },
  distanceRightText: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#FF8316',
    textAlign: 'right',
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F5F5',
    borderRadius: 12,
    paddingHorizontal: 16,
    height: 46,
    gap: 12,
  },
  searchBarInput: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: '100%',
  },
  searchTextInput: {
    flex: 1,
    height: '100%',
    paddingVertical: 0,
    fontFamily: fontFamily.regular,
    fontSize: 14,
    color: '#1E1E1E',
  },
  suggestionPanel: {
    position: 'absolute',
    left: 16,
    right: 16,
    maxHeight: SCREEN_HEIGHT * 0.5,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingTop: 6,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    overflow: 'hidden',
  },
  suggestionScroll: {
    flexGrow: 0,
  },
  suggestionSectionLabel: {
    fontFamily: fontFamily.semibold,
    fontSize: 12,
    lineHeight: 16,
    color: '#8A8A8A',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  suggestionIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFF4EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestionTextCol: {
    flex: 1,
    gap: 1,
  },
  suggestionTitle: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 18,
    color: '#1E1E1E',
  },
  suggestionSub: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#707070',
  },
  suggestionPrice: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    color: '#FF8316',
  },
  suggestionEmpty: {
    fontFamily: fontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
    color: '#707070',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  suggestionSeeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#F0EDED',
  },
  suggestionSeeAllText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    color: '#FF8316',
  },
  searchFilterBtn: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchFilterDot: {
    position: 'absolute',
    top: -1,
    right: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FF8316',
    borderWidth: 1.5,
    borderColor: '#F5F5F5',
  },
  bottomOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  bottomOverlaySheet: {
    left: 0,
    right: 0,
    bottom: 0,
  },
  outsideBannerCard: {
    width: '100%',
    backgroundColor: '#FF8316',
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'visible',
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
  },
  outsideIllustration: {
    position: 'absolute',
    left: -14,
    bottom: -6,
    width: 133,
    height: 147,
  },
  outsideContentCol: {
    width: 216,
    maxWidth: '68%',
    alignItems: 'flex-end',
    gap: 10,
  },
  outsideBannerText: {
    width: '100%',
    fontFamily: fontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: '#FFFFFF',
    textAlign: 'right',
  },
  outsideBannerTextBold: {
    fontFamily: fontFamily.semibold,
  },
  outsideCtaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  outsideCtaButtonText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
    color: '#FF8316',
  },
  noLocationBanner: {
    width: '100%',
    marginBottom: 14,
    backgroundColor: '#303030',
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    elevation: 5,
  },
  noLocationTextCol: {
    flex: 1,
    gap: 2,
  },
  noLocationTitle: {
    ...typography.textSmSemibold,
    color: '#FFFFFF',
  },
  noLocationBody: {
    ...typography.textXsRegular,
    color: '#E5E2E1',
  },
  exploreModeFab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FF8316',
    width: 160,
    height: 48,
    borderRadius: 100,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
  },
  exploreModeFabText: {
    fontFamily: fontFamily.medium,
    fontSize: 16,
    lineHeight: 22,
    color: '#FFFFFF',
  },
  triggerCarouselScroll: {
    width: '100%',
    overflow: 'visible',
  },
  triggerCarouselContent: {
    paddingHorizontal: CAROUSEL_SIDE_SPACING,
    paddingTop: 12,
    paddingBottom: 24,
    alignItems: 'center',
  },
  triggerPoiCardWrapper: {
    width: CAROUSEL_CARD_WIDTH,
    marginRight: CAROUSEL_CARD_GAP,
  },
  triggerPoiCard: {
    width: 189,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 6,
    gap: 8,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
  },
  triggerPoiImageContainer: {
    width: '100%',
    height: 131,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#FFF4EA',
  },
  triggerPoiImage: {
    width: '100%',
    height: '100%',
  },
  triggerPoiImagePlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  triggerRatingBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    height: 22,
    borderRadius: 100,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  triggerRatingText: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#1E1E1E',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  triggerPoiInfoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    gap: 6,
  },
  triggerPoiTextCol: {
    flex: 1,
    gap: 2,
  },
  triggerPoiName: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 18,
    color: '#1E1E1E',
  },
  triggerPoiCategory: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#707070',
  },
  triggerPoiDistance: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#707070',
  },
  triggerNavButton: {
    width: 177,
    height: 40,
    borderRadius: 30,
    backgroundColor: '#FF8316',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    alignSelf: 'center',
  },
  triggerNavButtonText: {
    fontFamily: fontFamily.medium,
    fontSize: 16,
    lineHeight: 24,
    color: '#FFFFFF',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  explorePoiSheet: {
    width: '100%',
    maxHeight: SCREEN_HEIGHT * 0.70,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 12,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
  },
  sheetScrollArea: {
    width: '100%',
  },
  sheetScrollContent: {
    gap: 14,
    paddingBottom: 110,
  },
  sheetDragHandleArea: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  sheetDragHandle: {
    width: 54,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#FFC999',
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  sheetTitleCol: {
    flex: 1,
    gap: 3,
  },
  sheetHeadingText: {
    fontFamily: fontFamily.regular,
    fontSize: 18,
    lineHeight: 26,
    color: '#FF8316',
  },
  sheetHeadingBold: {
    fontFamily: fontFamily.semibold,
    color: '#FF8316',
  },
  sheetCategoryText: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#666666',
  },
  sheetRightHeaderGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#FFF8EC',
    paddingHorizontal: 8,
    paddingVertical: 3,
    height: 24,
    borderRadius: 100,
  },
  ratingPillText: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 16,
    color: '#404040',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  sheetCloseIcon: {
    padding: 2,
  },
  sheetBannerImageWrapper: {
    width: '100%',
    height: 160,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#FFF4EA',
  },
  sheetBannerImage: {
    width: '100%',
    height: '100%',
  },
  sheetStoryText: {
    fontFamily: fontFamily.regular,
    fontSize: 13,
    lineHeight: 20,
    color: '#666666',
  },
  sheetMenuSection: {
    gap: 10,
    marginTop: 4,
  },
  sheetMenuHeading: {
    fontFamily: fontFamily.bold,
    fontSize: 16,
    lineHeight: 22,
    color: '#FF8316',
  },
  sheetMenuListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0EDED',
    gap: 12,
  },
  sheetMenuNameCol: {
    flex: 1,
  },
  sheetMenuNameText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    color: '#1E1E1E',
  },
  sheetMenuDescText: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: '#5A5A5A',
    marginTop: 2,
  },
  sheetMenuTastesText: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    color: '#8A8A8A',
    marginTop: 2,
  },
  sheetMenuPriceText: {
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    color: '#FF8316',
  },
  poiPreviewActions: {
    flexDirection: 'row',
    gap: 10,
  },
  poiSecondaryButton: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FF8316',
    alignItems: 'center',
    justifyContent: 'center',
  },
  poiSecondaryButtonText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    color: '#FF8316',
  },
  poiPrimaryButton: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FF8316',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  poiPrimaryButtonText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    color: '#FFFFFF',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.44)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  arrivedModalCard: {
    width: 293,
    backgroundColor: '#FF8316',
    borderRadius: 30,
    paddingHorizontal: 20,
    paddingVertical: 20,
    alignItems: 'center',
    gap: 16,
    elevation: 8,
  },
  arrivedModalClose: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  arrivedIllustrationImage: {
    width: 227,
    height: 165,
    marginTop: 8,
  },
  arrivedModalText: {
    fontFamily: fontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  arrivedModalTextBold: {
    fontFamily: fontFamily.semibold,
  },
  arrivedModalButton: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  arrivedModalButtonText: {
    fontFamily: fontFamily.medium,
    fontSize: 15,
    color: '#FF8316',
  },
});
