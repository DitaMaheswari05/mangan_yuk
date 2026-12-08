# Mangan Yuk

Tugas Besar II4011 Transformasi Digital: aplikasi mobile pemandu wisata kuliner berbasis lokasi
untuk kawasan **Sudirman Street Food**, Bandung. Pengguna menjelajah 31 tenant lewat peta,
mendengar cerita kuliner tiap tenant, merencanakan rute jajan, dan mengumpulkan stempel di
Paspor Kuliner.

## Kelompok 6

| No. | Nama                        | NIM      | Peran                                        |
|-----|-----------------------------|----------|----------------------------------------------|
| 1   | Raka Adhitya Nugraha        | 18223013 | Project Manager & Scrum Master               |
| 2   | Dita Maheswari              | 13523125 | Back End, DB, Geofence & Location Tracking   |
| 3   | Theresia Ivana M. S         | 18223126 | Back End, DB & Logic Engine                  |
| 4   | Samantha Laqueenna Ginting  | 13523138 | Front End & UI Implementation                |
| 5   | Anggita Najmi Layali        | 18223122 | UI/UX Designer & Multimodal Content          |

## Unduh Aplikasi (Android APK)

Unduh berkas instalasi rilis final (**`ManganYuk-v1.0-release.apk`**) melalui tautan atau pindai QR Code berikut:

