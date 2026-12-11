import {
  apiErrorSchema,
  assessmentAnswerResponseSchema,
  assessmentDetailSchema,
  assessmentResultSchema,
  assessmentsOverviewSchema,
  attemptResponseSchema,
  authConfigResponseSchema,
  calibrationSchema,
  healthResponseSchema,
  learningPathSchema,
  meResponseSchema,
  onboardingResultSchema,
  onboardingStatusSchema,
  placementAnswerResponseSchema,
  placementNextResponseSchema,
  practiceResponseSchema,
  progressResponseSchema,
  notificationStatusSchema,
  watchCodeCreatedSchema,
  watchCodeStatusSchema,
  todayResponseSchema,
  pathWordsResponseSchema,
  learnedWordsResponseSchema,
  learnedGrammarResponseSchema,
  unitListResponseSchema,
  unitDetailResponseSchema,
  type AssessmentAnswerRequest,
  type AssessmentAnswerResponse,
  type AssessmentDetail,
  type AssessmentResult,
  type AssessmentsOverview,
  type StartAssessmentRequest,
  type AttemptRequest,
  type AttemptResponse,
  type AuthConfigResponse,
  type Calibration,
  type ChangePasswordRequest,
  type UpdateProfileRequest,
  type HealthResponse,
  type LearningPath,
  type LoginRequest,
  type PushSubscribeRequest,
  type PushUnsubscribeRequest,
  type NotificationSettingsRequest,
  type NotificationStatus,
  type MeResponse,
  type OnboardingResult,
  type OnboardingStatus,
  type PathAdjustRequest,
  type PlacementAnswerRequest,
  type PlacementAnswerResponse,
  type PlacementNextResponse,
  type PracticeQuery,
  type PracticeResponse,
  type ProgressResponse,
  type RegisterRequest,
  type ReportQuestionRequest,
  type SurveyRequest,
  type TodayResponse,
  type PathWordsResponse,
  type LearnedWordsResponse,
  type LearnedGrammarResponse,
  type UnitListResponse,
  type UnitDetailResponse,
} from "@cl/shared";

/** Bất kỳ schema nào có parse() (Zod) — tránh phụ thuộc trực tiếp vào zod ở web. */
type Parser<T> = { parse(data: unknown): T };

/** Thông điệp tiếng Việt theo mã lỗi API (dùng khi server không gửi message). */
const ERROR_MESSAGES: Record<string, string> = {
  validation_error: "Dữ liệu không hợp lệ",
  signup_disabled: "Đăng ký đang bị khoá",
  username_taken: "Tên đăng nhập đã được dùng",
  email_taken: "Email đã được dùng",
  invalid_credentials: "Sai tên đăng nhập/email hoặc mật khẩu",
  too_many_attempts: "Thử quá nhiều lần. Vui lòng thử lại sau ít phút.",
  unauthorized: "Bạn cần đăng nhập",
  not_found: "Không tìm thấy dữ liệu",
  conflict: "Thao tác không hợp lệ ở trạng thái hiện tại",
  internal_error: "Lỗi máy chủ, vui lòng thử lại",
  notify_failed: "Gửi thông báo không thành công",
};

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

async function request<T>(
  method: "GET" | "POST",
  path: string,
  schema: Parser<T>,
  body?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError(0, "network_error", "Không kết nối được máy chủ");
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const e = apiErrorSchema.safeParse(json);
    const code = e.success ? e.data.error : "internal_error";
    const message = (e.success && e.data.message) || ERROR_MESSAGES[code] || `Lỗi HTTP ${res.status}`;
    throw new ApiRequestError(res.status, code, message, e.success ? e.data.fields : undefined);
  }
  return schema.parse(json);
}

const okSchema: Parser<{ ok?: boolean }> = { parse: (d) => (d ?? {}) as { ok?: boolean } };

