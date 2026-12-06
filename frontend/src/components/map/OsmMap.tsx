import { Camera, type CameraRef, Map } from '@maplibre/maplibre-react-native';
import React, { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { INITIAL_CAMERA, MAP_STYLE } from '@/constants/map';
import type { UserPosition } from '@/features/location';
import { getPois } from '@/features/poi';
import { haversineM, type LatLng } from '@/lib/geo';
import type { Poi } from '@/types/content';
import { AreaOverlay } from './AreaOverlay';
import { MapAttribution } from './MapAttribution';
import { PoiMarker } from './PoiMarker';
import { RouteLine } from './RouteLine';
import { UserLocation } from './UserLocation';

export type OsmMapProps = {
  pois?: Poi[];
  userPosition?: UserPosition | null;
  selectedPoiId?: string | null;
  /** ID POI yang sudah dikunjungi (dwell event) → marker hijau. */
  visitedPoiIds?: ReadonlySet<string>;
  exploreMode?: boolean;
  onSelectPoi?: (poi: Poi) => void;
  onMapPress?: () => void;
  /** Ref ke kamera MapLibre (easeTo / flyTo / fitBounds). */
  mapRef?: React.Ref<CameraRef>;
  /** Titik rute navigasi aktif (mengikuti jalan, atau [userPosition, targetPoi] sebagai fallback). */
  routePoints?: LatLng[];
};

// Peta MapLibre dengan basemap tile OpenStreetMap.
export function OsmMap({
  pois,
  userPosition,
  selectedPoiId,
  visitedPoiIds,
  exploreMode = false,
  onSelectPoi,
  onMapPress,
  mapRef,
  routePoints,
}: OsmMapProps) {
  const markerPois = pois ?? getPois();
  const lastMarkerPressAtRef = useRef(0);

  const handleSelectPoi = useCallback(
    (poi: Poi) => {
      lastMarkerPressAtRef.current = Date.now();
      onSelectPoi?.(poi);
    },
    [onSelectPoi],
  );

  const handleMapPress = useCallback(
    (event?: { nativeEvent?: { id?: string; lngLat?: [number, number] } }) => {
      // Abaikan event yang baru saja bubble dari klik Marker
      if (Date.now() - lastMarkerPressAtRef.current < 350) return;

      const markerId = event?.nativeEvent?.id;
      if (typeof markerId === 'string' && markerId.startsWith('poi-')) {
        const poiId = markerId.slice(4);
        const matched = markerPois.find((p) => p.id === poiId);
        if (matched) {
          handleSelectPoi(matched);
          return;
        }
      }

      // Fallback: jika klik mendarat tepat di dekat pin tenant (<= 12m), pilih tenant terdekat
      const lngLat = event?.nativeEvent?.lngLat;
      if (Array.isArray(lngLat) && lngLat.length >= 2 && onSelectPoi) {
        const tapCoord: LatLng = { latitude: lngLat[1], longitude: lngLat[0] };
        let nearest: Poi | null = null;
        let nearestDist = 12;
        for (const poi of markerPois) {
          const dist = haversineM(tapCoord, {
            latitude: poi.latitude,
            longitude: poi.longitude,
          });
          if (dist <= nearestDist) {
            nearestDist = dist;
            nearest = poi;
          }
        }
        if (nearest) {
          handleSelectPoi(nearest);
          return;
        }
      }

      onMapPress?.();
    },
    [markerPois, handleSelectPoi, onSelectPoi, onMapPress],
  );

  return (
    <View style={styles.container}>
      <Map
        style={styles.map}
        mapStyle={MAP_STYLE}
        compass={false}
        logo={false}
        attribution={false}
        touchPitch={false}
        onPress={handleMapPress}
      >
        <Camera ref={mapRef} initialViewState={INITIAL_CAMERA} maxZoom={19} />
        <AreaOverlay />
        {routePoints && routePoints.length >= 2 ? (
          <RouteLine points={routePoints} />
        ) : null}
        {userPosition ? (
          <UserLocation
            position={userPosition.coordinate}
            accuracyM={userPosition.accuracyM}
            exploreMode={exploreMode}
          />
        ) : null}
        {markerPois.map((poi) => (
          <PoiMarker
            key={poi.id}
            poi={poi}
            selected={selectedPoiId === poi.id}
            visited={visitedPoiIds?.has(poi.id) ?? false}
            onPress={handleSelectPoi}
          />
        ))}
      </Map>
      <MapAttribution />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
});
