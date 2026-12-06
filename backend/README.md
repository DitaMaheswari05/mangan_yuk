# Backend — Mangan Yuk 🗄️

Folder ini berisi dua bagian:

1. **API Express 5 + Prisma** (`src/`): akun, ulasan, dan Paspor Kuliner. Di produksi berjalan
   di Railway dan terhubung ke database Supabase hosted.
2. **Proyek Supabase** (`supabase/`, `scripts/`): skema database (migration), seed, storage, dan
   skrip ekspor konten ke `frontend/`. Supabase adalah sumber kebenaran konten tenant.

## Menjalankan API

```bash
npm install
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
npx prisma generate
npm run dev                   # http://localhost:3000/v1, auto-reload
```

### Environment

| Variabel                    | Isi                                                                       |
|-----------------------------|---------------------------------------------------------------------------|
| `DATABASE_URL`              | koneksi Postgres untuk query. Supabase hosted: pooler mode transaction (port 6543, `?pgbouncer=true&connection_limit=1`) |
| `DIRECT_URL`                | koneksi untuk migration/introspeksi. Supabase hosted: pooler mode session (port 5432) |
| `SUPABASE_URL`              | URL proyek Supabase                                                       |
| `SUPABASE_SERVICE_ROLE_KEY` | secret key untuk skrip ekspor dan upload foto ulasan. Kosong = upload foto membalas `503 STORAGE_UNAVAILABLE` |
| `JWT_SECRET`                | wajib, minimal 32 karakter. Server tidak mau start tanpa ini              |
| `PORT`                      | default `3000`. Di Railway/Render diisi otomatis                          |
| `TRUST_PROXY`               | jumlah proxy di depan server (`1` di Railway/Render) supaya rate limit memakai IP asli |
| `RESET_LINK_BASE`           | awalan link reset kata sandi, default `manganyuk://reset`                 |
| `NODE_ENV`                  | `production` di server: log error dan email tidak mencetak detail sensitif |

Buat `JWT_SECRET` dengan:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Jangan pernah commit `.env` dan jangan taruh `SUPABASE_SERVICE_ROLE_KEY` di frontend.

### Endpoint

Semua di bawah `/v1`. 🔒 = butuh header `Authorization: Bearer <accessToken>`.
Spesifikasi lengkap: [docs/api/openapi.yaml](../docs/api/openapi.yaml).

| Method | Path                            | Fungsi                                   |
|--------|---------------------------------|------------------------------------------|
| POST   | `/auth/register`                | daftar akun baru                         |
| POST   | `/auth/login`                   | masuk, mengembalikan access + refresh token |
| POST   | `/auth/refresh`                 | tukar refresh token dengan token baru    |
| POST   | `/auth/logout` 🔒               | cabut refresh token                      |
| GET / PATCH / DELETE | `/auth/me` 🔒     | lihat, ubah, hapus akun                  |
| GET / PUT | `/auth/me/preferences` 🔒    | preferensi rasa, jenis makanan, halal    |
| POST   | `/auth/password/forgot`         | minta link reset kata sandi              |
| POST   | `/auth/password/reset`          | atur kata sandi baru dengan token reset  |
| GET    | `/reviews`                      | daftar ulasan publik                     |
| GET    | `/reviews/me` 🔒                | ulasan milik pengguna                    |
| POST   | `/reviews` 🔒                   | buat ulasan                              |
| POST   | `/reviews/photos` 🔒            | upload foto ulasan ke bucket `review-photos` |
| GET    | `/reviews/:reviewId`            | detail ulasan                            |
| PATCH / DELETE | `/reviews/:reviewId` 🔒 | ubah atau hapus ulasan sendiri           |
| GET    | `/pois/ratings`                 | rating rata-rata semua tenant            |
| GET    | `/pois/:poiId/reviews`          | ulasan satu tenant                       |
| POST   | `/pois/:poiId/reviews` 🔒       | buat ulasan untuk tenant                 |
| GET    | `/passport` 🔒                  | ringkasan Paspor Kuliner                 |
| POST   | `/passport/stamps` 🔒           | tambah stempel                           |
| GET    | `/passport/reviews` 🔒          | ulasan di paspor pengguna                |

`GET /health` (tanpa `/v1`) membalas status server.

Keamanan yang sudah diterapkan: password di-hash dengan bcrypt, access token JWT berumur 15 menit
dan refresh token 30 hari (dirotasi saat dipakai), rate limit untuk login/daftar/reset, `helmet`,
dan batas ukuran body. API tidak pernah menerima koordinat pengguna (PRD F09).

### Struktur