export const api = {
  health: (): Promise<HealthResponse> => request("GET", "/api/health", healthResponseSchema),
  authConfig: (): Promise<AuthConfigResponse> => request("GET", "/api/auth/config", authConfigResponseSchema),
  me: (): Promise<MeResponse> => request("GET", "/api/auth/me", meResponseSchema),
  register: (b: RegisterRequest): Promise<MeResponse> => request("POST", "/api/auth/register", meResponseSchema, b),
  login: (b: LoginRequest): Promise<MeResponse> => request("POST", "/api/auth/login", meResponseSchema, b),
  logout: () => request("POST", "/api/auth/logout", okSchema, {}),
  changePassword: (b: ChangePasswordRequest) => request("POST", "/api/auth/change-password", okSchema, b),
  updateProfile: (b: UpdateProfileRequest) => request("POST", "/api/auth/profile", meResponseSchema, b),
  practice: (q: PracticeQuery): Promise<PracticeResponse> => {
    const params = new URLSearchParams({ type: q.type, level: String(q.level ?? 1), limit: String(q.limit ?? 10) });
    return request("GET", `/api/practice?${params}`, practiceResponseSchema);
  },
  attempt: (b: AttemptRequest): Promise<AttemptResponse> =>
    request("POST", "/api/practice/attempts", attemptResponseSchema, b),
  pathWords: (limit = 30, filter: { level?: number; unit?: number } = {}): Promise<PathWordsResponse> => {
    const p = new URLSearchParams({ limit: String(limit) });
    if (filter.level) p.set("level", String(filter.level));
    if (filter.unit) p.set("unit", String(filter.unit));
    return request("GET", `/api/practice/path-words?${p}`, pathWordsResponseSchema);
  },
  learnedWords: (): Promise<LearnedWordsResponse> => request("GET", "/api/words/learned", learnedWordsResponseSchema),
  learnedGrammar: (): Promise<LearnedGrammarResponse> => request("GET", "/api/words/grammar", learnedGrammarResponseSchema),
  units: (): Promise<UnitListResponse> => request("GET", "/api/units", unitListResponseSchema),
  unit: (id: number): Promise<UnitDetailResponse> => request("GET", `/api/units/${id}`, unitDetailResponseSchema),
  markWordKnown: (wordId: number) => request("POST", `/api/practice/words/${wordId}/known`, okSchema, {}),
  notificationStatus: (): Promise<NotificationStatus> => request("GET", "/api/notifications", notificationStatusSchema),
  subscribePush: (b: PushSubscribeRequest): Promise<NotificationStatus> =>
    request("POST", "/api/notifications/subscribe", notificationStatusSchema, b),
  unsubscribePush: (b: PushUnsubscribeRequest): Promise<NotificationStatus> =>
    request("POST", "/api/notifications/unsubscribe", notificationStatusSchema, b),
  testNotification: () => request("POST", "/api/notifications/test", okSchema, {}),
  notificationSettings: (b: NotificationSettingsRequest): Promise<NotificationStatus> =>
    request("POST", "/api/notifications/settings", notificationStatusSchema, b),
  watchCode: () => request("GET", "/api/watch/code", watchCodeStatusSchema),
  createWatchCode: () => request("POST", "/api/watch/code", watchCodeCreatedSchema, {}),
  revokeWatchCode: () => request("POST", "/api/watch/code/revoke", watchCodeStatusSchema, {}),
  reportQuestion: (questionId: number, b: ReportQuestionRequest = {}) =>
    request("POST", `/api/practice/questions/${questionId}/report`, okSchema, b),

  today: (): Promise<TodayResponse> => request("GET", "/api/today", todayResponseSchema),

  progress: (): Promise<ProgressResponse> => request("GET", "/api/progress", progressResponseSchema),
  resolveCalibration: (id: number, action: "accept" | "dismiss"): Promise<Calibration> =>
    request("POST", `/api/progress/calibration/${id}/${action}`, calibrationSchema, {}),

  onboardingStatus: (): Promise<OnboardingStatus> =>
    request("GET", "/api/onboarding/status", onboardingStatusSchema),
  submitSurvey: (b: SurveyRequest) =>
    request("POST", "/api/onboarding/survey", okSchema as Parser<{ ok?: boolean; skippedPlacement?: boolean }>, b),
  placementNext: (): Promise<PlacementNextResponse> =>
    request("GET", "/api/onboarding/placement/next", placementNextResponseSchema),
  placementAnswer: (b: PlacementAnswerRequest): Promise<PlacementAnswerResponse> =>
    request("POST", "/api/onboarding/placement/answer", placementAnswerResponseSchema, b),
  placementFinish: () => request("POST", "/api/onboarding/placement/finish", okSchema, {}),
  onboardingResult: (): Promise<OnboardingResult> =>
    request("GET", "/api/onboarding/result", onboardingResultSchema),
  adjustPath: (b: PathAdjustRequest): Promise<LearningPath> =>
    request("POST", "/api/onboarding/path", learningPathSchema, b),

  // Giai đoạn 10: kiểm tra Unit, kiểm tra vượt, đề thi thử.
  assessments: (): Promise<AssessmentsOverview> => request("GET", "/api/assessments", assessmentsOverviewSchema),
  startAssessment: (b: StartAssessmentRequest) =>
    request("POST", "/api/assessments/start", { parse: (d) => d as { id: number } }, b),
  assessment: (id: number): Promise<AssessmentDetail> => request("GET", `/api/assessments/${id}`, assessmentDetailSchema),
  answerAssessment: (id: number, b: AssessmentAnswerRequest): Promise<AssessmentAnswerResponse> =>
    request("POST", `/api/assessments/${id}/answer`, assessmentAnswerResponseSchema, b),
  finishAssessment: (id: number): Promise<AssessmentResult> =>
    request("POST", `/api/assessments/${id}/finish`, assessmentResultSchema, {}),
  abandonAssessment: (id: number) => request("POST", `/api/assessments/${id}/abandon`, okSchema, {}),
  dismissSkipOffer: () => request("POST", "/api/assessments/skip-offer/dismiss", okSchema, {}),
};
