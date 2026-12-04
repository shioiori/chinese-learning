import { z } from "zod";

/** Múi giờ dùng để tính ranh giới "ngày học" và giờ gửi thông báo. */
export const APP_TIMEZONE = "Asia/Ho_Chi_Minh";

/** Các cấp HSK (chuẩn 3.0) mà app hỗ trợ. */
export const HSK_LEVELS = [1, 2, 3, 4, 5] as const;
export type HskLevel = (typeof HSK_LEVELS)[number];

/** Cấp mục tiêu mặc định khi người dùng không chọn. */
export const DEFAULT_TARGET_LEVEL: HskLevel = 3;

export const healthResponseSchema = z.object({
  ok: z.boolean(),
  time: z.string(),
  db: z.enum(["ok", "error"]),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

// ───────────────────────── Auth ─────────────────────────

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 32;
const USERNAME_RE = /^[a-z][a-z0-9_.]*$/;

export function isEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/**
 * Chuẩn hoá định danh đăng nhập: có `@` thì là email, còn lại là tên đăng nhập (PLAN.md mục 10).
 * Cả hai đều so khớp ở dạng chữ thường. Trả null nếu không hợp lệ.
 */
export function parseIdentifier(raw: string): { kind: "email" | "username"; value: string } | null {
  const s = raw.trim().toLowerCase();
  if (s.includes("@")) return isEmail(s) ? { kind: "email", value: s } : null;
  return s.length >= USERNAME_MIN_LENGTH && s.length <= USERNAME_MAX_LENGTH && USERNAME_RE.test(s)
    ? { kind: "username", value: s }
    : null;
}

const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Mật khẩu tối thiểu ${PASSWORD_MIN_LENGTH} ký tự`)
  .max(PASSWORD_MAX_LENGTH, `Mật khẩu tối đa ${PASSWORD_MAX_LENGTH} ký tự`);

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Nhập tên đăng nhập")
  .min(USERNAME_MIN_LENGTH, `Tên đăng nhập tối thiểu ${USERNAME_MIN_LENGTH} ký tự`)
  .max(USERNAME_MAX_LENGTH, `Tên đăng nhập tối đa ${USERNAME_MAX_LENGTH} ký tự`)
  .regex(USERNAME_RE, "Chỉ dùng chữ a-z, số, dấu _ hoặc . và bắt đầu bằng chữ cái");

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Nhập email")
  .max(254, "Email quá dài")
  .refine(isEmail, "Email không hợp lệ");

/** Đăng ký: tên hiển thị, tên đăng nhập, email, mật khẩu — tất cả bắt buộc. Không lưu SĐT. */
export const registerRequestSchema = z.object({
  displayName: z.string().trim().min(1, "Nhập tên hiển thị").max(50, "Tên tối đa 50 ký tự"),
  username: usernameSchema,
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterRequest = z.input<typeof registerRequestSchema>;

export const loginRequestSchema = z.object({
  identifier: z.string().trim().min(1, "Nhập tên đăng nhập hoặc email").max(254),
  password: z.string().min(1, "Nhập mật khẩu").max(PASSWORD_MAX_LENGTH),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1, "Nhập mật khẩu hiện tại").max(PASSWORD_MAX_LENGTH),
  newPassword: passwordSchema,
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const publicUserSchema = z.object({
  id: z.number(),
  displayName: z.string(),
  username: z.string(),
  email: z.string(),
  telegramLinked: z.boolean(),
  createdAt: z.string(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

export const meResponseSchema = z.object({ user: publicUserSchema.nullable() });
export type MeResponse = z.infer<typeof meResponseSchema>;

export const authConfigResponseSchema = z.object({ allowSignup: z.boolean() });
export type AuthConfigResponse = z.infer<typeof authConfigResponseSchema>;

/** Mã lỗi API dùng chung (FE hiển thị thông điệp tiếng Việt theo mã). */
export const API_ERROR_CODES = [
  "validation_error",
  "unsupported_media_type",
  "signup_disabled",
  "email_taken",
  "username_taken",
  "invalid_credentials",
  "too_many_attempts",
  "unauthorized",
  "not_found",
  "internal_error",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const apiErrorSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
  fields: z.record(z.string(), z.string()).optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
