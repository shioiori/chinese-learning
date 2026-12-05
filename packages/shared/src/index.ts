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

// ───────────────────────── Luyện tập (giai đoạn 4) ─────────────────────────

/** Bốn dạng bài (PLAN.md mục 1). */
export const EXERCISE_TYPES = ["flashcard", "mcq", "listening", "reorder"] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

/** Đánh giá FSRS: 1 = Quên, 2 = Khó, 3 = Được, 4 = Dễ. */
export const RATINGS = [1, 2, 3, 4] as const;
export type Rating = (typeof RATINGS)[number];

export const practiceQuerySchema = z.object({
  type: z.enum(EXERCISE_TYPES),
  level: z.coerce.number().int().min(1).max(5).default(1),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});
export type PracticeQuery = z.input<typeof practiceQuerySchema>;

export const wordSchema = z.object({
  id: z.number(),
  hanzi: z.string(),
  pinyin: z.string(),
  meaning: z.string(), // nghĩa ngắn: VI nếu có, không thì EN
  meaningEn: z.string(),
  meaningVi: z.string().nullable(),
  hskLevel: z.number(),
});
export type Word = z.infer<typeof wordSchema>;

export const optionSchema = z.object({ id: z.number(), label: z.string() });
export type Option = z.infer<typeof optionSchema>;

const itemBase = { key: z.string(), isNew: z.boolean() };

export const practiceItemSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("flashcard"), ...itemBase, word: wordSchema }),
  z.object({
    type: z.literal("mcq"),
    ...itemBase,
    wordId: z.number(),
    direction: z.enum(["hanzi_to_meaning", "meaning_to_hanzi"]),
    prompt: z.string(),
    options: z.array(optionSchema),
  }),
  z.object({
    type: z.literal("listening"),
    ...itemBase,
    wordId: z.number(),
    /** Văn bản đưa vào TTS (zh-CN). Không hiển thị trước khi trả lời. */
    tts: z.string(),
    options: z.array(optionSchema),
  }),
  z.object({
    type: z.literal("reorder"),
    ...itemBase,
    sentenceId: z.number(),
    translation: z.string(),
    /** Các mảnh câu đã xáo trộn. */
    tokens: z.array(z.string()),
  }),
]);
export type PracticeItem = z.infer<typeof practiceItemSchema>;

export const practiceResponseSchema = z.object({ items: z.array(practiceItemSchema) });
export type PracticeResponse = z.infer<typeof practiceResponseSchema>;

export const attemptRequestSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("flashcard"), wordId: z.number().int(), rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
  z.object({ type: z.literal("mcq"), wordId: z.number().int(), direction: z.enum(["hanzi_to_meaning", "meaning_to_hanzi"]), chosenId: z.number().int(), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
  z.object({ type: z.literal("listening"), wordId: z.number().int(), chosenId: z.number().int(), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
  z.object({ type: z.literal("reorder"), sentenceId: z.number().int(), tokens: z.array(z.string().max(50)).max(40), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
]);
export type AttemptRequest = z.infer<typeof attemptRequestSchema>;

export const attemptResponseSchema = z.object({
  correct: z.boolean(),
  /** Với mcq / listening: id lựa chọn đúng. */
  correctOptionId: z.number().optional(),
  /** Với reorder: câu đúng. */
  correctTokens: z.array(z.string()).optional(),
  word: wordSchema.optional(),
  /** Lịch ôn kế tiếp (ISO). Không có nếu bài không cập nhật SRS. */
  nextDueAt: z.string().optional(),
});
export type AttemptResponse = z.infer<typeof attemptResponseSchema>;

// ───────────────────────── Bài tập hằng ngày (giai đoạn 6) ─────────────────────────

export const DAILY_STATUSES = ["pending", "in_progress", "completed"] as const;

export const todayResponseSchema = z.object({
  session: z.object({
    id: z.number(),
    date: z.string(), // YYYY-MM-DD giờ VN
    status: z.enum(DAILY_STATUSES),
    total: z.number(),
    done: z.number(),
    /** Số câu đúng ngay lần đầu (trong các câu đã làm). */
    correct: z.number(),
    newWords: z.number(),
    reviews: z.number(),
  }),
  /** Chỉ các câu chưa làm, theo thứ tự nên làm. */
  items: z.array(practiceItemSchema),
});
export type TodayResponse = z.infer<typeof todayResponseSchema>;

// ───────────────────────── Onboarding (giai đoạn 5) ─────────────────────────

export const SKILL_KEYS = ["vocab", "listening", "grammar", "reading"] as const;
export type SkillKey = (typeof SKILL_KEYS)[number];
export const SKILL_LABELS: Record<SkillKey, string> = {
  vocab: "Từ vựng",
  listening: "Nghe",
  grammar: "Ngữ pháp",
  reading: "Đọc",
};

export const DAILY_MINUTES_OPTIONS = [10, 20, 30, 45] as const;
export type DailyMinutesOption = (typeof DAILY_MINUTES_OPTIONS)[number];
/** Khảo sát không hỏi thời gian học; mặc định 30 phút, chỉnh được ở trang lộ trình. */
export const DEFAULT_DAILY_MINUTES = 30 satisfies DailyMinutesOption;

export const STUDY_DURATIONS = ["none", "lt3m", "3to12m", "1to2y", "gt2y"] as const;
export const STUDY_PLACES = ["self", "center", "university", "other"] as const;

const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ")
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), "Ngày không hợp lệ");

const dailyMinutesSchema = z.union([z.literal(10), z.literal(20), z.literal(30), z.literal(45)]);

export const surveyRequestSchema = z.object({
  studyDuration: z.enum(STUDY_DURATIONS),
  studyPlace: z.enum(STUDY_PLACES),
  /** 0 = chưa biết gì (bỏ qua phần B). */
  selfLevel: z.number().int().min(0).max(5),
  hasCertificate: z.boolean(),
  targetLevel: z.number().int().min(1).max(5).default(DEFAULT_TARGET_LEVEL),
  examDate: dateString.nullable().optional(),
  dailyMinutes: dailyMinutesSchema.default(DEFAULT_DAILY_MINUTES),
  weakSkill: z.enum(SKILL_KEYS),
});
export type SurveyRequest = z.input<typeof surveyRequestSchema>;
export type SurveyAnswers = z.output<typeof surveyRequestSchema>;

export const onboardingStatusSchema = z.object({
  surveyDone: z.boolean(),
  placementDone: z.boolean(),
  hasPath: z.boolean(),
});
export type OnboardingStatus = z.infer<typeof onboardingStatusSchema>;

export const placementQuestionSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.number(),
    skill: z.enum(SKILL_KEYS),
    type: z.literal("mcq"),
    level: z.number(),
    prompt: z.string().optional(),
    audio: z.string().optional(),
    question: z.string(),
    options: z.array(optionSchema),
  }),
  z.object({
    id: z.number(),
    skill: z.enum(SKILL_KEYS),
    type: z.literal("reorder"),
    level: z.number(),
    question: z.string(),
    tokens: z.array(z.string()),
  }),
]);
export type PlacementQuestion = z.infer<typeof placementQuestionSchema>;