- **Tautan Google Drive:** [Download ManganYuk-v1.0-release.apk](https://drive.google.com/file/d/1jrh3M7Ezj6Q8SSVtnMJ_eN-I3b04qBBh/view?usp=sharing)

<img src="docs/laporan-final/images/qr-apk.png" alt="QR Code Unduh APK Mangan Yuk" width="180" />

## Fitur utama

- **Explore**: peta OpenStreetMap (MapLibre) dengan batas kawasan dan marker tenant. Search bar
  menampilkan saran tenant dan menu saat mengetik, tanpa pindah halaman.
- **Mode Jelajah**: geofence mendeteksi tenant terdekat, mengirim notifikasi, dan memutar narasi
  audio otomatis saat Mode Jalan aktif. Pelacakan tetap jalan di background.
- **Detail tenant**: tiga foto, narasi audio dan transkrip, status jam buka ala Google Maps
  (ketuk untuk jadwal seminggu), menu dan harga, serta ulasan pengunjung.
- **Pencarian & filter**: toleran salah ketik (Fuse.js), filter harga, rasa, jenis makanan,
  dan buka sekarang, terhubung dengan preferensi pengguna.
- **Navigasi**: rute jalan kaki dan kompas menuju tenant.
- **Rekomendasi**: saran tenant berikutnya berdasarkan pasangan rasa dan jam ramai.
- **Trail planner**: susun rute beberapa tenant dan atur ulang urutannya dengan drag.
- **Paspor Kuliner**: stempel per tenant yang dikunjungi, ulasan dengan foto, dan rating.
- **Akun & pengaturan**: daftar, masuk, reset kata sandi, hapus akun, preferensi rasa/halal,
  serta toggle notifikasi, lokasi, dan Mode Jalan.

Konten tenant (data, foto, audio) dibundel di dalam aplikasi sehingga tetap bisa dipakai offline.
Koneksi internet hanya dibutuhkan untuk akun, ulasan, dan sinkronisasi paspor.

## Arsitektur

```
                     ┌──────────────────────────────┐
  frontend/ (Expo) ──┤ konten POI: dibundel (offline)│
         │           └──────────────────────────────┘
         │ HTTPS  EXPO_PUBLIC_API_URL
         ▼
  backend/ (Express API, Railway) ──Prisma──▶ Supabase Postgres (hosted)
                                                     ▲
  content/ ──unggah──▶ Supabase ──npm run export──▶ frontend/src/data + assets
```

| Folder       | Isi                                                                         |
|--------------|-----------------------------------------------------------------------------|
| `frontend/`  | Aplikasi mobile: Expo SDK 58, React Native, TypeScript, expo-router, Zustand |
| `backend/`   | API Express 5 + Prisma (auth, ulasan, paspor) dan proyek Supabase (migration, seed, skrip ekspor) |
| `content/`   | Bahan mentah: foto, audio, transkrip tenant                                 |
| `unit-test/` | Suite unit test per kebutuhan PRD (F01–F10)                                 |
| `docs/`      | PRD, desain, spesifikasi API (OpenAPI), pengujian, keamanan, laporan final  |
| `.github/`   | CI: lint, typecheck, dan test frontend; lint migration backend              |

### API backend

Semua endpoint ada di bawah `/v1`. Spesifikasi lengkap ada di [docs/api/openapi.yaml](docs/api/openapi.yaml).

| Prefix         | Fungsi                                                                  |
|----------------|-------------------------------------------------------------------------|
| `/v1/auth`     | register, login, refresh, logout, profil (`/me`), preferensi, reset kata sandi |
| `/v1/reviews`  | ulasan milik pengguna: buat, ubah, hapus                                |
| `/v1/pois`     | ulasan publik per tenant dan rating                                     |
| `/v1/passport` | stempel dan ulasan Paspor Kuliner                                       |
| `/health`      | cek server hidup                                                        |

## Prasyarat

| Tool                              | Versi   | Dipakai untuk                                  |
|-----------------------------------|---------|------------------------------------------------|
| Node.js                           | 20 LTS  | frontend dan backend                           |
| Git                               | terbaru |                                                |
| Android Studio / perangkat Android | —      | development build (lokasi background)          |
| Docker Desktop                    | terbaru | opsional, hanya untuk Supabase lokal           |

## Menjalankan aplikasi

### 1. Clone

```bash
git clone https://github.com/DitaMaheswari05/mangan_yuk.git
cd mangan_yuk
```

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

Isi `frontend/.env`:

| Variabel                    | Isi                                                                     |
|-----------------------------|-------------------------------------------------------------------------|
| `EXPO_PUBLIC_API_URL`       | URL backend **lengkap dengan `https://` dan `/v1`**, misalnya URL Railway tim |
| `EXPO_PUBLIC_MOCK_LOCATION` | `1` = posisi palsu di Sudirman Street Food (hanya mode development)     |

Lalu jalankan:

```bash
npx expo start -c           # -c wajib setiap kali .env berubah
npx expo run:android        # development build; fitur lokasi background tidak jalan di Expo Go
```

### 3. Backend (opsional, untuk mengembangkan API)

Backend produksi sudah berjalan di Railway, jadi langkah ini hanya perlu kalau mengubah kode API.

```bash
cd backend
npm install
cp .env.example .env
npx prisma generate
npm run dev                 # http://localhost:3000/v1
```

Isi `backend/.env` dengan `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, dan `JWT_SECRET` (minimal 32 karakter). Jangan pernah commit file ini.

Untuk mencoba API lokal dari HP fisik, isi `EXPO_PUBLIC_API_URL` dengan IP laptop di Wi-Fi yang sama
(contoh `http://192.168.0.10:3000/v1`), bukan `localhost`.

Konten dan skema database dikelola lewat Supabase. Langkahnya (migration, `npm run gen:types`,
`npm run export`) ada di [backend/README.md](backend/README.md).

### 4. Pengujian

```bash
# Frontend: ESLint, TypeScript, Jest (src/**/__tests__ dan unit-test/)
cd frontend
npm run lint
npm run typecheck
npm test

# Backend: TypeScript, validasi Prisma, Vitest
cd ../backend
npm run typecheck
npx prisma validate
npm test
```

Laporan hasil pengujian ada di [docs/testing/](docs/testing/). Pengujian otomatis mencakup pendekatan berlapis **SOA Testing (Tier 1–4)**: uji fungsional & skenario negatif, keamanan (*SQL injection*, *XSS*, *CSRF/CORS*, header *Helmet*, enkripsi `bcryptjs`/JWT), performa beban puncak, *process testing* (simulator GPS & siklus akun), integrasi *end-to-end*, serta regresi (**338 test Jest** di frontend dan **69 test Vitest** di backend).

## Deploy

**Backend → Railway.** Service memakai Root Directory `/backend` dan file konfigurasi
[backend/railway.json](backend/railway.json) (build `prisma generate`, start `npm start`).
Variabel yang perlu diisi di Railway:

```
NODE_ENV=production
TRUST_PROXY=1
RESET_LINK_BASE=manganyuk://reset
JWT_SECRET=...
DATABASE_URL=...
DIRECT_URL=...
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
```

`PORT` diisi otomatis oleh Railway. Alternatif gratis lewat Render tersedia di
[render.yaml](render.yaml) (New → Blueprint).

**Aplikasi → EAS Build.** `.env` tidak ikut ke server build, jadi daftarkan URL API di EAS:

```bash
cd frontend
eas env:create --name EXPO_PUBLIC_API_URL --value https://<domain-backend>/v1 \
  --environment production --visibility plaintext
eas build --profile production-apk --platform android
```

## Peta folder frontend

| Path                               | Keterangan                                                   |
|------------------------------------|--------------------------------------------------------------|
| `app/(tabs)/`                      | Tab utama: Explore, Cari, Trail, Profil                      |
| `app/poi/[id].tsx`                 | Detail tenant                                                |
| `app/navigate/[poiId].tsx`         | Navigasi dan kompas                                          |
| `app/trail/`                       | Planner, itinerary, ringkasan trail                          |
| `app/onboarding/`, `app/auth/`     | Onboarding izin dan preferensi, login dan daftar             |
| `app/passport.tsx`                 | Paspor Kuliner                                               |
| `src/features/<fitur>/`            | Logika per requirement (tabel di bawah)                      |
| `src/components/`                  | Komponen peta, POI, paspor, rekomendasi, UI umum             |
| `src/tasks/`                       | Background task lokasi dan aksi notifikasi                   |
| `src/store/`                       | State global (Zustand)                                       |
| `src/storage/`                     | AsyncStorage dan SecureStore (token)                         |
| `src/lib/`                         | Klien API, geo (haversine), waktu, validasi                  |
| `src/data/`                        | ⚙️ `pois.json`, `trails.json`, `area.geojson` (hasil ekspor) |

File bertanda ⚙️ adalah hasil generate. Jangan diedit manual, jalankan ulang skripnya.

### Requirement → folder fitur

| ID  | Fitur                        | `frontend/src/features/`        |
|-----|------------------------------|---------------------------------|
| F01 | Lokasi pengguna              | `location/`                     |
| F02 | Geofence dan notifikasi      | `geofence/`, `notifications/`   |
| F03 | Detail tenant dan audio      | `poi/`, `audio/`                |
| F04 | Mode Jalan (audio otomatis)  | `audio/`, `notifications/`      |
| F05 | Pencarian dan filter         | `search/`                       |
| F06 | Navigasi                     | `navigation/`                   |
| F07 | Rekomendasi                  | `recommendation/`               |
| F08 | Trail planner                | `trail/`                        |
| F09 | Privasi lokasi dan izin      | `onboarding/`, `settings/`      |
| F10 | Paspor Kuliner               | `passport/`, `visits/`          |

## Alur kerja tim

- Buat branch dari `main`: `fe/<fitur>`, `be/<fitur>`, `fix/<topik>`, `docs/<topik>`.
- Perubahan skema database selalu lewat migration baru (`cd backend && npm run db:new <nama>`).
  Jangan mengedit migration yang sudah di-merge.
- CI hanya berjalan untuk folder yang berubah (`frontend/**` atau `backend/**`).
- Catat penggunaan AI di [docs/ai-development-log.md](docs/ai-development-log.md).
- Kebijakan keamanan (OWASP Mobile Top 10, MASVS) ada di [docs/SECURITY.md](docs/SECURITY.md).

Dokumentasi lain: [frontend/README.md](frontend/README.md) · [backend/README.md](backend/README.md) ·
[content/README.md](content/README.md) · [unit-test/README.md](unit-test/README.md)

## Terima kasih

Terima kasih kepada teman-teman yang sudah membantu beta testing Mangan Yuk:

1. Aulia
2. Sonya
3. Fina