```
src/
  server.ts          # entry point: config, Prisma, service, listen
  app.ts             # Express app: middleware, router /v1, error handler
  config.ts          # baca dan validasi environment
  errors.ts          # ApiError dan kode error standar
  mailer.ts          # pengirim email reset (sementara ke console)
  auth/              # routes, service, token, rate limit, validasi, store (Prisma + memori untuk test)
  reviews/           # ulasan, rating, paspor, upload foto
  __tests__/         # Vitest + supertest
prisma/schema.prisma # cermin skema database untuk Prisma Client
```

## Deploy

**Railway** (dipakai tim): Root Directory `/backend`, config file `/backend/railway.json`
(build `npx prisma generate`, start `npm start`, restart otomatis saat crash). Isi variabel di tab
Variables seperti tabel di atas, lalu buat domain lewat Settings → Networking → Generate Domain.

**Render** (alternatif gratis, server tidur setelah 15 menit idle): pakai Blueprint
[render.yaml](../render.yaml) di root repo.

`tsx` dan `prisma` sengaja berada di `dependencies` (bukan `devDependencies`) supaya server tetap
bisa build dan start di host yang tidak memasang devDependencies saat `NODE_ENV=production`.

## Script

| Script                    | Fungsi                                                          |
|---------------------------|-----------------------------------------------------------------|
| `npm run dev`             | API dengan auto-reload (`tsx watch`)                            |
| `npm start`               | API tanpa auto-reload (dipakai di server)                       |
| `npm test`                | Vitest                                                          |
| `npm run typecheck`       | `tsc`                                                           |
| `npm run prisma:generate` | generate Prisma Client                                          |
| `npm run prisma:validate` | validasi `schema.prisma`                                        |
| `npm run prisma:studio`   | GUI untuk melihat isi database                                  |
| `npm run db:start`        | Supabase lokal (API :54321, DB :54322, Studio :54323), butuh Docker |
| `npm run db:stop`         | hentikan Supabase lokal                                         |
| `npm run db:reset`        | hapus DB lokal, terapkan ulang semua migration + `seed.sql`     |
| `npm run db:new <nama>`   | buat file migration baru di `supabase/migrations/`              |
| `npm run gen:types`       | generate `frontend/src/types/database.types.ts` (jalankan dari Git Bash di Windows) |
| `npm run export`          | ekspor POI, trail, foto, dan audio ke `frontend/`               |
| `npm run gen:audio`       | buat audio narasi TTS dari transkrip                            |
| `npm run upload:audio`    | unggah audio narasi ke Supabase Storage                         |

## Database

### Mengubah skema

1. `npm run db:new tambah_kolom_x`
2. Tulis SQL di file migration yang baru dibuat.
3. `npm run db:reset` untuk menguji dari nol di Supabase lokal.
4. Sesuaikan `prisma/schema.prisma`, lalu `npm run prisma:validate`.
5. `npm run gen:types && npm run export`, lalu commit perubahan di `backend/` **dan** `frontend/`.

Jangan mengedit migration yang sudah di-merge ke `main`; buat migration baru. Prisma hanya dipakai
sebagai client. Perubahan skema tetap lewat migration Supabase.

### Tabel

| Tabel                   | Isi                                                          |
|-------------------------|--------------------------------------------------------------|
| `areas`                 | kawasan Sudirman Street Food: titik pusat, radius entry/exit |
| `pois`                  | 31 tenant: kategori, rasa, halal, koordinat, radius trigger, cerita, audio |
| `poi_photos`            | foto tenant (food / tenant / ambience)                       |
| `menu_items`            | menu, harga, rasa, jenis hidangan, deskripsi                 |
| `opening_hours`         | jam buka per hari                                            |
| `peak_hours`            | jam ramai hasil observasi (F07)                              |
| `taste_pairings`        | aturan pasangan rasa untuk rekomendasi (F07)                 |
| `trails`, `trail_pois`  | trail tematik dan urutan tenant di dalamnya                  |
| `users`                 | akun: email dan hash kata sandi                              |
| `refresh_tokens`        | refresh token aktif (rotasi dan pencabutan)                  |
| `password_reset_tokens` | token reset kata sandi                                       |
| `profiles`              | nama tampilan dan preferensi, 1:1 dengan `users`             |
| `passport_stamps`       | stempel per pengguna per tenant (tanpa koordinat, F09)       |
| `reviews`, `review_menu_items` | ulasan pengguna dan menu yang diulas                  |

Tabel konten bisa dibaca publik (RLS `select using (true)`), dan penulisannya hanya lewat service
role atau Studio. Data pengguna (`users`, `profiles`, `passport_stamps`, `reviews`) hanya diakses
lewat API, yang memeriksa kepemilikan di setiap request. Membuat ulasan otomatis menambah stempel
paspor lewat trigger database.

### Storage

Bucket `poi-photos`, `poi-audio`, dan `review-photos`. Detailnya di
[supabase/storage/README.md](supabase/storage/README.md).
