import request from 'supertest';
import jwt from 'jsonwebtoken';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { AuthService } from '../auth/service';
import { MemoryAuthStore } from '../auth/store.memory';
import { loadConfig } from '../config';
import type { Mailer } from '../mailer';
import { ReviewService } from '../reviews/service';
import { MemoryReviewStore } from '../reviews/store.memory';

const JWT_SECRET = 'soa-test-secret-key-min-32-chars!!';
const config = loadConfig({ JWT_SECRET, BCRYPT_COST: '4' });

let clock: Date;
let authStore: MemoryAuthStore;
let reviewStore: MemoryReviewStore;
let sentLinks: string[];
let api: ReturnType<typeof request>;

beforeEach(() => {
  clock = new Date('2026-12-08T00:00:00Z');
  authStore = new MemoryAuthStore();
  reviewStore = new MemoryReviewStore();
  sentLinks = [];
  const mailer: Mailer = { sendPasswordReset: async (_to, link) => void sentLinks.push(link) };
  const auth = new AuthService({ store: authStore, mailer, config, now: () => clock });
  const reviews = new ReviewService({ store: reviewStore, now: () => clock });
  api = request(createApp({ auth, reviews }));
});

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function registerUser(email: string, displayName: string, password = 'Password123') {
  const res = await api.post('/v1/auth/register').send({ email, password, displayName }).expect(201);
  return res.body as {
    user: { id: string; email: string; displayName: string };
    tokens: { accessToken: string; refreshToken: string };
  };
}

