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
