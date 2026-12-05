// Client API & Repository Paspor Kuliner & Ulasan Tenant (F10).
// Menghubungkan Frontend ke endpoint Backend (/v1/reviews, /v1/pois/:poiId/reviews, /v1/passport).
// Pengguna yang login: data ditulis ke server (penyimpanan lokal hanya cache); bila server tak
// terjangkau, penulisan gagal dengan NETWORK_ERROR agar data tidak tertinggal di perangkat saja.
// Mode tamu (tanpa token): seluruh data disimpan lokal di AsyncStorage.

import { getPoiById, getPois } from '@/features/poi';
import { API_BASE_URL, apiFetch, hasAuthToken, readApiError } from '@/lib/api';
import { fail, ok, type Result } from '@/lib/result';
import { accountScopedKey, currentAccountProfile, load, save } from '@/storage';
import type { Trail } from '@/types/content';
import { loadPublicReviews, replaceOwnerPublicReviews } from './publicReviews';
import { PoiRatingStore } from './ratings';
import {
  calculateTrailProgress,
  computePoiReviewStats,
  evaluateBadges,
  INITIAL_PASSPORT_STATE,
  recordReview,
  recordStamp,
  validateReviewMenuItems,
  type CreatePoiReviewInput,
  type PassportState,
  type PoiReview,
  type PoiReviewStats,
  type StampRecord,
  type TrailProgress,
  type UnlockedBadge,
  type UpdatePoiReviewInput,
} from './index';

const PASSPORT_STORAGE_KEY = 'passport.v1';

const DEFAULT_API_BASE_URL = API_BASE_URL;

const OFFLINE_MESSAGE = 'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.';

export type PassportSummaryResponse = {
  stamps: Record<string, StampRecord>;
  unlockedBadgeIds: string[];
  badges: UnlockedBadge[];
  trails: TrailProgress[];
  reviews: PoiReview[];
  stats: {
    totalPois: number;
    stampedPoisCount: number;
    completionPercentage: number;
    totalReviews: number;
    totalMenuItemsTried: number;
    unlockedBadgesCount: number;
    totalBadges: number;
  };
};

export type SubmitReviewResult = {
  review: PoiReview;
  stamp: StampRecord;
  isNewStamp: boolean;
  newlyUnlockedBadges: UnlockedBadge[];
  passport: PassportState;
};

export type PoiReviewsResult = {
  poiId: string;
  poiName: string;
  stats: PoiReviewStats;
  reviews: PoiReview[];
};

async function failFromResponse<T>(res: Response, fallbackMessage: string): Promise<Result<T>> {
  const { code, message } = await readApiError(res);
  return fail(code, message ?? fallbackMessage);
}

// Sama dengan aturan photoPath di backend (path relatif Storage).
const SAFE_STORAGE_PATH_RE = /^(?!\/)(?!\\)(?!.*\.\.)[A-Za-z0-9._/-]+$/;
const LOCAL_URI_RE = /^(file|content|ph|assets-library):/i;

const PHOTO_MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const PHOTO_UPLOAD_FAILED = 'Foto gagal diunggah. Coba lagi atau kirim ulasan tanpa foto.';

/**
 * Mengubah photoPath dari form menjadi path Storage untuk server. Foto lokal (file://, content://)
 * diunggah dulu lewat POST /v1/reviews/photos; path Storage yang sudah ada dipakai apa adanya.
 */
async function resolveServerPhotoPath(
  photoPath: string | null | undefined,
  apiBaseUrl: string,
): Promise<Result<string | null>> {
  const trimmed = photoPath?.trim();
  if (!trimmed) return ok(null);
  if (!LOCAL_URI_RE.test(trimmed)) {
    return ok(SAFE_STORAGE_PATH_RE.test(trimmed) ? trimmed : null);
  }

  let blob: Blob;
  try {
    blob = await (await fetch(trimmed)).blob();
  } catch (e) {
    return fail('STORAGE_ERROR', 'Foto tidak bisa dibaca dari perangkat.', e);
  }
  const ext = trimmed.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  const contentType = PHOTO_MIME_BY_EXT[ext] ?? (blob.type || 'image/jpeg');

  const res = await apiFetch('/reviews/photos', { method: 'POST', raw: { body: blob, contentType } }, apiBaseUrl);
  if (!res.ok) return failFromResponse(res, PHOTO_UPLOAD_FAILED);
  const data = (await res.json()) as { photoPath: string };
  return ok(data.photoPath);
}

