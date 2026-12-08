# Frontend — Mangan Yuk 📱

Aplikasi mobile Expo SDK 58 + React Native + TypeScript dengan routing berbasis file (expo-router).
Konten tenant dibundel di aplikasi (offline). Akun, ulasan, dan paspor memakai API di `backend/`.

## Menjalankan

```bash
npm install
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
npx expo start -c             # dev server; -c wajib setiap kali .env berubah
npx expo run:android          # development build (dibutuhkan untuk lokasi background)
```

Fitur Mode Jelajah (lokasi background dan geofence) tidak berjalan di Expo Go. Pakai development build.

### Environment

| Variabel                    | Isi                                                                       |
|-----------------------------|---------------------------------------------------------------------------|
| `EXPO_PUBLIC_API_URL`       | URL backend lengkap dengan `https://` dan `/v1`, contoh `https://<domain-railway>/v1` |
| `EXPO_PUBLIC_MOCK_LOCATION` | `1` = posisi palsu di Sudirman Street Food (hanya mode development)       |
| `EXPO_PUBLIC_FORCE_MOCK_LOCATION` | `1` = posisi palsu juga di build rilis (demo/tes; profile EAS `production`) |

- Kalau `EXPO_PUBLIC_API_URL` kosong, aplikasi memakai `http://localhost:3000/v1`. Di HP fisik,
  `localhost` adalah HP itu sendiri, jadi login dan daftar akan gagal dengan pesan
  "Tidak dapat terhubung ke server". Untuk backend lokal, pakai IP laptop di Wi-Fi yang sama.
- Nilai `.env` disalin ke bundle saat build. Setelah mengubahnya, restart dengan `npx expo start -c`.
- `.env` tidak ikut ke EAS Build. Untuk build APK, daftarkan lewat
  `eas env:create --name EXPO_PUBLIC_API_URL --value <url> --environment production --visibility plaintext`.

## Script

| Script              | Fungsi                              |
|---------------------|-------------------------------------|
| `npm start`         | Expo dev server                     |
| `npm run android`   | build dan jalankan di Android       |
| `npm run ios`       | build dan jalankan di iOS (macOS)   |
| `npm run lint`      | ESLint (`eslint-config-expo`)       |
| `npm run typecheck` | `tsc --noEmit`                      |
| `npm test`          | Jest (`src/**/__tests__` dan `../unit-test/`) |

### Build APK (EAS)

| Profil           | Hasil                                    |
|------------------|------------------------------------------|
| `development`    | development client, distribusi internal  |
| `preview`        | APK distribusi internal                  |
| `production`     | APK + lokasi mock Sudirman (demo/tes)    |
| `production-apk` | APK dengan environment `production`      |
| `production-store` | App Bundle (AAB) untuk Play Store      |

```bash
eas build --profile production-apk --platform android
```

## Struktur

```
app/
  _layout.tsx, index.tsx       # root stack dan redirect onboarding/auth/beranda
  onboarding/                  # welcome, izin lokasi dan notifikasi, preferensi, mode tanpa lokasi
  auth/                        # login, register
  (tabs)/                      # index (Explore/peta), search, trail, profile, settings
  poi/[id].tsx                 # detail tenant
  navigate/[poiId].tsx         # navigasi rute jalan kaki dan kompas
  trail/                       # planner, itinerary, summary
  passport.tsx                 # Paspor Kuliner
src/
  features/                    # logika per requirement (tabel di bawah)
  components/
    map/                       # OsmMap, PoiMarker, PoiDetailPopup, RouteLine, UserLocation
    poi/                       # NarrationPlayer, ArrivalAudioModal, PoiReviewsSection
    passport/                  # StampBadge, modal ulasan
    recommendation/            # RecommendationSheet
    ui/                        # FloatingTabBar, SettingsModal, AppDialog, dll.
  tasks/                       # background location, aksi notifikasi
  store/useAppStore.ts         # state global (Zustand)
  storage/                     # AsyncStorage (data lokal) dan SecureStore (token)
  lib/                         # api.ts (klien API + refresh token), geo, time, validation
  constants/                   # config.ts (radius, interval), map.ts (tile OSM), theme.ts
  types/                       # content.ts, ⚙️ database.types.ts
  data/                        # ⚙️ pois.json, trails.json, area.geojson, taste-pairings.json
assets/
  content/                     # ⚙️ foto dan audio tenant hasil ekspor
  audio-cues/, fonts/, icons/, images/
```

File bertanda ⚙️ dihasilkan oleh skrip di `backend/` (`npm run export`, `npm run gen:types`).
Jangan diedit manual.

### Requirement → folder fitur

| ID  | Fitur                        | `src/features/`                 |
|-----|------------------------------|---------------------------------|
| F01 | Lokasi pengguna              | `location/`                     |
| F02 | Geofence dan notifikasi      | `geofence/`, `notifications/`   |
| F03 | Detail tenant dan audio      | `poi/`, `audio/`                |
| F04 | Mode Jalan (audio otomatis)  | `audio/`, `notifications/`      |
| F05 | Pencarian, filter, saran     | `search/`                       |
| F06 | Navigasi                     | `navigation/`                   |
| F07 | Rekomendasi                  | `recommendation/`               |
| F08 | Trail planner                | `trail/`                        |
| F09 | Privasi lokasi dan izin      | `onboarding/`, `settings/`      |
| F10 | Paspor Kuliner               | `passport/`, `visits/`          |

Akun (login, register, sesi) ada di `auth/`.

## Layanan eksternal

| Layanan                     | Dipakai untuk                         | Catatan                                   |
|-----------------------------|---------------------------------------|-------------------------------------------|
| Backend Mangan Yuk          | akun, ulasan, paspor                  | tidak pernah menerima koordinat pengguna (F09) |
| OSRM (FOSSGIS, profil jalan kaki) | rute jalan kaki                 | koordinat hanya dikirim saat layar navigasi aktif |
| Tile OpenStreetMap          | peta dasar                            | atribusi (`MapAttribution`) wajib tampil  |

## Konvensi

- Import dari `src/` memakai alias `@/`, contoh `import { haversineM } from '@/lib/geo'`.
- Screen di `app/` dibuat tipis; logika diletakkan di `src/features/<fitur>/`.
- Test diletakkan di `__tests__/` di dalam folder fitur. Test per requirement PRD ada di `../unit-test/`.
- Angka yang bisa diatur (radius geofence, interval lokasi, cooldown) ada di `src/constants/config.ts`.
- Token login disimpan di SecureStore, bukan AsyncStorage.
- File `.geojson` dapat di-import langsung (diatur di `metro.config.js`).
