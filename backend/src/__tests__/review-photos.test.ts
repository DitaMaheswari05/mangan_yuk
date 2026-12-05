// Upload foto ulasan (REV-10): POST /v1/reviews/photos lalu pakai photoPath di POST /v1/reviews.

import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { AuthService } from '../auth/service';
import { MemoryAuthStore } from '../auth/store.memory';
import { loadConfig } from '../config';
import {
  DEFAULT_SEED_POIS,
  DEFAULT_SEED_TRAILS,
  MAX_REVIEW_PHOTO_BYTES,
  MemoryPhotoStorage,
  MemoryReviewStore,
  ReviewService,
  sniffImageType,
} from '../reviews';

const config = loadConfig({ JWT_SECRET: 'x'.repeat(32), BCRYPT_COST: '4' });

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const WEBP = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1');

let photos: MemoryPhotoStorage;
let api: ReturnType<typeof request>;

beforeEach(() => {
  photos = new MemoryPhotoStorage();
  const auth = new AuthService({
    store: new MemoryAuthStore(),
    mailer: { sendPasswordReset: async () => {} },
    config,
  });
  const reviews = new ReviewService({
    store: new MemoryReviewStore({ pois: DEFAULT_SEED_POIS, trails: DEFAULT_SEED_TRAILS }),
    photos,
  });
  api = request(createApp({ auth, reviews }));
});

async function login(email = 'dita@example.com') {
  const res = await api
    .post('/v1/auth/register')
    .send({ email, password: 'Rahasia123', displayName: 'Dita', deviceLabel: 'Pixel 7' })
    .expect(201);
  return { token: res.body.tokens.accessToken as string, userId: res.body.user.id as string };
}

const upload = (token: string, body: Buffer, type = 'image/jpeg') =>
  api.post('/v1/reviews/photos').set('Authorization', `Bearer ${token}`).set('Content-Type', type).send(body);

describe('sniffImageType', () => {
  it('mengenali JPEG, PNG, WebP dari magic bytes', () => {
    expect(sniffImageType(JPEG)).toBe('image/jpeg');
    expect(sniffImageType(PNG)).toBe('image/png');
    expect(sniffImageType(WEBP)).toBe('image/webp');
    expect(sniffImageType(Buffer.from('<svg></svg>'))).toBeNull();
    expect(sniffImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe('REV-10 POST /v1/reviews/photos', () => {
  it('201: menyimpan foto di folder milik user dan mengembalikan path + URL publik', async () => {
    const { token, userId } = await login();
    const res = await upload(token, JPEG).expect(201);

    expect(res.body.photoPath).toMatch(new RegExp(`^${userId}/[0-9a-f-]{36}\\.jpg$`));
    expect(res.body.photoUrl).toBe(`http://storage.test/review-photos/${res.body.photoPath}`);
    expect(photos.objects.get(res.body.photoPath)?.contentType).toBe('image/jpeg');
  });

  it('memakai tipe hasil deteksi isi file, bukan Content-Type klien', async () => {
    const { token } = await login();
    const res = await upload(token, PNG, 'image/jpeg').expect(201);
    expect(res.body.photoPath).toMatch(/\.png$/);
  });

  it('401 tanpa token', async () => {
    await api.post('/v1/reviews/photos').set('Content-Type', 'image/jpeg').send(JPEG).expect(401);
    expect(photos.objects.size).toBe(0);
  });

  it('400 bila isi bukan gambar yang didukung', async () => {
    const { token } = await login();
    const res = await upload(token, Buffer.from('<svg onload=alert(1)>'), 'image/png').expect(400);
    expect(res.body.error.details).toEqual([{ field: 'photo', rule: 'imageType' }]);
  });

  it('400 bila Content-Type bukan gambar atau body kosong', async () => {
    const { token } = await login();
    await upload(token, JPEG, 'application/octet-stream').expect(400);
    await upload(token, Buffer.alloc(0)).expect(400);
  });

  it('413 bila melebihi batas ukuran', async () => {
    const { token } = await login();
    const big = Buffer.concat([JPEG, Buffer.alloc(MAX_REVIEW_PHOTO_BYTES)]);
    const res = await upload(token, big).expect(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('429 setelah 20 upload dalam satu jam', async () => {
    const { token } = await login();
    for (let i = 0; i < 20; i++) await upload(token, JPEG).expect(201);
    const res = await upload(token, JPEG).expect(429);
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('503 bila storage tidak dikonfigurasi', async () => {
    const auth = new AuthService({
      store: new MemoryAuthStore(),
      mailer: { sendPasswordReset: async () => {} },
      config,
    });
    api = request(createApp({ auth }));
    const { token } = await login();
    const res = await upload(token, JPEG).expect(503);
    expect(res.body.error.code).toBe('STORAGE_UNAVAILABLE');
  });
});

describe('Ulasan dengan foto hasil upload', () => {
  it('photoPath milik sendiri diterima dan photoUrl ikut di respons & daftar ulasan POI', async () => {
    const { token } = await login();
    const { photoPath, photoUrl } = (await upload(token, JPEG).expect(201)).body;

    const created = await api
      .post('/v1/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ poiId: 'P01', rating: 5, photoPath })
      .expect(201);
    expect(created.body.review).toMatchObject({ photoPath, photoUrl });

    const list = await api.get('/v1/pois/P01/reviews').expect(200);
    expect(list.body.reviews[0]).toMatchObject({ photoPath, photoUrl });
  });

  it('400 bila photoPath milik user lain (create & update)', async () => {
    const a = await login('a@example.com');
    const b = await login('b@example.com');
    const { photoPath } = (await upload(a.token, JPEG).expect(201)).body;

    const res = await api
      .post('/v1/reviews')
      .set('Authorization', `Bearer ${b.token}`)
      .send({ poiId: 'P01', rating: 4, photoPath })
      .expect(400);
    expect(res.body.error.details).toEqual([{ field: 'photoPath', rule: 'owner' }]);

    const own = await api
      .post('/v1/reviews')
      .set('Authorization', `Bearer ${b.token}`)
      .send({ poiId: 'P01', rating: 4 })
      .expect(201);
    await api
      .patch(`/v1/reviews/${own.body.review.id}`)
      .set('Authorization', `Bearer ${b.token}`)
      .send({ photoPath })
      .expect(400);
  });

  it('photoUrl null bila ulasan tanpa foto', async () => {
    const { token } = await login();
    const created = await api
      .post('/v1/reviews')
      .set('Authorization', `Bearer ${token}`)
      .send({ poiId: 'P01', rating: 3 })
      .expect(201);
    expect(created.body.review.photoUrl).toBeNull();
  });
});
