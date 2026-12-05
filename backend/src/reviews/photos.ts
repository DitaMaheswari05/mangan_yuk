// Penyimpanan foto ulasan di bucket Supabase Storage `review-photos`.
// Pengguna login memakai JWT backend sendiri (bukan Supabase Auth), jadi aplikasi tidak bisa
// mengunggah langsung ke Storage; backend yang mengunggah memakai service role key.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const REVIEW_PHOTO_BUCKET = 'review-photos';
export const MAX_REVIEW_PHOTO_BYTES = 5 * 1024 * 1024;

export type ReviewPhotoType = 'image/jpeg' | 'image/png' | 'image/webp';

export const REVIEW_PHOTO_EXT: Record<ReviewPhotoType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Tipe gambar dari magic bytes. Content-Type dari klien tidak dipercaya. */
export function sniffImageType(bytes: Uint8Array): ReviewPhotoType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (
    bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)
  ) {
    return 'image/png';
  }
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export interface PhotoStorage {
  put(path: string, bytes: Uint8Array, contentType: ReviewPhotoType): Promise<void>;
  publicUrl(path: string): string;
}

export class SupabasePhotoStorage implements PhotoStorage {
  private readonly client: SupabaseClient;

  constructor(
    private readonly supabaseUrl: string,
    serviceRoleKey: string,
  ) {
    this.client = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
  }

  async put(path: string, bytes: Uint8Array, contentType: ReviewPhotoType): Promise<void> {
    const { error } = await this.client.storage
      .from(REVIEW_PHOTO_BUCKET)
      .upload(path, bytes, { contentType, upsert: false, cacheControl: '31536000' });
    if (error) throw new Error(`Upload ${REVIEW_PHOTO_BUCKET}/${path} gagal: ${error.message}`);
  }

  publicUrl(path: string): string {
    const encoded = path.split('/').map(encodeURIComponent).join('/');
    return `${this.supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${REVIEW_PHOTO_BUCKET}/${encoded}`;
  }
}

/** Untuk test dan pengembangan tanpa Supabase. */
export class MemoryPhotoStorage implements PhotoStorage {
  readonly objects = new Map<string, { bytes: Uint8Array; contentType: ReviewPhotoType }>();

  constructor(private readonly baseUrl = 'http://storage.test/review-photos') {}

  async put(path: string, bytes: Uint8Array, contentType: ReviewPhotoType): Promise<void> {
    this.objects.set(path, { bytes, contentType });
  }

  publicUrl(path: string): string {
    return `${this.baseUrl}/${path}`;
  }
}
