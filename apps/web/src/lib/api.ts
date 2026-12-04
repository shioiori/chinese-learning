import {
  apiErrorSchema,
  attemptResponseSchema,
  authConfigResponseSchema,
  healthResponseSchema,
  meResponseSchema,
  practiceResponseSchema,
  type AttemptRequest,
  type AttemptResponse,
  type AuthConfigResponse,
  type ChangePasswordRequest,
  type HealthResponse,
  type LoginRequest,
  type MeResponse,
  type PracticeQuery,
  type PracticeResponse,
  type RegisterRequest,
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
  internal_error: "Lỗi máy chủ, vui lòng thử lại",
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
  practice: (q: PracticeQuery): Promise<PracticeResponse> => {
    const params = new URLSearchParams({ type: q.type, level: String(q.level ?? 1), limit: String(q.limit ?? 10) });
    return request("GET", `/api/practice?${params}`, practiceResponseSchema);
  },
  attempt: (b: AttemptRequest): Promise<AttemptResponse> =>
    request("POST", "/api/practice/attempts", attemptResponseSchema, b),
};
