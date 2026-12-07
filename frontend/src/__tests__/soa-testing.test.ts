// ============================================================================
// SOA Testing Suite (Tier 1 - Tier 4) untuk Frontend ManganYuk!
// ============================================================================

import areaJson from '@/data/area.json';
import { filterByHalalPreference, getPois, getPoiById } from '@/features/poi';
import {
  getNearbyPoisSorted,
  isInsideGeofence,
  stepGeofence,
  type GeofenceState,
} from '@/features/geofence';
import { computeNavigationStatus, computeRouteNavigationStatus } from '@/features/navigation';
import { getRecommendations } from '@/features/recommendation';
import { searchPois } from '@/features/search';
import { planTrail } from '@/features/trail';
import { haversineM } from '@/lib/geo';
import {
  isValidInternalRoute,
  isValidPoiId,
  sanitizeNumber,
  sanitizePoiId,
  sanitizeTastes,
} from '@/lib/validation';

const allPois = getPois();
const areaGeom = { center: areaJson.center, entryRadiusM: areaJson.entryRadiusM, exitHysteresisM: areaJson.exitHysteresisM };

// ============================================================================
// TIER 1: SERVICE LEVEL (Functional, Security, Performance)
// ============================================================================
describe('SOA Tier 1 (Frontend): Service Level — Functional & Negative Cases', () => {
  it('menghitung jarak haversine = 0 untuk koordinat identik dan positif untuk dua titik berbeda', () => {
    expect(haversineM(areaJson.center, areaJson.center)).toBe(0);
    const poi1 = allPois[0]!;
    expect(
      haversineM(areaJson.center, { latitude: poi1.latitude, longitude: poi1.longitude }),
    ).toBeGreaterThanOrEqual(0);
  });

  it('menangani input negatif pada trail planner (budget 0 atau durasi 0) tanpa crash', () => {
    const res = planTrail({
      userPosition: areaJson.center,
      pois: allPois,
      durationMin: 0,
      budget: 0,
    });
    expect(res.steps).toEqual([]);
    expect(res.totalEstimatedCostIdr).toBe(0);
  });

  it('menangani query pencarian kosong & kata tak cocok dengan aman', () => {
    const empty = searchPois(allPois, { query: '' });
    expect(empty.results.length).toBe(allPois.length);

    const none = searchPois(allPois, { query: 'zzzzzzzzzznotexist' });
    expect(none.results).toEqual([]);
  });
});

describe('SOA Tier 1 (Frontend): Service Level — Security & Input Sanitization', () => {
  it('menolak payload SQLi, XSS, path traversal, dan open redirect pada validator rute & POI', () => {
    const maliciousInputs = [
      "' OR '1'='1",
      '<script>alert(1)</script>',
      '../../etc/passwd',
      'https://evil.example/phish',
      '//evil.example',
      'javascript:alert(1)',
      'P01; DROP TABLE pois;--',
    ];

    for (const bad of maliciousInputs) {
      expect(isValidPoiId(bad)).toBe(false);
      expect(sanitizePoiId(bad)).toBeNull();
      expect(isValidInternalRoute(bad)).toBe(false);
      expect(isValidInternalRoute(`/navigate/${bad}`)).toBe(false);
      expect(() => searchPois(allPois, { query: bad })).not.toThrow();
    }

    expect(sanitizeNumber('<script>999</script>', 10000, 5000, 50000)).toBe(5000);
    expect(sanitizeTastes(['pedas', '<script>', 'DROP TABLE'], ['gurih'])).toEqual(['pedas']);
  });
});

describe('SOA Tier 1 (Frontend): Service Level — Performance (31 POI Dataset)', () => {
  it('menjalankan 100 iterasi search, recommendation, trail planner, dan nearby sort < 500ms', () => {
    const halalPois = filterByHalalPreference(allPois, true);
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) {
      searchPois(halalPois, { query: 'batagr' });
      getRecommendations({
        userPosition: areaJson.center,
        pois: halalPois,
        visitedPoiIds: ['P01'],
      });
      planTrail({
        userPosition: areaJson.center,
        pois: halalPois,
        durationMin: 60,
        budget: 75000,
      });
      getNearbyPoisSorted(areaJson.center, allPois, 6);
    }
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(500);
  });
});