// ============================================================================
// TIER 1: SERVICE LEVEL TESTING (Functional, Security, Performance)
// ============================================================================
describe('SOA Tier 1: Service Level — Functional (Negative & Error Codes)', () => {
  it('mengembalikan 404 NOT_FOUND untuk endpoint tak dikenal', async () => {
    const res = await api.get('/v1/unknown-endpoint').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('mengembalikan 401 TOKEN_INVALID saat akses endpoint terproteksi tanpa Bearer token', async () => {
    await api.get('/v1/auth/me').expect(401);
    await api.get('/v1/passport').expect(401);
    await api.post('/v1/reviews').send({ poiId: 'P01', rating: 5 }).expect(401);
  });

  it('mengembalikan 400 VALIDATION_ERROR untuk rating di luar rentang 1..5 dan poiId tidak valid', async () => {
    const { tokens } = await registerUser('func@example.com', 'Func Tester');
    const res = await api
      .post('/v1/reviews')
      .set(bearer(tokens.accessToken))
      .send({ poiId: 'INVALID', rating: 6 })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([
        { field: 'poiId', rule: 'format' },
        { field: 'rating', rule: 'max' },
      ]),
    );
  });

  it('mengembalikan 413 PAYLOAD_TOO_LARGE saat body melebihi batas 16kb', async () => {
    const oversized = { email: 'a@b.com', password: 'Password123', displayName: 'x'.repeat(20_000) };
    const res = await api.post('/v1/auth/register').send(oversized).expect(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('SOA Tier 1: Service Level — Security (SQL Injection, XSS, CSRF, Encryption)', () => {
  const SQLI_PAYLOADS = [
    "' OR '1'='1",
    "admin'--",
    "'; DROP TABLE users;--",
    '1 UNION SELECT id, password_hash FROM users--',
    'P01; DELETE FROM reviews;--',
  ];

  it('menolak payload SQL injection pada email, poiId, reviewId, dan photoPath dengan 400 VALIDATION_ERROR', async () => {
    const { tokens } = await registerUser('sqli@example.com', 'SQLi Guard');

    for (const payload of SQLI_PAYLOADS) {
      await api
        .post('/v1/auth/login')
        .send({ email: payload, password: 'Password123' })
        .expect(400);

      await api
        .post('/v1/reviews')
        .set(bearer(tokens.accessToken))
        .send({ poiId: payload, rating: 5 })
        .expect(400);

      await api
        .patch(`/v1/reviews/${encodeURIComponent(payload)}`)
        .set(bearer(tokens.accessToken))
        .send({ rating: 4 })
        .expect(400);
    }

    // Path traversal / injeksi pada photoPath juga ditolak
    await api
      .post('/v1/reviews')
      .set(bearer(tokens.accessToken))
      .send({ poiId: 'P01', rating: 5, photoPath: '../../etc/passwd' })
      .expect(400);
  });

  it('memperlakukan payload SQL injection di password/reviewText sebagai string aman tanpa memengaruhi record lain', async () => {
    await registerUser('victim@example.com', 'Victim User');
    const { tokens } = await registerUser('attacker@example.com', 'Attacker User');

    // Login dengan password berisi payload SQLi harus gagal 401, bukan bypass auth
    await api
      .post('/v1/auth/login')
      .send({ email: 'victim@example.com', password: "' OR '1'='1" })
      .expect(401);

    // Review dengan teks berisi string SQL literal tidak merusak data atau membocorkan data lain
    const res = await api
      .post('/v1/reviews')
      .set(bearer(tokens.accessToken))
      .send({ poiId: 'P01', rating: 4, reviewText: "Enak'; DROP TABLE reviews;--" })
      .expect(201);
    expect(res.body.review.reviewText).toBe("Enak'; DROP TABLE reviews;--");

    // Pastikan user victim tetap utuh dan tidak bisa diakses oleh attacker
    const meRes = await api.get('/v1/auth/me').set(bearer(tokens.accessToken)).expect(200);
    expect(meRes.body.email).toBe('attacker@example.com');
  });

  it('menolak payload XSS pada displayName, deviceLabel, dan reviewText', async () => {
    const XSS_PAYLOADS = [
      '<script>alert(1)</script>',
      '<img src=x onerror=alert(1)>',
      '<svg onload=alert(1)>',
    ];

    for (const xss of XSS_PAYLOADS) {
      await api
        .post('/v1/auth/register')
        .send({ email: 'xss@example.com', password: 'Password123', displayName: xss })
        .expect(400);

      await api
        .post('/v1/auth/register')
        .send({ email: 'xss2@example.com', password: 'Password123', displayName: 'Valid', deviceLabel: xss })
        .expect(400);
    }

    const { tokens } = await registerUser('xss-review@example.com', 'Valid User');
    for (const xss of [...XSS_PAYLOADS, 'javascript:alert(1)', 'klik <a onclick=alert(1)>sini</a>']) {
      await api
        .post('/v1/reviews')
        .set(bearer(tokens.accessToken))
        .send({ poiId: 'P01', rating: 5, reviewText: xss })
        .expect(400);
    }

    // Teks biasa dengan simbol '<3' tetap diperbolehkan (tidak false-positive)
    const ok = await api
      .post('/v1/reviews')
      .set(bearer(tokens.accessToken))
      .send({ poiId: 'P01', rating: 5, reviewText: 'Pisang gorengnya mantap <3' })
      .expect(201);
    expect(ok.body.review.reviewText).toBe('Pisang gorengnya mantap <3');
  });

  it('menerapkan proteksi CSRF/CORS dan header keamanan Helmet', async () => {
    const res = await api.get('/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');

    // Origin yang diizinkan menerima header CORS
    const allowed = await api
      .get('/health')
      .set('Origin', 'http://localhost:8081')
      .expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:8081');

    // Origin asing ditolak oleh kebijakan CORS (mitigasi CSRF lintas-origin)
    await api
      .post('/v1/auth/login')
      .set('Origin', 'https://evil.attacker.example')
      .send({ email: 'a@b.com', password: 'Password123' })
      .expect(400);
  });

  it('mengenkripsi password dengan bcrypt, menolak JWT alg:none/tampered, dan tidak pernah membocorkan passwordHash', async () => {
    const reg = await api
      .post('/v1/auth/register')
      .send({ email: 'crypto@example.com', password: 'Password123', displayName: 'Crypto' })
      .expect(201);

    expect(reg.body.user).not.toHaveProperty('passwordHash');
    expect(reg.body.user).not.toHaveProperty('password');

    const stored = await authStore.findUserByEmail('crypto@example.com');
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(stored?.passwordHash).not.toContain('Password123');

    // JWT dengan secret salah ditolak
    const forged = jwt.sign({ sub: reg.body.user.id, sid: 'fake' }, 'wrong-secret-key-at-least-32-chars');
    await api.get('/v1/auth/me').set(bearer(forged)).expect(401);

    // JWT unsigned (alg: none) ditolak
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: reg.body.user.id })).toString('base64url');
    await api.get('/v1/auth/me').set(bearer(`${header}.${payload}.`)).expect(401);
  });
});

describe('SOA Tier 1: Service Level — Performance (Beban Puncak & Waktu Respons)', () => {
  it('menangani 50 request paralel /health dan 30 pembacaan ulasan di bawah batas waktu', async () => {
    const t0 = performance.now();
    const healthResults = await Promise.all(Array.from({ length: 50 }, () => api.get('/health')));
    const healthDurationMs = performance.now() - t0;

    expect(healthResults.every((r) => r.status === 200)).toBe(true);
    expect(healthDurationMs).toBeLessThan(2000);

    const t1 = performance.now();
    const reviewReads = await Promise.all(Array.from({ length: 30 }, () => api.get('/v1/pois/P01/reviews')));
    const reviewDurationMs = performance.now() - t1;

    expect(reviewReads.every((r) => r.status === 200)).toBe(true);
    expect(reviewDurationMs).toBeLessThan(2000);
  });
});

// ============================================================================
// TIER 2: PROCESS TESTING (Integrasi Proses Bisnis dengan Simulator Data)
// ============================================================================
describe('SOA Tier 2: Process Testing — Siklus Penuh Akun, Preferensi, Ulasan & Paspor', () => {
  it('mensimulasikan perjalanan bisnis lengkap pengguna hingga penghapusan akun (cascade)', async () => {
    // 1. Register & update preferensi
    const { tokens } = await registerUser('journey@example.com', 'Explorer');
    await api
      .put('/v1/auth/me/preferences')
      .set(bearer(tokens.accessToken))
      .send({ tasteTags: ['manis', 'gurih'], foodTypes: ['jajanan'], halalOnly: true })
      .expect(200);

    // 2. Simulasi kunjungan & pemberian ulasan di 2 POI
    const rev1 = await api
      .post('/v1/reviews')
      .set(bearer(tokens.accessToken))
      .send({ poiId: 'P01', rating: 5, reviewText: 'Pisang kipas enak', menuItemIds: ['P01-M01'] })
      .expect(201);
    expect(rev1.body.isNewStamp).toBe(true);

    await api
      .post('/v1/reviews')
      .set(bearer(tokens.accessToken))
      .send({ poiId: 'P04', rating: 4, reviewText: 'Bebeknya mantap', menuItemIds: ['P04-M01'] })
      .expect(201);

    // 3. Verifikasi progres Paspor Kuliner
    const passport = await api.get('/v1/passport').set(bearer(tokens.accessToken)).expect(200);
    expect(Object.keys(passport.body.stamps)).toHaveLength(2);

    // 4. Refresh token rotation
    const refreshed = await api
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(200);
    const newTokens = refreshed.body.tokens;

    // 5. Hapus akun -> sesi & kredensial langsung tidak berlaku (401)
    await api
      .delete('/v1/auth/me')
      .set(bearer(newTokens.accessToken))
      .send({ password: 'Password123' })
      .expect(204);

    await api.get('/v1/auth/me').set(bearer(newTokens.accessToken)).expect(401);
    await api
      .post('/v1/auth/login')
      .send({ email: 'journey@example.com', password: 'Password123' })
      .expect(401);
  });
});

// ============================================================================
// TIER 3: END-TO-END FLOW VALIDATION
// ============================================================================
describe('SOA Tier 3: End-to-End — Multi-User Review Aggregation & Ownership Isolation', () => {
  it('menghitung rata-rata rating lintas pengguna, mencegah edit oleh user lain (403), dan memperbarui agregat saat dihapus', async () => {
    const userA = await registerUser('usera@example.com', 'User A');
    const userB = await registerUser('userb@example.com', 'User B');

    const rA = await api
      .post('/v1/reviews')
      .set(bearer(userA.tokens.accessToken))
      .send({ poiId: 'P01', rating: 5, reviewText: 'Sempurna' })
      .expect(201);

    await api
      .post('/v1/reviews')
      .set(bearer(userB.tokens.accessToken))
      .send({ poiId: 'P01', rating: 3, reviewText: 'Cukup' })
      .expect(201);

    const summary1 = await api.get('/v1/pois/P01/reviews').expect(200);
    expect(summary1.body.stats.totalReviews).toBe(2);
    expect(summary1.body.stats.averageRating).toBe(4);

    // User B tidak boleh mengubah atau menghapus ulasan User A
    await api
      .patch(`/v1/reviews/${rA.body.review.id}`)
      .set(bearer(userB.tokens.accessToken))
      .send({ rating: 1 })
      .expect(403);

    await api
      .delete(`/v1/reviews/${rA.body.review.id}`)
      .set(bearer(userB.tokens.accessToken))
      .expect(403);

    // User A menghapus ulasannya -> rata-rata kembali ke 3
    await api
      .delete(`/v1/reviews/${rA.body.review.id}`)
      .set(bearer(userA.tokens.accessToken))
      .expect(204);

    const summary2 = await api.get('/v1/pois/P01/reviews').expect(200);
    expect(summary2.body.stats.totalReviews).toBe(1);
    expect(summary2.body.stats.averageRating).toBe(3);
  });
});

// ============================================================================
// TIER 4: REGRESSION TESTING
// ============================================================================
describe('SOA Tier 4: Regression — Token Reuse, Duplicate Stamp, & Input Boundary', () => {
  it('mendeteksi refresh token reuse dan mencabut seluruh family sesi', async () => {
    const { tokens } = await registerUser('reuse@example.com', 'Reuse Check');
    const rotated = await api
      .post('/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(200);

    // Pakai ulang refresh token lama -> 401 dan family dicabut
    await api.post('/v1/auth/refresh').send({ refreshToken: tokens.refreshToken }).expect(401);
    await api.get('/v1/auth/me').set(bearer(rotated.body.tokens.accessToken)).expect(401);
  });

  it('tidak menggandakan stempel saat ulasan kedua dibuat untuk POI yang sama', async () => {
    const { tokens } = await registerUser('stamp@example.com', 'Stamp Check');
    const first = await api
      .post('/v1/reviews')
      .set(bearer(tokens.accessToken))
      .send({ poiId: 'P01', rating: 5 })
      .expect(201);
    expect(first.body.isNewStamp).toBe(true);

    const second = await api
      .post('/v1/reviews')
      .set(bearer(tokens.accessToken))
      .send({ poiId: 'P01', rating: 4 })
      .expect(201);
    expect(second.body.isNewStamp).toBe(false);

    const passport = await api.get('/v1/passport').set(bearer(tokens.accessToken)).expect(200);
    expect(Object.keys(passport.body.stamps)).toHaveLength(1);
  });
});
