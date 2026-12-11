import { z } from "zod";

/** Múi giờ dùng để tính ranh giới "ngày học" và giờ gửi thông báo. */
export const APP_TIMEZONE = "Asia/Ho_Chi_Minh";

/** Các cấp HSK (chuẩn 3.0) mà app hỗ trợ. */
export const HSK_LEVELS = [1, 2, 3, 4, 5, 6] as const;

/** Mỗi tuần (thứ Hai–Chủ nhật, giờ VN) được bỏ bài ngần này ngày mà không bị dồn bài (PLAN.md mục 7). */
export const MAKEUP_FREE_DAYS_PER_WEEK = 1;
export type HskLevel = (typeof HSK_LEVELS)[number];
/** Cấp cao nhất của web: lộ trình luôn học tới cấp này, cấp đích chỉ để tham khảo (PLAN.md mục 6.1). */
export const MAX_HSK_LEVEL = HSK_LEVELS[HSK_LEVELS.length - 1]!;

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
const displayNameSchema = z.string().trim().min(1, "Nhập tên hiển thị").max(50, "Tên tối đa 50 ký tự");

export const registerRequestSchema = z.object({
  displayName: displayNameSchema,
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

/** Sửa tài khoản trong Cài đặt: tên hiển thị + email. Đổi email (dùng để đăng nhập) phải nhập mật khẩu hiện tại. */
export const updateProfileRequestSchema = z.object({
  displayName: displayNameSchema,
  email: emailSchema,
  currentPassword: z.string().max(PASSWORD_MAX_LENGTH).optional(),
});
export type UpdateProfileRequest = z.input<typeof updateProfileRequestSchema>;

export const publicUserSchema = z.object({
  id: z.number(),
  displayName: z.string(),
  username: z.string(),
  email: z.string(),
  /** 'admin' = tài khoản quản trị duy nhất, không học (PLAN.md mục 16). */
  role: z.enum(["user", "admin"]),
  createdAt: z.string(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

export const meResponseSchema = z.object({ user: publicUserSchema.nullable() });
export type MeResponse = z.infer<typeof meResponseSchema>;

export const authConfigResponseSchema = z.object({ allowSignup: z.boolean() });
export type AuthConfigResponse = z.infer<typeof authConfigResponseSchema>;

// ───────────────────────── Luyện tập (giai đoạn 4) ─────────────────────────

/** Bốn dạng bài (PLAN.md mục 1) + điền từ vào chỗ trống (giai đoạn 7, câu lấy từ question_bank). */
export const EXERCISE_TYPES = ["flashcard", "mcq", "listening", "reorder", "fill_blank"] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];
/** Mục trong bài hằng ngày: các dạng bài + thẻ giới thiệu điểm ngữ pháp mới (PLAN.md mục 7, "Ngữ pháp"). */
export const PLAN_ITEM_TYPES = [...EXERCISE_TYPES, "grammar"] as const;
export type PlanItemType = (typeof PLAN_ITEM_TYPES)[number];

/** Đánh giá FSRS: 1 = Quên, 2 = Khó, 3 = Được, 4 = Dễ. */
export const RATINGS = [1, 2, 3, 4] as const;
export type Rating = (typeof RATINGS)[number];

export const practiceQuerySchema = z.object({
  type: z.enum(EXERCISE_TYPES),
  level: z.coerce.number().int().min(1).max(MAX_HSK_LEVEL).default(1),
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
  hanviet: z.string().nullable(), // âm Hán Việt, vd "học tập"; null nếu không tra được
});
export type Word = z.infer<typeof wordSchema>;

/** Điểm ngữ pháp kèm câu ví dụ (thẻ ngữ pháp, giải thích sau câu sắp xếp, Lộ trình, Sổ tay). */
export const grammarInfoSchema = z.object({
  id: z.number(),
  code: z.string(),
  level: z.number(),
  title: z.string(),
  structure: z.string(),
  explanationVi: z.string(),
  examples: z.array(z.object({ zh: z.string(), pinyin: z.string(), vi: z.string() })),
});
export type GrammarInfo = z.infer<typeof grammarInfoSchema>;

/** word: chỉ có ở bài nghe (id lựa chọn = id từ), để hiện pinyin / Hán Việt / nghĩa của mọi đáp án sau khi trả lời. */
export const optionSchema = z.object({ id: z.number(), label: z.string(), word: wordSchema.optional() });
export type Option = z.infer<typeof optionSchema>;

const itemBase = { key: z.string(), isNew: z.boolean() };

export const practiceItemSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("flashcard"),
    ...itemBase,
    word: wordSchema,
    /** Unit chứa từ (thẻ từ mới ở trang Mỗi ngày hiện như thẻ Sổ từ). */
    unit: z.object({ code: z.string(), title: z.string() }).nullable().optional(),
  }),
  /** Thẻ giới thiệu điểm ngữ pháp mới (chỉ ở bài hằng ngày); bấm "Đã hiểu" là xong. */
  z.object({
    type: z.literal("grammar"),
    ...itemBase,
    grammar: grammarInfoSchema,
    unit: z.object({ code: z.string(), title: z.string() }).nullable(),
  }),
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
    /** id câu trong question_bank. */
    sentenceId: z.number(),
    translation: z.string(),
    /** Các mảnh câu đã xáo trộn. */
    tokens: z.array(z.string()),
  }),
  z.object({
    type: z.literal("fill_blank"),
    ...itemBase,
    questionId: z.number(),
    /** Câu có chỗ trống (FILL_BLANK_MARK). Nghĩa tiếng Việt chỉ hiện sau khi trả lời. */
    sentence: z.string(),
    options: z.array(optionSchema),
  }),
]);
export type PracticeItem = z.infer<typeof practiceItemSchema>;

