// Aturan validasi field (kontrak 2.1). Pesan setiap issue = nama rule, jadi details bisa langsung
// dibentuk { field, rule } tanpa menerjemahkan pesan zod.
import { z } from 'zod';
import { ApiError } from '../errors';
import { FOOD_TYPES, TASTE_TAGS } from './store';

const str = () => z.string({ required_error: 'required', invalid_type_error: 'type' });

// RFC 5322 versi sederhana: satu @, tanpa spasi, domain punya titik.
const EMAIL_RE = /^[^\s@"(),:;<>[\\\]]+@[^\s@"(),:;<>[\\\]]+\.[^\s@"(),:;<>[\\\]]+$/;

export const email = str().trim().toLowerCase().max(254, 'maxLength').regex(EMAIL_RE, 'format');

export const newPassword = str()
  .min(8, 'minLength')
  .max(72, 'maxLength')
  .regex(/[A-Za-z]/, 'letter')
  .regex(/\d/, 'digit');

/** Saat login/hapus akun, password lama tidak dicek ulang aturannya, cukup tidak kosong. */
export const anyPassword = str().min(1, 'required').max(72, 'maxLength');

const NO_HTML_ANGLE_RE = /^[^<>]*$/;

export const displayName = str()
  .trim()
  .min(2, 'minLength')
  .max(50, 'maxLength')
  .regex(NO_HTML_ANGLE_RE, 'format');

const deviceLabel = str().trim().max(100, 'maxLength').regex(NO_HTML_ANGLE_RE, 'format').optional();
const token = str().min(1, 'required').max(200, 'maxLength');

export const registerBody = z.object({ email, password: newPassword, displayName, deviceLabel });
export const loginBody = z.object({ email, password: anyPassword, deviceLabel });
export const refreshBody = z.object({ refreshToken: token });
export const updateMeBody = z.object({ displayName });
export const forgotBody = z.object({ email });
export const resetBody = z.object({ token, newPassword });
const uniqueList = <T extends [string, ...string[]]>(values: T) =>
  z
    .array(z.enum(values, { errorMap: (i) => ({ message: i.code === 'invalid_enum_value' ? 'enum' : 'type' }) }), {
      required_error: 'required',
      invalid_type_error: 'type',
    })
    .max(values.length, 'maxItems')
    .transform((items) => Array.from(new Set(items)));

export const preferencesBody = z.object({
  tasteTags: uniqueList([...TASTE_TAGS]),
  foodTypes: uniqueList([...FOOD_TYPES]),
  halalOnly: z.boolean({ required_error: 'required', invalid_type_error: 'type' }),
});
export const deleteMeBody = z.object({ password: anyPassword });

export function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body ?? {});
  if (result.success) return result.data;
  throw new ApiError(
    'VALIDATION_ERROR',
    result.error.issues.map((i) => ({
      field: i.path.join('.') || 'body',
      rule: i.code === 'invalid_type' && i.received === 'undefined' ? 'required' : i.message,
    })),
  );
}