const progressSchema = z.object({ answered: z.number(), total: z.number() });

export const placementNextResponseSchema = z.discriminatedUnion("done", [
  z.object({ done: z.literal(false), question: placementQuestionSchema, progress: progressSchema }),
  z.object({ done: z.literal(true), progress: progressSchema }),
]);
export type PlacementNextResponse = z.infer<typeof placementNextResponseSchema>;

export const placementAnswerRequestSchema = z.union([
  z.object({ questionId: z.number().int(), chosenId: z.number().int(), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
  z.object({
    questionId: z.number().int(),
    tokens: z.array(z.string().max(50)).max(40),
    timeMs: z.number().int().min(0).max(3_600_000).optional(),
  }),
  /** Bấm "Không biết": tính là sai (bậc thang xuống cấp), không đoán bừa. */
  z.object({
    questionId: z.number().int(),
    skipped: z.literal(true),
    timeMs: z.number().int().min(0).max(3_600_000).optional(),
  }),
]);
export type PlacementAnswerRequest = z.infer<typeof placementAnswerRequestSchema>;

export const placementAnswerResponseSchema = z.object({
  correct: z.boolean(),
  correctOptionId: z.number().optional(),
  correctTokens: z.array(z.string()).optional(),
  progress: progressSchema,
});
export type PlacementAnswerResponse = z.infer<typeof placementAnswerResponseSchema>;

export const pathUnitSchema = z.object({
  unitId: z.number(),
  code: z.string(),
  level: z.number(),
  title: z.string(),
  kind: z.enum(["gap", "main"]),
  newWords: z.number(),
  grammar: z.number(),
});
export type PathUnit = z.infer<typeof pathUnitSchema>;

export const learningPathSchema = z.object({
  id: z.number(),
  version: z.number(),
  startLevel: z.number(),
  targetLevel: z.number(),
  targetDate: z.string().nullable(),
  dailyMinutes: z.number(),
  dailyNewQuota: z.number(),
  units: z.array(pathUnitSchema),
  skillWeights: z.record(z.enum(SKILL_KEYS), z.number()),
  quota: z.object({
    required: z.number().nullable(),
    used: z.number(),
    cap: z.number(),
    warning: z.string().nullable(),
  }),
  totalNewWords: z.number(),
  estFinishDate: z.string().nullable(),
});
export type LearningPath = z.infer<typeof learningPathSchema>;

export const onboardingResultSchema = z.object({
  overallLevel: z.number(),
  skillLevels: z.record(z.enum(SKILL_KEYS), z.number()),
  /** Ước tính số từ đã biết theo cấp ("1".."5"). */
  estKnownWords: z.record(z.string(), z.number()),
  /** Tổng số từ mới của từng cấp ("1".."5"). */
  wordsPerLevel: z.record(z.string(), z.number()),
  skippedPlacement: z.boolean(),
  path: learningPathSchema,
});
export type OnboardingResult = z.infer<typeof onboardingResultSchema>;

export const pathAdjustRequestSchema = z.object({
  targetLevel: z.number().int().min(1).max(5),
  targetDate: dateString.nullable(),
  dailyMinutes: dailyMinutesSchema,
  dailyNewQuota: z.number().int().min(1).max(50).nullable().optional(),
});
export type PathAdjustRequest = z.infer<typeof pathAdjustRequestSchema>;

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
  "conflict",
  "internal_error",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const apiErrorSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
  fields: z.record(z.string(), z.string()).optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