/** Mục hiện ở danh sách xem trước lượt luyện: từ, hoặc điểm ngữ pháp (mục tiêu của câu sắp xếp). */
export const previewEntrySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("word"), word: wordSchema, isNew: z.boolean() }),
  z.object({ kind: z.literal("grammar"), id: z.number(), title: z.string(), structure: z.string().nullable() }),
]);
export type PreviewEntry = z.infer<typeof previewEntrySchema>;

export const practiceResponseSchema = z.object({
  items: z.array(practiceItemSchema),
  /** Từ / điểm ngữ pháp của lượt (sắp xếp câu, điền từ: chỉ mục tiêu của câu), bỏ trùng. */
  preview: z.array(previewEntrySchema),
});

/** GET /api/practice/upcoming: các từ sắp học ở một cấp (đến hạn ôn trước, rồi từ mới). */
export const upcomingQuerySchema = z.object({
  level: z.coerce.number().int().min(1).max(MAX_HSK_LEVEL).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});
export const upcomingResponseSchema = z.object({
  words: z.array(z.object({ word: wordSchema, isNew: z.boolean() })),
});
export type UpcomingResponse = z.infer<typeof upcomingResponseSchema>;

/** GET /api/practice/path-words: từ mới còn phải học theo thứ tự lộ trình (bài hằng ngày lấy từ mới theo đúng thứ tự này). */
export const pathWordsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(30),
  /** Lọc theo cấp HSK của Unit. */
  level: z.coerce.number().int().min(1).max(MAX_HSK_LEVEL).optional(),
  /** Lọc theo Unit (bài học). */
  unit: z.coerce.number().int().positive().optional(),
});
export const pathWordsResponseSchema = z.object({
  /** Tổng số từ mới còn phải học trong lộ trình, sau khi lọc. */
  total: z.number(),
  /** Mọi Unit trong lộ trình còn từ mới (không theo bộ lọc), theo thứ tự lộ trình, kèm số từ còn lại — để dựng bộ lọc. */
  units: z.array(z.object({ id: z.number(), code: z.string(), title: z.string(), level: z.number(), count: z.number() })),
  words: z.array(
    z.object({
      word: wordSchema,
      unit: z.object({ id: z.number(), title: z.string(), level: z.number() }),
    }),
  ),
});
export type PathWordsResponse = z.infer<typeof pathWordsResponseSchema>;

/** Trạng thái của một từ đã học (khác `new`), dùng ở Sổ từ. */
export const LEARNED_STATUSES = ["learning", "probably_known", "known", "mastered"] as const;
export type LearnedStatus = (typeof LEARNED_STATUSES)[number];

/** GET /api/words/learned: mọi từ đã có trạng thái (khác `new`) + Unit chứa chúng, để xem lại ở Sổ từ. */
export const learnedWordsResponseSchema = z.object({
  words: z.array(
    z.object({
      word: wordSchema,
      status: z.enum(LEARNED_STATUSES),
      unitId: z.number().nullable(),
    }),
  ),
  units: z.array(z.object({ id: z.number(), code: z.string(), level: z.number(), title: z.string() })),
});
export type LearnedWordsResponse = z.infer<typeof learnedWordsResponseSchema>;

/** GET /api/words/grammar — Sổ tay: điểm ngữ pháp đã học (đã có thẻ ôn `grammar`), theo cấp → thứ tự Unit. */
export const learnedGrammarResponseSchema = z.object({
  points: z.array(z.object({ grammar: grammarInfoSchema, unitId: z.number().nullable() })),
  units: z.array(z.object({ id: z.number(), code: z.string(), level: z.number(), title: z.string() })),
});
export type LearnedGrammarResponse = z.infer<typeof learnedGrammarResponseSchema>;

/** GET /api/units — trang Lộ trình: mọi Unit của web như mục lục sách, kèm tiến độ của người học. */
export const unitListResponseSchema = z.object({
  units: z.array(
    z.object({
      id: z.number(),
      code: z.string(),
      level: z.number(),
      orderNo: z.number(),
      title: z.string(),
      topic: z.string(),
      /** Số từ mới / điểm ngữ pháp của Unit. */
      words: z.number(),
      grammar: z.number(),
      /** Số từ đã có trạng thái (khác `new`) hoặc thẻ nhận diện; số điểm ngữ pháp đã giới thiệu. */
      learnedWords: z.number(),
      learnedGrammar: z.number(),
      /** Có trong lộ trình hiện tại không (không có = đã biết từ khảo sát / nhảy cóc). */
      inPath: z.boolean(),
      kind: z.enum(["gap", "main"]).nullable(),
      /** Thứ tự trong lộ trình (1-based), null nếu không nằm trong lộ trình. */
      pathIndex: z.number().nullable(),
    }),
  ),
  currentUnitId: z.number().nullable(),
});
export type UnitListResponse = z.infer<typeof unitListResponseSchema>;

