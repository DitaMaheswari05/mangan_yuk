import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import type { CameraRef } from '@maplibre/maplibre-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OsmMap } from '@/components/map/OsmMap';
import { PoiDetailPopup } from '@/components/map/PoiDetailPopup';
import { colors, fontFamily } from '@/constants/theme';
import { announceArrival, AudioQueue } from '@/features/audio';
import { TtsService } from '@/features/audio/tts';
import { GeofenceRuntime } from '@/features/geofence';
import { haversineM, useUserLocation } from '@/features/location';
import {
  computeNavigationStatus,
  computeRouteNavigationStatus,
  remainingRoute,
  shouldTriggerDistanceAudioCue,
  useCompassHeading,
  useWalkingRoute,
} from '@/features/navigation';
import { NavigationSession } from '@/features/navigation/session';
import areaJson from '@/data/area.json';
import { getPoiById } from '@/features/poi';
import { usePoiRatings } from '@/features/passport';
import { sanitizePoiId } from '@/lib/validation';
import { useVisitedPoiIds, VisitRepository } from '@/features/visits';
import { completeTrailStep, TrailSessionStore, useTrailSession } from '@/features/trail';
import type { LatLng } from '@/lib/geo';
import type { Poi } from '@/types/content';

export default function NavigateScreen() {
  const { poiId } = useLocalSearchParams<{ poiId: string }>();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<CameraRef | null>(null);

  const area = areaJson;
  const rawId = useMemo(() => {
    const raw = Array.isArray(poiId) ? poiId[0] : poiId;
    return typeof raw === 'string' ? raw.trim() : '';
  }, [poiId]);
  const isAreaTarget = rawId === area.id;
  const cleanPoiId = useMemo(
    () => (isAreaTarget ? null : sanitizePoiId(poiId)),
    [poiId, isAreaTarget],
  );
  const targetPoi = useMemo(
    () => (cleanPoiId ? getPoiById(cleanPoiId) : undefined),
    [cleanPoiId],
  );
  const targetName = targetPoi?.name ?? (isAreaTarget ? area.name : '');
  const visitedPoiIds = useVisitedPoiIds();
  const poiRatings = usePoiRatings();
  const [popupPoi, setPopupPoi] = useState<Poi | null>(null);

  // Lokasi & Heading Kompas
  const { position, permission } = useUserLocation();
  const { headingDeg, isAvailable: isCompassAvailable } = useCompassHeading();

  // State audio & kedatangan
  const [hasArrivedState, setHasArrivedState] = useState(false);
  const prevDistanceRef = useRef<number | null>(null);
  const hasSpokenArrivalRef = useRef(false);

  // Tenant yang dilewati selama navigasi: audionya hanya diputar bila pengguna menekan tombol.
  const [passingPoi, setPassingPoi] = useState<Poi | null>(null);
  const [playingPoiId, setPlayingPoiId] = useState<string | null>(null);

  // Animasi rotasi panah kompas
  const rotateAnim = useRef(new Animated.Value(0)).current;

  const targetCoord = useMemo<LatLng | null>(
    () =>
      targetPoi
        ? { latitude: targetPoi.latitude, longitude: targetPoi.longitude }
        : isAreaTarget
          ? area.center
          : null,
    [targetPoi, isAreaTarget, area.center],
  );
  const arrivalThresholdM = isAreaTarget ? area.entryRadiusM : 10;

  useEffect(() => {
    if (!targetPoi) return;
    NavigationSession.start(targetPoi.id);
    return () => NavigationSession.end(targetPoi.id);
  }, [targetPoi]);

  useEffect(() => {
    if (!targetPoi) return;
    const unsubscribeGeofence = GeofenceRuntime.subscribe((e) => {
      if (e.type === 'PROXIMITY' && e.poiId !== targetPoi.id) {
        const poi = getPoiById(e.poiId);
        if (poi) setPassingPoi(poi);
      } else if (e.type === 'EXIT') {
        setPassingPoi((prev) => (prev?.id === e.poiId ? null : prev));
      }
    });
    const unsubscribeQueue = AudioQueue.subscribe((st) => {
      setPlayingPoiId(st.currentItem?.type === 'narration' ? (st.currentItem.poi?.id ?? null) : null);
    });
    return () => {
      unsubscribeGeofence();
      unsubscribeQueue();
    };
  }, [targetPoi]);

  const handleListenPassing = useCallback(() => {
    if (!passingPoi) return;
    if (playingPoiId === passingPoi.id) {
      void AudioQueue.stop();
      return;
    }
    void AudioQueue.enqueue({
      id: `narration-${passingPoi.id}-${Date.now()}`,
      type: 'narration',
      title: passingPoi.name,
      poi: passingPoi,
    });
  }, [passingPoi, playingPoiId]);

  const handleDismissPassing = useCallback(() => {
    if (passingPoi && playingPoiId === passingPoi.id) void AudioQueue.stop();
    setPassingPoi(null);
  }, [passingPoi, playingPoiId]);

  // Rute jalan kaki mengikuti jalan (OSRM); null → fallback garis lurus.
  const { route: walkingRoute } = useWalkingRoute(position?.coordinate ?? null, targetCoord);

  // Titik polyline rute: sisa rute jalan dari posisi user, atau garis lurus jika rute belum ada.
  const routePoints = useMemo(() => {
    if (!position || !targetCoord) return [];
    if (walkingRoute) return remainingRoute(walkingRoute, position.coordinate);
    return [position.coordinate, targetCoord];
  }, [position, targetCoord, walkingRoute]);

  // Hitung status navigasi (jarak, bearing, deviasi)
  const navStatus = useMemo(() => {
    if (!position || !targetCoord) return null;
    const opts = { arrivalThresholdM, targetToleranceDeg: 30 };
    if (walkingRoute) {
      return computeRouteNavigationStatus(
        position.coordinate,
        headingDeg,
        targetCoord,
        routePoints,
        opts,
      );
    }
    return computeNavigationStatus(position.coordinate, headingDeg, targetCoord, opts);
  }, [position, targetCoord, headingDeg, walkingRoute, routePoints, arrivalThresholdM]);

  // Format estimasi waktu sesuai Figma (misal "1j 30mnt" atau "10 mnt")
  const etaFormatted = useMemo(() => {
    if (!navStatus) return '~ mnt';
    const totalMinutes = Math.max(1, Math.ceil(navStatus.distanceM / 60)); // asumsi ~60m/menit jalan kaki santai
    if (totalMinutes >= 60) {
      const hours = Math.floor(totalMinutes / 60);
      const mins = totalMinutes % 60;
      return mins > 0 ? `${hours}j ${mins}mnt` : `${hours}j`;
    }
    return `${totalMinutes} mnt`;
  }, [navStatus]);

  // Format jarak (misal "4.9 km" atau "250 m")
  const distanceFormatted = useMemo(() => {
    if (!navStatus) return '~';
    if (navStatus.distanceM >= 1000) {
      return `${(navStatus.distanceM / 1000).toFixed(1)} km`;
    }
    return `${navStatus.distanceM} m`;
  }, [navStatus]);

  // Teks instruksi manuver berikutnya
  const maneuverText = useMemo(() => {
    if (!navStatus) return 'lurus';
    if (navStatus.isOnTarget) return 'lurus terus';
    return navStatus.deviationDeg > 0 ? 'belok kanan' : 'belok kiri';
  }, [navStatus]);

  // Efek rotasi panah kompas (menghadap ke target)
  // Deviasi = bearing - heading. Jika heading=0 dan bearing=90, deviasi = 90 (panah mengarah ke kanan)
  useEffect(() => {
    if (navStatus !== null) {
      Animated.spring(rotateAnim, {
        toValue: navStatus.deviationDeg,
        useNativeDriver: true,
        friction: 7,
        tension: 40,
      }).start();
    }
  }, [navStatus?.deviationDeg, rotateAnim]);

  // Pemicu Audio Cue: setiap pengurangan 20m & audio saat tiba di tujuan
  useEffect(() => {
    if (!navStatus || (!targetPoi && !isAreaTarget)) return;

    const currentDist = navStatus.distanceM;

    // 1. Cek kedatangan (<= arrivalThresholdM)
    if (navStatus.hasArrived && !hasSpokenArrivalRef.current) {
      hasSpokenArrivalRef.current = true;
      setHasArrivedState(true);
      if (isAreaTarget) {
        void AudioQueue.interruptWith((opts) =>
          TtsService.speakText(`Kamu sudah sampai di ${area.name}.`, opts),
        );
        router.replace('/(tabs)');
        return;
      }
      if (!targetPoi) return;
      NavigationSession.markArrived(targetPoi.id);
      void announceArrival(targetPoi);
      // Catat kunjungan dan selesaikan step di trail session jika sedang aktif
      void VisitRepository.markVisited(targetPoi.id);
      void TrailSessionStore.update((s) => completeTrailStep(s, targetPoi.id, Date.now()));
      // Auto-redirect langsung ke halaman detail tenant
      router.replace({
        pathname: '/poi/[id]',
        params: { id: targetPoi.id, fromTrail: '1', arrived: '1' },
      });
      return;
    }

    // 2. Cek audio cue pengurangan 20m
    if (prevDistanceRef.current !== null && !navStatus.hasArrived) {
      const shouldCue = shouldTriggerDistanceAudioCue(prevDistanceRef.current, currentDist, 20);
      if (shouldCue) {
        let dirText = 'lurus';
        if (navStatus.deviationDeg > 20) dirText = 'kanan';
        else if (navStatus.deviationDeg < -20) dirText = 'kiri';

        void AudioQueue.interruptWith((opts) =>
          TtsService.speakNavigationCue(currentDist, dirText, opts),
        );
      }
    }

    prevDistanceRef.current = currentDist;
  }, [navStatus, targetPoi, isAreaTarget, area.name]);

  // Center kamera ke posisi user dan target
  const handleRecenter = useCallback(() => {
    if (position && targetCoord) {
      mapRef.current?.easeTo({
        center: [position.coordinate.longitude, position.coordinate.latitude],
        zoom: 18,
        duration: 800,
      });
    }
  }, [position, targetCoord]);

  const popupPoiDistanceM = useMemo(() => {
    if (!popupPoi || !position) return null;
    return Math.round(
      haversineM(position.coordinate, {
        latitude: popupPoi.latitude,
        longitude: popupPoi.longitude,
      }),
    );
  }, [popupPoi, position]);

  if (!targetPoi && !isAreaTarget) {
    return (
      <View style={[styles.centerContainer, { paddingTop: insets.top }]}>
        <Text style={styles.errorText}>Tenant tujuan tidak ditemukan</Text>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>Kembali</Text>
        </Pressable>
      </View>
    );
  }

  const spin = rotateAnim.interpolate({
    inputRange: [-180, 180],
    outputRange: ['-180deg', '180deg'],
  });

  return (
    <View style={styles.container}>
      {/* Peta Fullscreen dengan polyline garis rute */}
      <OsmMap
        mapRef={mapRef}
        userPosition={position}
        selectedPoiId={popupPoi?.id ?? targetPoi?.id}
        visitedPoiIds={visitedPoiIds}
        routePoints={routePoints}
        onSelectPoi={(poi) => setPopupPoi(poi)}
        onMapPress={() => setPopupPoi(null)}
      />

      {/* Header Bar Navigasi Mengambang sesuai Figma #334:43229 */}
      <View style={[styles.topHeaderCard, { top: insets.top + 12 }]}>
        <Pressable
          style={styles.headerInfoCol}
          disabled={!targetPoi}
          onPress={() => {
            if (targetPoi) router.push(`/poi/${targetPoi.id}`);
          }}
          accessibilityRole="button"
          accessibilityLabel={targetPoi ? `Buka detail ${targetName}` : `Navigasi menuju ${targetName}`}
        >
          <Text style={styles.navSubLabel}>Navigasi menuju</Text>
          <Text style={styles.navPoiName} numberOfLines={1}>
            {targetName}
          </Text>
        </Pressable>

        <Pressable
          style={styles.headerCloseBtn}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Tutup navigasi"
        >
          <Ionicons name="close" size={26} color="#FF6B00" />
        </Pressable>
      </View>

      {/* Floating Recenter GPS Button di kanan bawah di atas bottom card */}
      <Pressable
        style={[styles.floatingGpsBtn, { bottom: Math.max(insets.bottom, 16) + 130 }]}
        onPress={handleRecenter}
        accessibilityRole="button"
        accessibilityLabel="Pusatkan peta ke posisi saat ini"
      >
        <MaterialCommunityIcons name="crosshairs-gps" size={24} color="#5A5A5A" />
      </Pressable>

      {/* Banner Sinyal GPS Lemah jika akurasi > 30m */}
      {position && position.accuracyM > 30 ? (
        <View style={[styles.gpsWarningBanner, { top: insets.top + 88 }]}>
          <Ionicons name="warning-outline" size={16} color="#BA1A1A" />
          <Text style={styles.gpsWarningText}>
            Sinyal GPS lemah (akurasi ~{Math.round(position.accuracyM)}m). Menunggu sinyal lebih presisi...
          </Text>
        </View>
      ) : null}

      {passingPoi && !hasArrivedState ? (
        <View style={[styles.passingCard, { bottom: Math.max(insets.bottom, 16) + 196 }]}>
          <MaterialCommunityIcons name="storefront-outline" size={20} color="#FF8316" />
          <Text style={styles.passingText} numberOfLines={1}>
            Dekat {passingPoi.name}
          </Text>
          <Pressable
            style={styles.passingListenBtn}
            onPress={handleListenPassing}
            accessibilityRole="button"
            accessibilityLabel={
              playingPoiId === passingPoi.id
                ? `Hentikan cerita ${passingPoi.name}`
                : `Dengar cerita ${passingPoi.name}`
            }
          >
            <Ionicons
              name={playingPoiId === passingPoi.id ? 'stop' : 'volume-high'}
              size={16}
              color="#FFFFFF"
            />
            <Text style={styles.passingListenText}>
              {playingPoiId === passingPoi.id ? 'Stop' : 'Dengar cerita'}
            </Text>
          </Pressable>
          <Pressable
            onPress={handleDismissPassing}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Tutup"
          >
            <Ionicons name="close" size={20} color="#5A5A5A" />
          </Pressable>
        </View>
      ) : null}

      {/* Modal / Card Info Navigasi Bagian Bawah */}
      <View style={[styles.bottomCardWrapper, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {hasArrivedState || (navStatus && navStatus.hasArrived) ? (
          // Status Sudah Sampai (AC F06-3: <= 10m) — otomatis membuka halaman detail tenant
          <View style={styles.arrivalBox}>
            <View style={styles.arrivalIconCircle}>
              <Ionicons name="checkmark-done" size={28} color="#FFFFFF" />
            </View>
            <View style={styles.arrivalTextBox}>
              <Text style={styles.arrivalTitle}>Kamu sudah sampai!</Text>
              <Text style={styles.arrivalSubtitle}>
                {isAreaTarget
                  ? `Kamu telah memasuki kawasan ${targetName}. Kembali ke peta eksplorasi...`
                  : `Kamu berada dalam jarak ≤10m dari ${targetName}. Membuka halaman detail...`}
              </Text>
            </View>
          </View>
        ) : (
          // Status Sedang Dipandu Sesuai Figma #334:43229
          <View style={styles.bottomCard}>
            {/* Kiri: Total Estimasi Waktu & Jarak */}
            <View style={styles.bottomLeftCol}>
              <Text style={styles.mainEtaText} numberOfLines={1}>
                {etaFormatted}
              </Text>
              <Text style={styles.mainDistanceText} numberOfLines={1}>
                {distanceFormatted}
              </Text>
            </View>

            {/* Kanan: Badge Oranye Manuver Belokan */}
            <View style={styles.maneuverBadge}>
              <Animated.View style={[styles.arrowContainer, { transform: [{ rotate: spin }] }]}>
                <Ionicons
                  name={
                    navStatus?.isOnTarget
                      ? 'arrow-up'
                      : navStatus && navStatus.deviationDeg > 0
                        ? 'arrow-forward'
                        : 'arrow-back'
                  }
                  size={24}
                  color="#FFFFFF"
                />
              </Animated.View>
              <View style={styles.maneuverTextCol}>
                <Text style={styles.maneuverTimeText} numberOfLines={1}>
                  {navStatus ? `${Math.max(1, Math.ceil(navStatus.distanceM / 60))} menit lagi` : '~ mnt'}
                </Text>
                <Text style={styles.maneuverActionText} numberOfLines={1}>
                  {maneuverText}
                </Text>
              </View>
            </View>
          </View>
        )}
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
        onNavigate={
          popupPoi && popupPoi.id !== targetPoi?.id
            ? (poi) => {
                setPopupPoi(null);
                router.replace(`/navigate/${poi.id}`);
              }
            : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCF9F8',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#FCF9F8',
  },
  errorText: {
    fontFamily: fontFamily.semibold,
    fontSize: 16,
    color: '#1B1B1C',
    marginBottom: 16,
  },
  backBtn: {
    backgroundColor: '#FF8316',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  backBtnText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    color: '#FFFFFF',
  },
  topHeaderCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 30,
    paddingVertical: 14,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
  },
  headerInfoCol: {
    flex: 1,
    marginRight: 12,
  },
  navSubLabel: {
    fontFamily: fontFamily.regular,
    fontSize: 14,
    lineHeight: 18,
    color: '#666666',
  },
  navPoiName: {
    fontFamily: fontFamily.bold,
    fontSize: 18,
    lineHeight: 24,
    color: '#1E1E1E',
    marginTop: 2,
  },
  headerCloseBtn: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  floatingGpsBtn: {
    position: 'absolute',
    right: 20,
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    zIndex: 10,
  },
  gpsWarningBanner: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: '#FFDAD6',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 9,
  },
  gpsWarningText: {
    flex: 1,
    fontFamily: fontFamily.medium,
    fontSize: 12,
    color: '#BA1A1A',
  },
  passingCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 14,
    zIndex: 10,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
  },
  passingText: {
    flex: 1,
    fontFamily: fontFamily.medium,
    fontSize: 14,
    color: '#1E1E1E',
  },
  passingListenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FF8316',
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  passingListenText: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    color: '#FFFFFF',
  },
  bottomCardWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    zIndex: 10,
  },
  bottomCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 30,
    paddingVertical: 22,
    paddingHorizontal: 22,
    minHeight: 104,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
  },
  bottomLeftCol: {
    flex: 1,
    justifyContent: 'center',
  },
  mainEtaText: {
    fontFamily: fontFamily.bold,
    fontSize: 28,
    lineHeight: 34,
    color: '#1E1E1E',
  },
  mainDistanceText: {
    fontFamily: fontFamily.regular,
    fontSize: 15,
    lineHeight: 20,
    color: '#666666',
    marginTop: 4,
  },
  maneuverBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FF8316',
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 10,
  },
  arrowContainer: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  maneuverTextCol: {
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  maneuverTimeText: {
    fontFamily: fontFamily.bold,
    fontSize: 13,
    lineHeight: 17,
    color: '#FFFFFF',
  },
  maneuverActionText: {
    fontFamily: fontFamily.regular,
    fontSize: 12,
    lineHeight: 15,
    color: '#FFFFFF',
  },
  arrivalBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 30,
    paddingVertical: 20,
    paddingHorizontal: 20,
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
  },
  arrivalIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#2E9E4F',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  arrivalTextBox: {
    alignItems: 'center',
  },
  arrivalTitle: {
    fontFamily: fontFamily.bold,
    fontSize: 20,
    color: '#1B1B1C',
  },
  arrivalSubtitle: {
    fontFamily: fontFamily.regular,
    fontSize: 13,
    color: '#5A5A5A',
    textAlign: 'center',
    marginTop: 4,
  },
});