const LEGACY_DEFAULT_NAME = 'Kuliner Explorer';

async function authorName(): Promise<string> {
  const { owner, displayName } = await currentAccountProfile();
  if (displayName) return displayName;
  return owner === 'guest' ? 'Tamu' : owner.split('@')[0];
}

function mergeReviews(primary: PoiReview[], extra: PoiReview[]): PoiReview[] {
  const ids = new Set(primary.map((r) => r.id));
  return [...primary, ...extra.filter((r) => !ids.has(r.id))].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

function loadBundledTrails(): Trail[] {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@/data/trails.json') as Trail[];
  } catch {
    return [];
  }
}

export const PassportReviewApi = {
  /**
   * Memuat state Paspor Kuliner lokal dari AsyncStorage.
   */
  async loadLocalPassport(): Promise<PassportState> {
    const key = await accountScopedKey(PASSPORT_STORAGE_KEY);
    const saved = await load<PassportState>(key, INITIAL_PASSPORT_STATE);
    return {
      stamps: saved.stamps ?? {},
      unlockedBadgeIds: saved.unlockedBadgeIds ?? [],
      reviews: saved.reviews ?? [],
    };
  },

  /**
   * Menyimpan state Paspor Kuliner ke AsyncStorage.
   */
  async saveLocalPassport(state: PassportState): Promise<void> {
    await save(await accountScopedKey(PASSPORT_STORAGE_KEY), state);
    // Ulasan lama tersimpan dengan nama bawaan; tampilkan nama pemilik akunnya.
    const { owner } = await currentAccountProfile();
    const name = await authorName();
    const ownReviews = (state.reviews ?? []).map((r) =>
      !r.userDisplayName || r.userDisplayName === LEGACY_DEFAULT_NAME ? { ...r, userDisplayName: name } : r,
    );
    const allReviews = await replaceOwnerPublicReviews(owner, ownReviews);
    PoiRatingStore.updateWithReviews(allReviews);
  },

  /**
   * Mengambil data lengkap Paspor Kuliner dari Backend (`GET /v1/passport`),
   * atau menghitungnya secara lokal jika sedang offline / mode tamu.
   */
  async getPassport(apiBaseUrl: string = DEFAULT_API_BASE_URL): Promise<Result<PassportSummaryResponse>> {
    try {
      if (await hasAuthToken()) {
        const res = await apiFetch('/passport', {}, apiBaseUrl);
        if (res.ok) {
          const data = (await res.json()) as PassportSummaryResponse;
          await this.saveLocalPassport({
            stamps: data.stamps,
            unlockedBadgeIds: data.unlockedBadgeIds,
            reviews: data.reviews,
          });
          return ok(data);
        }
      }
    } catch {
      // Offline: tampilkan cache lokal terakhir
    }

    const local = await this.loadLocalPassport();
    const trails = loadBundledTrails();
    const pois = getPois();
    const { updatedState } = evaluateBadges(trails, local);
    const stampedPoiIds = Object.keys(updatedState.stamps);
    const trailProgress = trails.map((t) => calculateTrailProgress(t, stampedPoiIds));
    const reviews = updatedState.reviews ?? [];
    const triedMenus = new Set(reviews.flatMap((r) => r.menuItemIds));

    return ok({
      stamps: updatedState.stamps,
      unlockedBadgeIds: updatedState.unlockedBadgeIds,
      badges: trails
        .filter((t) => updatedState.unlockedBadgeIds.includes(t.id))
        .map((t) => ({
          id: t.id,
          name: t.badgeName,
          icon: t.badgeIcon,
          trailId: t.id,
          unlockedAt: new Date().toISOString(),
        })),
      trails: trailProgress,
      reviews,
      stats: {
        totalPois: pois.length,
        stampedPoisCount: stampedPoiIds.length,
        completionPercentage:
          pois.length > 0 ? Math.round((stampedPoiIds.length / pois.length) * 100) : 0,
        totalReviews: reviews.length,
        totalMenuItemsTried: triedMenus.size,
        unlockedBadgesCount: updatedState.unlockedBadgeIds.length,
        totalBadges: trails.length,
      },
    });
  },

  /**
   * Mengambil seluruh ulasan & statistik rating untuk satu POI (`GET /v1/pois/:poiId/reviews`),
   * dengan fallback ke ulasan lokal jika offline.
   */
  async getPoiReviews(
    poiId: string,
    apiBaseUrl: string = DEFAULT_API_BASE_URL,
  ): Promise<Result<PoiReviewsResult>> {
    const poi = getPoiById(poiId);
    if (!poi) {
      return fail('NOT_FOUND', `Tenant ${poiId} tidak ditemukan.`);
    }

    try {
      const res = await apiFetch(`/pois/${encodeURIComponent(poiId)}/reviews`, {}, apiBaseUrl);
      if (res.ok) {
        const data = (await res.json()) as PoiReviewsResult;
        const deviceReviews = (await loadPublicReviews()).filter((r) => r.poiId === poiId);
        if (deviceReviews.length === 0) return ok(data);
        const reviews = mergeReviews(data.reviews, deviceReviews);
        return ok({ ...data, reviews, stats: computePoiReviewStats(reviews, poi.menu) });
      }
      if (res.status === 404) {
        return fail('NOT_FOUND', `Tenant ${poiId} tidak ditemukan.`);
      }
    } catch {
      // Fallback ke ulasan yang tersimpan di perangkat
    }

    const poiReviews = (await loadPublicReviews()).filter((r) => r.poiId === poiId);
    const stats = computePoiReviewStats(poiReviews, poi.menu);

    return ok({
      poiId: poi.id,
      poiName: poi.name,
      stats,
      reviews: poiReviews,
    });
  },

  /**
   * Mengirim ulasan baru beserta daftar menu yang dimakan (`POST /v1/reviews`),
   * otomatis mencatat stempel paspor & mengevaluasi lencana baru.
   */
  async submitReview(
    input: CreatePoiReviewInput,
    apiBaseUrl: string = DEFAULT_API_BASE_URL,
  ): Promise<Result<SubmitReviewResult>> {
    const poi = getPoiById(input.poiId);
    if (!poi) {
      return fail('NOT_FOUND', `Tenant ${input.poiId} tidak ditemukan.`);
    }

    if (input.rating < 1 || input.rating > 5 || !Number.isInteger(input.rating)) {
      return fail('VALIDATION_ERROR', 'Rating harus berupa angka bulat antara 1 sampai 5.');
    }

    if (input.reviewText && input.reviewText.trim().length > 1000) {
      return fail('VALIDATION_ERROR', 'Teks ulasan maksimal 1000 karakter.');
    }

    if (input.menuItemIds && input.menuItemIds.length > 0) {
      const menuCheck = validateReviewMenuItems(poi, input.menuItemIds);
      if (!menuCheck.valid) {
        return fail(
          'VALIDATION_ERROR',
          `Menu [${menuCheck.invalidMenuItemIds.join(', ')}] bukan milik tenant ${poi.name}.`,
        );
      }
    }

    if (await hasAuthToken()) {
      try {
        const photo = await resolveServerPhotoPath(input.photoPath, apiBaseUrl);
        if (!photo.ok) return photo;
        const res = await apiFetch(
          '/reviews',
          {
            method: 'POST',
            body: {
              poiId: input.poiId,
              rating: input.rating,
              reviewText: input.reviewText ?? null,
              photoPath: photo.data,
              menuItemIds: input.menuItemIds ?? [],
            },
          },
          apiBaseUrl,
        );

        if (res.ok) {
          const data = (await res.json()) as {
            review: PoiReview;
            stamp: StampRecord;
            isNewStamp: boolean;
            newlyUnlockedBadges: UnlockedBadge[];
            passport: PassportSummaryResponse;
          };
          const syncedState: PassportState = {
            stamps: data.passport.stamps,
            unlockedBadgeIds: data.passport.unlockedBadgeIds,
            reviews: data.passport.reviews,
          };
          await this.saveLocalPassport(syncedState);
          return ok({
            review: data.review,
            stamp: data.stamp,
            isNewStamp: data.isNewStamp,
            newlyUnlockedBadges: data.newlyUnlockedBadges,
            passport: syncedState,
          });
        }

        return failFromResponse(res, 'Gagal menyimpan ulasan ke server.');
      } catch (e) {
        return fail('NETWORK_ERROR', OFFLINE_MESSAGE, e);
      }
    }

    const current = await this.loadLocalPassport();
    const isNewStamp = !(input.poiId in current.stamps);
    const { updatedState: afterReview, review } = recordReview(current, {
      ...input,
      userId: input.userId ?? (await currentAccountProfile()).owner,
      userDisplayName: input.userDisplayName ?? (await authorName()),
    });
    const trails = loadBundledTrails();
    const { updatedState: afterBadges, newlyUnlockedBadges } = evaluateBadges(trails, afterReview);

    await this.saveLocalPassport(afterBadges);

    return ok({
      review,
      stamp: afterBadges.stamps[input.poiId],
      isNewStamp,
      newlyUnlockedBadges,
      passport: afterBadges,
    });
  },

  /**
   * Memperbarui ulasan milik pengguna (`PATCH /v1/reviews/:reviewId`).
   */
  async updateReview(
    reviewId: string,
    patch: UpdatePoiReviewInput,
    apiBaseUrl: string = DEFAULT_API_BASE_URL,
  ): Promise<Result<PoiReview>> {
    if (await hasAuthToken()) {
      try {
        let body = patch;
        if (patch.photoPath !== undefined) {
          const photo = await resolveServerPhotoPath(patch.photoPath, apiBaseUrl);
          if (!photo.ok) return photo;
          body = { ...patch, photoPath: photo.data };
        }
        const res = await apiFetch(
          `/reviews/${encodeURIComponent(reviewId)}`,
          { method: 'PATCH', body },
          apiBaseUrl,
        );
        if (res.ok) {
          const data = (await res.json()) as { review: PoiReview };
          const current = await this.loadLocalPassport();
          await this.saveLocalPassport({
            ...current,
            reviews: (current.reviews ?? []).map((r) => (r.id === reviewId ? data.review : r)),
          });
          return ok(data.review);
        }
        return failFromResponse(res, 'Gagal memperbarui ulasan.');
      } catch (e) {
        return fail('NETWORK_ERROR', OFFLINE_MESSAGE, e);
      }
    }

    const current = await this.loadLocalPassport();
    const reviews = current.reviews ?? [];
    const idx = reviews.findIndex((r) => r.id === reviewId);
    if (idx === -1) {
      return fail('NOT_FOUND', 'Ulasan tidak ditemukan.');
    }

    const existing = reviews[idx];
    if (patch.menuItemIds) {
      const poi = getPoiById(existing.poiId);
      if (poi) {
        const check = validateReviewMenuItems(poi, patch.menuItemIds);
        if (!check.valid) {
          return fail(
            'VALIDATION_ERROR',
            `Menu [${check.invalidMenuItemIds.join(', ')}] bukan milik tenant ${poi.name}.`,
          );
        }
      }
    }

    const updated: PoiReview = {
      ...existing,
      ...(patch.rating !== undefined ? { rating: patch.rating } : {}),
      ...(patch.reviewText !== undefined
        ? { reviewText: patch.reviewText?.trim() ? patch.reviewText.trim() : null }
        : {}),
      ...(patch.photoPath !== undefined
        ? { photoPath: patch.photoPath?.trim() ? patch.photoPath.trim() : null }
        : {}),
      ...(patch.menuItemIds !== undefined
        ? { menuItemIds: Array.from(new Set(patch.menuItemIds)) }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    const nextReviews = [...reviews];
    nextReviews[idx] = updated;
    await this.saveLocalPassport({ ...current, reviews: nextReviews });

    return ok(updated);
  },

  /**
   * Menghapus ulasan milik pengguna (`DELETE /v1/reviews/:reviewId`).
   */
  async deleteReview(
    reviewId: string,
    apiBaseUrl: string = DEFAULT_API_BASE_URL,
  ): Promise<Result<void>> {
    if (await hasAuthToken()) {
      try {
        const res = await apiFetch(
          `/reviews/${encodeURIComponent(reviewId)}`,
          { method: 'DELETE' },
          apiBaseUrl,
        );
        if (res.ok) {
          const current = await this.loadLocalPassport();
          await this.saveLocalPassport({
            ...current,
            reviews: (current.reviews ?? []).filter((r) => r.id !== reviewId),
          });
          return ok(undefined);
        }
        return failFromResponse(res, 'Gagal menghapus ulasan.');
      } catch (e) {
        return fail('NETWORK_ERROR', OFFLINE_MESSAGE, e);
      }
    }

    const current = await this.loadLocalPassport();
    const reviews = current.reviews ?? [];
    if (!reviews.some((r) => r.id === reviewId)) {
      return fail('NOT_FOUND', 'Ulasan tidak ditemukan.');
    }

    await this.saveLocalPassport({
      ...current,
      reviews: reviews.filter((r) => r.id !== reviewId),
    });
    return ok(undefined);
  },

  /**
   * Mencatat stempel kunjungan tenant secara idempoten (`POST /v1/passport/stamps`).
   */
  async stampPoi(
    poiId: string,
    apiBaseUrl: string = DEFAULT_API_BASE_URL,
  ): Promise<
    Result<{
      stamp: StampRecord;
      isNewStamp: boolean;
      newlyUnlockedBadges: UnlockedBadge[];
      passport: PassportState;
    }>
  > {
    const poi = getPoiById(poiId);
    if (!poi) {
      return fail('NOT_FOUND', `Tenant ${poiId} tidak ditemukan.`);
    }

    if (await hasAuthToken()) {
      try {
        const res = await apiFetch('/passport/stamps', { method: 'POST', body: { poiId } }, apiBaseUrl);
        if (res.ok) {
          const data = (await res.json()) as {
            stamp: StampRecord;
            isNewStamp: boolean;
            newlyUnlockedBadges: UnlockedBadge[];
            passport: PassportSummaryResponse;
          };
          const syncedState: PassportState = {
            stamps: data.passport.stamps,
            unlockedBadgeIds: data.passport.unlockedBadgeIds,
            reviews: data.passport.reviews,
          };
          await this.saveLocalPassport(syncedState);
          return ok({
            stamp: data.stamp,
            isNewStamp: data.isNewStamp,
            newlyUnlockedBadges: data.newlyUnlockedBadges,
            passport: syncedState,
          });
        }
        return failFromResponse(res, 'Gagal mencatat stempel.');
      } catch (e) {
        return fail('NETWORK_ERROR', OFFLINE_MESSAGE, e);
      }
    }

    const current = await this.loadLocalPassport();
    const isNewStamp = !(poiId in current.stamps);
    const afterStamp = recordStamp(current, poiId);
    const trails = loadBundledTrails();
    const { updatedState: afterBadges, newlyUnlockedBadges } = evaluateBadges(trails, afterStamp);

    await this.saveLocalPassport(afterBadges);

    return ok({
      stamp: afterBadges.stamps[poiId],
      isNewStamp,
      newlyUnlockedBadges,
      passport: afterBadges,
    });
  },
};

export const PassportClient = PassportReviewApi;