/** GET /api/units/:id — chi tiết một bài: các từ và điểm ngữ pháp sẽ học. */
export const unitDetailResponseSchema = z.object({
  unit: z.object({ id: z.number(), code: z.string(), level: z.number(), title: z.string(), topic: z.string() }),
  words: z.array(z.object({ word: wordSchema, status: z.enum(["new", ...LEARNED_STATUSES]) })),
  grammar: z.array(z.object({ grammar: grammarInfoSchema, learned: z.boolean() })),
});
export type UnitDetailResponse = z.infer<typeof unitDetailResponseSchema>;
export type PracticeResponse = z.infer<typeof practiceResponseSchema>;

export const attemptRequestSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("flashcard"), wordId: z.number().int(), rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
  z.object({ type: z.literal("mcq"), wordId: z.number().int(), direction: z.enum(["hanzi_to_meaning", "meaning_to_hanzi"]), chosenId: z.number().int(), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
  z.object({ type: z.literal("listening"), wordId: z.number().int(), chosenId: z.number().int(), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
  z.object({ type: z.literal("reorder"), sentenceId: z.number().int(), tokens: z.array(z.string().max(50)).max(40), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
  z.object({ type: z.literal("fill_blank"), questionId: z.number().int(), chosenId: z.number().int(), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
  /** Đã đọc thẻ giới thiệu điểm ngữ pháp: tạo thẻ ôn `grammar`. */
  z.object({ type: z.literal("grammar"), grammarId: z.number().int(), timeMs: z.number().int().min(0).max(3_600_000).optional(), sessionId: z.number().int().optional() }),
]);
export type AttemptRequest = z.infer<typeof attemptRequestSchema>;

export const attemptResponseSchema = z.object({
  correct: z.boolean(),
  /** Với mcq / listening: id lựa chọn đúng. */
  correctOptionId: z.number().optional(),
  /** Với reorder / fill_blank: câu đúng (đã tách từ). */
  correctTokens: z.array(z.string()).optional(),
  /** Với reorder / fill_blank: nghĩa tiếng Việt của câu. */
  translation: z.string().optional(),
  word: wordSchema.optional(),
  /** Lịch ôn kế tiếp (ISO). Không có nếu bài không cập nhật SRS. */
  nextDueAt: z.string().optional(),
  /** Với reorder có mục tiêu là điểm ngữ pháp: điểm đó (tên, cấu trúc, giải thích, ví dụ). */
  grammar: grammarInfoSchema.optional(),
  /** Chỉ ở trang Luyện tập (không thuộc phiên hằng ngày): số xu vừa nhận + số dư mới (mục 17 PLAN.md). */
  coins: z.object({ earned: z.number().int(), balance: z.number().int() }).optional(),
});
export type AttemptResponse = z.infer<typeof attemptResponseSchema>;

/** Báo lỗi một câu trong question_bank: câu bị đánh dấu và không được chọn cho bài mới. */
export const reportQuestionRequestSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});
export type ReportQuestionRequest = z.infer<typeof reportQuestionRequestSchema>;

// ───────────────────────── Ngân hàng câu hỏi (giai đoạn 7) ─────────────────────────

/** Ký hiệu chỗ trống hiển thị trong câu điền từ. */
export const FILL_BLANK_MARK = "＿＿";
/** Dấu câu được phép đứng riêng thành một mảnh. */
export const SENTENCE_PUNCT = ["。", "？", "！", "，", "、"] as const;
const PUNCT_SET = new Set<string>(SENTENCE_PUNCT);
export const isPunct = (t: string) => PUNCT_SET.has(t);
/** Câu đã bỏ dấu câu — dùng làm khoá chống trùng và so đáp án. */
export const stripPunct = (s: string) => [...s].filter((ch) => !PUNCT_SET.has(ch)).join("");

const zhToken = z.string().trim().min(1).max(12);

/** payload_json của câu sắp xếp. tokens: các mảnh theo đúng thứ tự (có thể kèm dấu câu cuối). */
export const reorderPayloadSchema = z
  .object({
    tokens: z.array(zhToken).min(3).max(16),
    vi: z.string().trim().min(1).max(200),
    /** Các thứ tự khác cũng đúng ngữ pháp (chuỗi đã ghép, không dấu câu cuối). */
    alts: z.array(z.string().trim().min(1)).max(4).default([]),
  })
  .refine((p) => {
    const sorted = (s: string) => [...stripPunct(s)].sort().join("");
    const base = sorted(p.tokens.join(""));
    return p.alts.every((a) => sorted(a) === base);
  }, "Thứ tự thay thế phải dùng đúng các mảnh của câu");
export type ReorderPayload = z.output<typeof reorderPayloadSchema>;

/** payload_json của câu điền từ. Đáp án là từ mục tiêu (target_item_id), phải nằm trong options. */
export const fillBlankPayloadSchema = z
  .object({
    tokens: z.array(zhToken).min(3).max(20),
    blankIndex: z.number().int().min(0),
    vi: z.string().trim().min(1).max(200),
    answerId: z.number().int(),
    /** Lựa chọn: id + chữ Hán của từ (bảng words), gồm cả đáp án. */
    options: z.array(z.object({ id: z.number().int(), hanzi: z.string().min(1) })).min(3).max(4),
  })
  .refine((p) => p.blankIndex < p.tokens.length, "blankIndex vượt độ dài câu")
  .refine((p) => p.options.some((o) => o.id === p.answerId && o.hanzi === p.tokens[p.blankIndex]), "Đáp án phải nằm trong các lựa chọn")
  .refine((p) => new Set(p.options.map((o) => o.hanzi)).size === p.options.length, "Lựa chọn bị trùng");
export type FillBlankPayload = z.output<typeof fillBlankPayloadSchema>;

/** Một câu sắp xếp LLM trả về (chưa qua kiểm tra từ vựng). target = mã mục tiêu, vd "G12" / "W345". */
export const genReorderItemSchema = z.object({
  target: z.string().min(1),
  tokens: z.array(zhToken).min(3).max(16),
  vi: z.string().trim().min(1).max(200),
  alts: z.array(z.string().trim().min(1)).max(4).optional(),
});
export type GenReorderItem = z.infer<typeof genReorderItemSchema>;

/** Một câu điền từ LLM trả về. target = chữ Hán của từ mục tiêu, đúng một mảnh trong tokens. */
export const genFillBlankItemSchema = z.object({
  target: z.string().min(1),
  tokens: z.array(zhToken).min(3).max(20),
  vi: z.string().trim().min(1).max(200),
  distractors: z.array(z.string().trim().min(1).max(8)).min(2).max(5),
});
export type GenFillBlankItem = z.infer<typeof genFillBlankItemSchema>;

/** Vỏ ngoài: từng phần tử validate riêng để một câu hỏng không làm mất cả batch. */
export const genBatchSchema = z.object({ items: z.array(z.unknown()).max(40) });

// ───────────────────────── Bài tập hằng ngày (giai đoạn 6) ─────────────────────────

export const DAILY_STATUSES = ["pending", "in_progress", "completed"] as const;

export const todayResponseSchema = z.object({
  session: z.object({
    id: z.number(),
    date: z.string(), // YYYY-MM-DD giờ VN
    status: z.enum(DAILY_STATUSES),
    total: z.number(),
    /** Số câu đã qua: đúng ngay lần đầu, hoặc đã sai rồi luyện lại đúng 2 lần liên tiếp. */
    done: z.number(),
    /** Số câu đúng ngay lần đầu (trong các câu đã làm). */
    correct: z.number(),
    /** Số câu đã làm ít nhất 1 lần (gồm cả câu còn phải luyện lại). */
    attempted: z.number(),
    newWords: z.number(),
    reviews: z.number(),
  }),
  /** Các câu chưa qua (chưa làm hoặc đang luyện lại), theo thứ tự nên làm. */
  items: z.array(practiceItemSchema),
  /** Câu đang luyện lại: key → số lần đúng liên tiếp còn cần. Câu không có ở đây là câu chưa làm. */
  retries: z.record(z.string(), z.number()),
  /**
   * Số ngày bỏ bài (bài chưa xong) trong tuần này trước hôm nay, tuần tính từ thứ Hai (PLAN.md mục 7).
   * ≥ MAKEUP_FREE_DAYS_PER_WEEK = đã dùng hết ngày nghỉ: bỏ thêm ngày nào trong tuần thì ngày đó bị dồn bài.
   */
  missedThisWeek: z.number(),
  /**
   * Làm bù khi bỏ bài quá số ngày nghỉ trong tuần (PLAN.md mục 7). null = bài hôm nay không có phần bù và không còn nợ.
   * carried* = phần bù đã cộng vào bài hôm nay; debt* = nợ còn lại, bù tiếp vào các ngày sau.
   */
  makeup: z
    .object({
      carriedNew: z.number(),
      carriedItems: z.number(),
      debtNew: z.number(),
      debtItems: z.number(),
    })
    .nullable(),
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
  selfLevel: z.number().int().min(0).max(MAX_HSK_LEVEL),
  hasCertificate: z.boolean(),
  targetLevel: z.number().int().min(1).max(MAX_HSK_LEVEL).default(DEFAULT_TARGET_LEVEL),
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
    /** auto = tự tính, user = tự đặt trong Cài đặt, calibrated = hiệu chỉnh hằng tuần (giai đoạn 8). */
    source: z.enum(["auto", "user", "calibrated"]),
  }),
  /** Tổng số từ mới của cả lộ trình (tới cấp cao nhất). */
  totalNewWords: z.number(),
  /** Số từ mới tới hết cấp đích (cấp đích chỉ để tham khảo). */
  targetNewWords: z.number(),
  /** Ngày dự kiến học xong tới cấp đích. */
  estFinishDate: z.string().nullable(),
  /** Ngày dự kiến học xong cả lộ trình. */
  allFinishDate: z.string().nullable(),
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
  targetLevel: z.number().int().min(1).max(MAX_HSK_LEVEL),
  targetDate: dateString.nullable(),
  dailyMinutes: dailyMinutesSchema,
  dailyNewQuota: z.number().int().min(1).max(50).nullable().optional(),
});
export type PathAdjustRequest = z.infer<typeof pathAdjustRequestSchema>;

// ---------- Giai đoạn 8: tiến độ (Dashboard) + hiệu chỉnh hằng tuần. PLAN.md mục 6.3, 8. ----------

export const CALIBRATION_DECISIONS = ["increase", "decrease", "keep", "skip"] as const;
/** applied = đã tự đổi; proposed = chờ người dùng (vì họ tự đặt số từ); accepted / dismissed; none = không đổi. */
export const CALIBRATION_STATUSES = ["applied", "proposed", "accepted", "dismissed", "none"] as const;

export const calibrationSchema = z.object({
  id: z.number(),
  weekStart: z.string(),
  oldQuota: z.number(),
  newQuota: z.number(),
  decision: z.enum(CALIBRATION_DECISIONS),
  status: z.enum(CALIBRATION_STATUSES),
  reasons: z.array(z.string()),
});
export type Calibration = z.infer<typeof calibrationSchema>;

// ───────────────────────── App Android theo dõi (PLAN.md mục 9.4) ─────────────────────────

/** Mã theo dõi của tài khoản: chỉ lưu hash, nên chỉ biết đã có mã hay chưa. */
export const watchCodeStatusSchema = z.object({ exists: z.boolean(), createdAt: z.string().nullable() });
export type WatchCodeStatus = z.infer<typeof watchCodeStatusSchema>;

/** Mã vừa tạo, chỉ hiện một lần. */
export const watchCodeCreatedSchema = z.object({ code: z.string(), createdAt: z.string() });
export type WatchCodeCreated = z.infer<typeof watchCodeCreatedSchema>;

/** App Android gửi tên đăng nhập / email + mã theo dõi để đọc tình trạng bài hôm nay. */
export const watchStatusRequestSchema = z.object({
  account: z.string().trim().min(1, "Nhập tên đăng nhập hoặc email").max(254),
  code: z.string().trim().min(1, "Nhập mã theo dõi").max(64),
});
export type WatchStatusRequest = z.infer<typeof watchStatusRequestSchema>;

export const watchStatusSchema = z.object({
  displayName: z.string(),
  username: z.string(),
  /** Ngày hôm nay theo giờ VN (YYYY-MM-DD). */
  date: z.string(),
  /** null = chưa có bài hôm nay (chưa xong onboarding). */
  today: z
    .object({
      completed: z.boolean(),
      total: z.number(),
      /** Số câu đã qua. */
      done: z.number(),
      remaining: z.number(),
      /** Số câu đúng ngay lần đầu. */
      correct: z.number(),
      newWords: z.number(),
      completedAt: z.string().nullable(),
    })
    .nullable(),
  /** Chuỗi ngày hoàn thành bài (tính cả hôm nay nếu đã xong). */
  streak: z.number(),
  /** Số ngày liền (gồm hôm nay) chưa xong bài, và trong đó số ngày không học câu nào. */
  missed: z.number(),
  idle: z.number(),
  /** Từ số ngày liền chưa xong này trở lên thì gửi thêm tin cảnh báo. */
  inactiveAlertDays: z.number(),
});
export type WatchStatus = z.infer<typeof watchStatusSchema>;

const countPair = z.object({ answered: z.number(), correct: z.number() });

// ───────────────────────── Kiểm tra Unit + đề thi thử (giai đoạn 10) ─────────────────────────

/** unit = kiểm tra cuối Unit; skip = kiểm tra vượt Unit chưa học (nhảy cóc); mock = đề thi thử rút gọn của một cấp. */
export const ASSESSMENT_KINDS = ["unit", "skip", "mock"] as const;
export type AssessmentKind = (typeof ASSESSMENT_KINDS)[number];
export const ASSESSMENT_KIND_LABELS: Record<AssessmentKind, string> = {
  unit: "Kiểm tra Unit",
  skip: "Kiểm tra vượt",
  mock: "Đề thi thử",
};

/** Kiểm tra Unit: dưới ngưỡng này thì chèn Unit ôn tập. */
export const UNIT_PASS_RATIO = 0.6;
/** Kiểm tra Unit đạt ngưỡng này thì đề xuất kiểm tra vượt Unit kế tiếp. */
export const SKIP_OFFER_RATIO = 0.9;
/** Kiểm tra vượt đạt ngưỡng này thì Unit đó tính là đã biết và bỏ khỏi lộ trình. */
export const SKIP_PASS_RATIO = 0.8;
/** Đề thi thử: một phần đạt ngưỡng này ở cấp cao hơn cấp hiện tại thì nâng kỹ năng lên cấp đó. */
export const MOCK_UP_RATIO = 0.8;
/** Đề thi thử: một phần dưới ngưỡng này ở cấp ≤ cấp hiện tại, hai lần liên tiếp, thì hạ 1 cấp. */
export const MOCK_DOWN_RATIO = 0.5;
/** Cứ ngần này Unit có bài kiểm tra thì mở một đề thi thử. */
export const MOCK_EVERY_UNITS = 4;

/** Câu hỏi của bài kiểm tra: cùng dạng với câu khảo sát (id = số thứ tự câu, skill = phần thi). */
export const assessmentQuestionSchema = placementQuestionSchema;
export type AssessmentQuestion = PlacementQuestion;

export const assessmentAnswerRequestSchema = z.union([
  z.object({ index: z.number().int().min(0), chosenId: z.number().int(), timeMs: z.number().int().min(0).max(3_600_000).optional() }),
  z.object({
    index: z.number().int().min(0),
    tokens: z.array(z.string().max(50)).max(40),
    timeMs: z.number().int().min(0).max(3_600_000).optional(),
  }),
  /** "Không biết": tính là sai. */
  z.object({ index: z.number().int().min(0), skipped: z.literal(true), timeMs: z.number().int().min(0).max(3_600_000).optional() }),
]);
export type AssessmentAnswerRequest = z.infer<typeof assessmentAnswerRequestSchema>;

export const assessmentAnswerSchema = z.object({
  correct: z.boolean(),
  correctOptionId: z.number().optional(),
  correctTokens: z.array(z.string()).optional(),
  /** Giải thích ngắn: từ + pinyin + nghĩa, hoặc câu + nghĩa tiếng Việt. */
  explain: z.string().optional(),
  chosenId: z.number().optional(),
  tokens: z.array(z.string()).optional(),
  skipped: z.boolean().optional(),
});
export type AssessmentAnswer = z.infer<typeof assessmentAnswerSchema>;

export const assessmentAnswerResponseSchema = assessmentAnswerSchema.extend({ answered: z.number(), total: z.number() });
export type AssessmentAnswerResponse = z.infer<typeof assessmentAnswerResponseSchema>;

const sectionScoreSchema = z.object({ correct: z.number(), total: z.number() });
export const skillChangeSchema = z.object({ skill: z.enum(SKILL_KEYS), from: z.number(), to: z.number() });
export type SkillChange = z.infer<typeof skillChangeSchema>;

const unitRefSchema = z.object({ id: z.number(), code: z.string(), title: z.string(), level: z.number() });

export const assessmentResultSchema = z.object({
  score: z.number(),
  total: z.number(),
  sections: z.partialRecord(z.enum(SKILL_KEYS), sectionScoreSchema),
  /** Kiểm tra Unit dưới ngưỡng: đã chèn Unit ôn tập (số từ cần ôn). */
  reviewUnit: z.object({ id: z.number(), words: z.number() }).nullable(),
  /** Kiểm tra Unit điểm cao: đề xuất kiểm tra vượt Unit này. */
  skipOffer: unitRefSchema.nullable(),
  /** Kiểm tra vượt đạt: Unit đã được bỏ khỏi lộ trình (số từ đánh dấu đã biết). */
  skipped: z.object({ words: z.number() }).nullable(),
  /** Đề thi thử: kỹ năng được nâng / hạ cấp. */
  skillChanges: z.array(skillChangeSchema),
  /** Xu thưởng khi nộp bài (cửa hàng, PLAN.md mục 17). */
  coins: z.number().int().optional(),
});
export type AssessmentResult = z.infer<typeof assessmentResultSchema>;

export const assessmentDetailSchema = z.object({
  id: z.number(),
  kind: z.enum(ASSESSMENT_KINDS),
  level: z.number(),
  unit: unitRefSchema.nullable(),
  status: z.enum(["in_progress", "completed", "abandoned"]),
  questions: z.array(assessmentQuestionSchema),
  /** Câu đã trả lời: số thứ tự → kết quả. */
  answers: z.record(z.string(), assessmentAnswerSchema),
  result: assessmentResultSchema.nullable(),
});
export type AssessmentDetail = z.infer<typeof assessmentDetailSchema>;

export const startAssessmentRequestSchema = z.object({
  kind: z.enum(ASSESSMENT_KINDS),
  unitId: z.number().int().positive().optional(),
});
export type StartAssessmentRequest = z.infer<typeof startAssessmentRequestSchema>;

export const mockTestSummarySchema = z.object({
  id: z.number(),
  level: z.number(),
  date: z.string(), // YYYY-MM-DD giờ VN
  score: z.number(),
  total: z.number(),
  sections: z.partialRecord(z.enum(SKILL_KEYS), sectionScoreSchema),
  skillChanges: z.array(skillChangeSchema),
});
export type MockTestSummary = z.infer<typeof mockTestSummarySchema>;

export const assessmentsOverviewSchema = z.object({
  /** Bài đang mở cho người học (theo thứ tự nên làm). assessmentId: đang làm dở. */
  available: z.array(
    z.object({
      kind: z.enum(ASSESSMENT_KINDS),
      level: z.number(),
      unit: unitRefSchema.nullable(),
      /** Kiểm tra Unit lần 2+ sau khi đã ôn tập. */
      retake: z.boolean(),
      assessmentId: z.number().nullable(),
    }),
  ),
  /** Unit ôn tập đang mở: số từ đã ôn xong / tổng. */
  reviewUnits: z.array(
    z.object({ id: z.number(), unit: unitRefSchema, words: z.number(), cleared: z.number(), afterUnitId: z.number() }),
  ),
  /** Kết quả theo Unit (lần làm gần nhất). */
  units: z.array(
    z.object({
      unitId: z.number(),
      status: z.enum(["passed", "review", "skipped"]),
      lastPct: z.number(),
      date: z.string(),
    }),
  ),
  /** Số Unit đã kiểm tra kể từ đề thi thử gần nhất (mở đề mới khi đủ MOCK_EVERY_UNITS). */
  unitsSinceMock: z.number(),
  mockHistory: z.array(mockTestSummarySchema),
});
export type AssessmentsOverview = z.infer<typeof assessmentsOverviewSchema>;

/** Dạng bài tính độ chính xác trên Dashboard (flashcard tự chấm nên không tính). */
export const ACCURACY_TYPES = ["mcq", "fill_blank", "listening", "reorder"] as const;

export const progressResponseSchema = z.object({
  today: z.string(),
  streak: z.object({ current: z.number(), longest: z.number(), todayDone: z.boolean() }),
  /** Ngày cũ → mới, bắt đầu từ thứ Hai. */
  heatmap: z.array(z.object({ date: z.string(), status: z.enum(["completed", "partial", "none"]) })),
  skills: z.array(
    z.object({
      skill: z.enum(SKILL_KEYS),
      placement: z.number(),
      /** Từ vựng tính lại theo số từ đã biết; nghe / ngữ pháp / đọc nâng / hạ theo đề thi thử (giai đoạn 10). */
      current: z.number(),
      recalculated: z.boolean(),
      accuracy30: countPair,
    }),
  ),
  levels: z.array(
    z.object({ level: z.number(), total: z.number(), learning: z.number(), known: z.number(), mastered: z.number() }),
  ),
  target: z.object({
    level: z.number(),
    totalWords: z.number(),
    learnedWords: z.number(),
    remaining: z.number(),
    ratePerDay: z.number(),
    rateSource: z.enum(["actual", "quota"]),
    estDate: z.string(),
    targetDate: z.string().nullable(),
    /** estDate − targetDate (ngày); âm = sớm hơn ngày thi. */
    diffDays: z.number().nullable(),
  }),
  currentUnit: z
    .object({ code: z.string(), title: z.string(), level: z.number(), index: z.number(), total: z.number() })
    .nullable(),
  accuracy: z.array(z.object({ type: z.enum(ACCURACY_TYPES), d7: countPair, d30: countPair })),
  reviews: z.object({ overdue: z.number(), tomorrow: z.number() }),
  calibration: calibrationSchema.nullable(),
  /** Lịch sử đề thi thử (giai đoạn 10), mới nhất trước. */
  mockTests: z.array(mockTestSummarySchema),
});
export type ProgressResponse = z.infer<typeof progressResponseSchema>;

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
  "forbidden",
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const apiErrorSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
  fields: z.record(z.string(), z.string()).optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

// ───────────────────────── Trang admin: thông báo trong web (PLAN.md mục 16) ─────────────────────────

export const ANNOUNCEMENT_TITLE_MAX = 120;
export const ANNOUNCEMENT_BODY_MAX = 2000;

export const createAnnouncementRequestSchema = z
  .object({
    title: z.string().trim().min(1, "Nhập tiêu đề").max(ANNOUNCEMENT_TITLE_MAX, `Tối đa ${ANNOUNCEMENT_TITLE_MAX} ký tự`),
    body: z.string().trim().min(1, "Nhập nội dung").max(ANNOUNCEMENT_BODY_MAX, `Tối đa ${ANNOUNCEMENT_BODY_MAX} ký tự`),
    audience: z.enum(["all", "selected"]),
    /** Bắt buộc khi audience = 'selected'. */
    userIds: z.array(z.number().int().positive()).max(1000).optional(),
  })
  .refine((v) => v.audience === "all" || (v.userIds?.length ?? 0) > 0, {
    message: "Chọn ít nhất một người nhận",
    path: ["userIds"],
  });
export type CreateAnnouncementRequest = z.input<typeof createAnnouncementRequestSchema>;

/** Sửa tiêu đề + nội dung (người nhận giữ nguyên). `reshow`: hiện lại cho cả người đã bấm "Đã biết". */
export const updateAnnouncementRequestSchema = z.object({
  title: z.string().trim().min(1, "Nhập tiêu đề").max(ANNOUNCEMENT_TITLE_MAX, `Tối đa ${ANNOUNCEMENT_TITLE_MAX} ký tự`),
  body: z.string().trim().min(1, "Nhập nội dung").max(ANNOUNCEMENT_BODY_MAX, `Tối đa ${ANNOUNCEMENT_BODY_MAX} ký tự`),
  reshow: z.boolean().default(false),
});
export type UpdateAnnouncementRequest = z.input<typeof updateAnnouncementRequestSchema>;

/** Người học (để admin chọn người nhận). */
export const adminUserSchema = z.object({
  id: z.number(),
  displayName: z.string(),
  username: z.string(),
  email: z.string(),
});
export type AdminUser = z.infer<typeof adminUserSchema>;
export const adminUsersResponseSchema = z.object({ users: z.array(adminUserSchema) });
export type AdminUsersResponse = z.infer<typeof adminUsersResponseSchema>;

export const adminAnnouncementSchema = z.object({
  id: z.number(),
  title: z.string(),
  body: z.string(),
  audience: z.enum(["all", "selected"]),
  createdAt: z.string(),
  /** Người nhận: ai đã bấm "Đã biết và không hiện lại" (dismissedAt) và ai chưa. */
  recipients: z.array(adminUserSchema.extend({ dismissedAt: z.string().nullable() })),
});
export type AdminAnnouncement = z.infer<typeof adminAnnouncementSchema>;
export const adminAnnouncementsResponseSchema = z.object({ announcements: z.array(adminAnnouncementSchema) });
export type AdminAnnouncementsResponse = z.infer<typeof adminAnnouncementsResponseSchema>;

/** Thông báo người học chưa bấm "Đã biết và không hiện lại", cũ nhất trước. */
export const announcementSchema = z.object({
  id: z.number(),
  title: z.string(),
  body: z.string(),
  createdAt: z.string(),
});
export type Announcement = z.infer<typeof announcementSchema>;
export const announcementsResponseSchema = z.object({ announcements: z.array(announcementSchema) });
export type AnnouncementsResponse = z.infer<typeof announcementsResponseSchema>;

// ── Cửa hàng (PLAN.md mục 17) ────────────────────────────────────────────────
/** Xu nhận ở trang Luyện tập (bài hằng ngày không cho xu). Không có trần mỗi ngày. */
/** Trắc nghiệm / nghe / điền từ / sắp xếp câu: đúng +1, sai 0. */
export const COINS_CORRECT = 1;
export const COINS_WRONG = 0;
/** Flashcard: "Được" +5, "Dễ" +10 ("Quên" / "Khó" = 0); mỗi từ chỉ được xu flashcard 1 lần / ngày (giờ VN). */
export const COINS_FLASHCARD_GOOD = 5;
export const COINS_FLASHCARD_EASY = 10;
/** Nộp xong bài kiểm tra cuối Unit / kiểm tra vượt / đề thi thử: số câu × 5 xu, đúng hay sai như nhau. */
export const ASSESSMENT_COINS_PER_QUESTION = 5;
export const assessmentCoins = (questions: number) => questions * ASSESSMENT_COINS_PER_QUESTION;

/**
 * Số xu cho một lượt trả lời ở Luyện tập (chưa xét luật flashcard 1 lần / từ / ngày, server kiểm tra riêng).
 * Thẻ giới thiệu ngữ pháp ("Đã hiểu") không cho xu.
 */
export function coinsForAttempt(type: AttemptRequest["type"], correct: boolean, rating?: number | null): number {
  if (type === "grammar") return 0;
  if (type === "flashcard") return rating === 4 ? COINS_FLASHCARD_EASY : rating === 3 ? COINS_FLASHCARD_GOOD : 0;
  return correct ? COINS_CORRECT : COINS_WRONG;
}

/** Món trong cửa hàng. Giá bằng xu. Đổi giá chỉ ảnh hưởng đơn mua sau (đơn lưu giá lúc mua). */
export const SHOP_ITEMS = [
  { code: "milk_tea", name: "Voucher trà sữa", price: 3000, description: "Một ly trà sữa size thường." },
  { code: "milk_tea_large", name: "Voucher trà sữa lớn", price: 5000, description: "Một ly trà sữa size lớn." },
  { code: "shopping", name: "Vé mua sắm", price: 10000, description: "Một vé mua sắm." },
] as const;
export type ShopItemCode = (typeof SHOP_ITEMS)[number]["code"];
export const SHOP_ITEM_CODES = SHOP_ITEMS.map((i) => i.code) as [ShopItemCode, ...ShopItemCode[]];

export const SHOP_ORDER_STATUSES = ["pending", "delivered", "cancelled"] as const;
export type ShopOrderStatus = (typeof SHOP_ORDER_STATUSES)[number];

export const shopItemSchema = z.object({
  code: z.enum(SHOP_ITEM_CODES),
  name: z.string(),
  price: z.number().int(),
  description: z.string(),
});
export type ShopItem = z.infer<typeof shopItemSchema>;

export const shopOrderSchema = z.object({
  id: z.number(),
  itemCode: z.string(),
  itemName: z.string(),
  price: z.number().int(),
  status: z.enum(SHOP_ORDER_STATUSES),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
});
export type ShopOrder = z.infer<typeof shopOrderSchema>;

export const shopResponseSchema = z.object({
  balance: z.number().int(),
  /** Tổng xu đã nhận từ luyện tập (không trừ phần đã tiêu). */
  earnedTotal: z.number().int(),
  earnedToday: z.number().int(),
  items: z.array(shopItemSchema),
  orders: z.array(shopOrderSchema),
});
export type ShopResponse = z.infer<typeof shopResponseSchema>;

export const buyRequestSchema = z.object({ itemCode: z.enum(SHOP_ITEM_CODES) });
export type BuyRequest = z.infer<typeof buyRequestSchema>;
export const buyResponseSchema = z.object({ order: shopOrderSchema, balance: z.number().int() });
export type BuyResponse = z.infer<typeof buyResponseSchema>;

/** Đơn của mọi người học, cho trang Quản trị. */
export const adminOrderSchema = shopOrderSchema.extend({ user: adminUserSchema });
export type AdminOrder = z.infer<typeof adminOrderSchema>;
export const adminOrdersResponseSchema = z.object({ orders: z.array(adminOrderSchema) });
export type AdminOrdersResponse = z.infer<typeof adminOrdersResponseSchema>;