// ============================================================================
// TIER 2: PROCESS TESTING (Simulasi Perjalanan GPS di Kawasan)
// ============================================================================
describe('SOA Tier 2 (Frontend): Process Testing — Simulasi Siklus Geofence GPS', () => {
  it('mensimulasikan alur masuk kawasan -> proximity tenant -> dwell >= 3 menit -> exit -> cooldown', () => {
    const targetPoi = getPoiById('P01')!;
    let state: GeofenceState = { area: 'UNKNOWN', pois: {} };
    const tStart = 1_700_000_000_000;

    // 1. Posisi jauh di luar kawasan -> tidak ada event
    const step0 = stepGeofence(
      state,
      { coordinate: { latitude: -6.9, longitude: 107.61 }, accuracyM: 10, timestamp: tStart },
      { area: areaGeom, pois: allPois, now: tStart },
    );
    state = step0.state;
    expect(step0.events).toEqual([]);

    // 2. Masuk ke koordinat P01 (di dalam kawasan & dalam radius P01)
    const step1 = stepGeofence(
      state,
      { coordinate: { latitude: targetPoi.latitude, longitude: targetPoi.longitude }, accuracyM: 8, timestamp: tStart + 5_000 },
      { area: areaGeom, pois: [targetPoi], now: tStart + 5_000 },
    );
    state = step1.state;
    expect(step1.events.some((e) => e.type === 'AREA_ENTRY')).toBe(true);
    expect(step1.events.some((e) => e.type === 'PROXIMITY' && e.poiId === 'P01')).toBe(true);

    // 3. Menetap >= 3 menit -> DWELL tercatat
    const step2 = stepGeofence(
      state,
      { coordinate: { latitude: targetPoi.latitude, longitude: targetPoi.longitude }, accuracyM: 8, timestamp: tStart + 190_000 },
      { area: areaGeom, pois: [targetPoi], now: tStart + 190_000 },
    );
    state = step2.state;
    expect(step2.events.some((e) => e.type === 'DWELL' && e.poiId === 'P01')).toBe(true);

    // 4. Berjalan menjauh > radius + hysteresis -> EXIT tercatat
    const step3 = stepGeofence(
      state,
      { coordinate: { latitude: targetPoi.latitude + 0.001, longitude: targetPoi.longitude + 0.001 }, accuracyM: 8, timestamp: tStart + 200_000 },
      { area: areaGeom, pois: [targetPoi], now: tStart + 200_000 },
    );
    state = step3.state;
    expect(step3.events.some((e) => e.type === 'EXIT' && e.poiId === 'P01')).toBe(true);

    // 5. Kembali mendekat sebelum 30 menit -> tidak memicu PROXIMITY ulang (cooldown aktif)
    const step4 = stepGeofence(
      state,
      { coordinate: { latitude: targetPoi.latitude, longitude: targetPoi.longitude }, accuracyM: 8, timestamp: tStart + 210_000 },
      { area: areaGeom, pois: [targetPoi], now: tStart + 210_000 },
    );
    expect(step4.events.some((e) => e.type === 'PROXIMITY' && e.poiId === 'P01')).toBe(false);
  });
});

// ============================================================================
// TIER 3: END-TO-END FEATURE INTEGRATION
// ============================================================================
describe('SOA Tier 3 (Frontend): End-to-End — Integrasi Preferensi Halal, Trail, & Navigasi', () => {
  it('menghubungkan filter halal -> search -> trail planner -> rekomendasi -> navigasi rute', () => {
    const halalPois = filterByHalalPreference(allPois, true);
    const halalSearch = searchPois(halalPois, {});
    expect(halalSearch.results.length).toBeGreaterThan(0);
    expect(halalSearch.results.every((r) => r.poi.isHalal === true)).toBe(true);

    const trail = planTrail({
      userPosition: areaJson.center,
      pois: halalPois,
      durationMin: 90,
      budget: 100000,
      preferredTastes: ['manis'],
    });
    expect(trail.steps.length).toBeGreaterThan(0);
    expect(trail.steps.every((s) => s.poi.isHalal === true)).toBe(true);
    expect(trail.totalEstimatedCostIdr).toBeLessThanOrEqual(100000);

    const firstTarget = trail.steps[0]!.poi;
    const nav = computeRouteNavigationStatus(
      areaJson.center,
      0,
      { latitude: firstTarget.latitude, longitude: firstTarget.longitude },
      [areaJson.center, { latitude: firstTarget.latitude, longitude: firstTarget.longitude }],
      { arrivalThresholdM: 10, targetToleranceDeg: 30 },
    );
    expect(nav.distanceM).toBeGreaterThanOrEqual(0);

    const recs = getRecommendations({
      userPosition: { latitude: firstTarget.latitude, longitude: firstTarget.longitude },
      pois: halalPois,
      visitedPoiIds: [firstTarget.id],
      referenceTime: new Date('2026-12-08T19:00:00+07:00'),
      limit: 3,
    });
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.every((r) => r.poi.isHalal === true && r.poi.id !== firstTarget.id)).toBe(true);
  });
});

// ============================================================================
// TIER 4: REGRESSION TESTING
// ============================================================================
describe('SOA Tier 4 (Frontend): Regression — Area Navigation, P20 Bounds, & Dataset Integrity', () => {
  it('regresi navigasi luar kawasan: areaJson.id tidak dianggap POI Pxx dan arrivalThreshold memakai entryRadiusM', () => {
    expect(sanitizePoiId(areaJson.id)).toBeNull();
    expect(isInsideGeofence(areaJson.center, areaJson.center, areaJson.entryRadiusM)).toBe(true);

    const outsideStatus = computeNavigationStatus(
      { latitude: areaJson.center.latitude + 0.01, longitude: areaJson.center.longitude },
      180,
      areaJson.center,
      { arrivalThresholdM: areaJson.entryRadiusM, targetToleranceDeg: 30 },
    );
    expect(outsideStatus.hasArrived).toBe(false);

    const arrivedAreaStatus = computeNavigationStatus(
      areaJson.center,
      0,
      areaJson.center,
      { arrivalThresholdM: areaJson.entryRadiusM, targetToleranceDeg: 30 },
    );
    expect(arrivedAreaStatus.hasArrived).toBe(true);
  });

  it('regresi dataset 31 POI termasuk P20 berada dalam area Sudirman Street Food dan memiliki menu', () => {
    expect(allPois.length).toBe(31);
    const p20 = getPoiById('P20');
    expect(p20).toBeDefined();
    expect(
      haversineM(areaJson.center, { latitude: p20!.latitude, longitude: p20!.longitude }),
    ).toBeLessThan(200);

    for (const poi of allPois) {
      expect(isValidPoiId(poi.id)).toBe(true);
      expect(poi.menu.length).toBeGreaterThan(0);
    }
  });
});
