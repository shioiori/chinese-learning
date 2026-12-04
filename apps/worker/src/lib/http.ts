import type { ApiError } from "@cl/shared";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";

export function apiError(error: ApiError["error"], message?: string, fields?: Record<string, string>): ApiError {
  return { error, ...(message ? { message } : {}), ...(fields ? { fields } : {}) };
}

/** Đọc & validate body JSON. Trả về dữ liệu hoặc { error, status } để route trả thẳng. */
export async function parseBody<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<{ ok: true; data: z.output<S> } | { ok: false; body: ApiError; status: ContentfulStatusCode }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, body: apiError("validation_error", "Body không phải JSON hợp lệ"), status: 400 };
  }
  return validate(raw, schema);
}

/** Validate một giá trị bất kỳ (vd query string) theo schema Zod. */
export function validate<S extends z.ZodType>(
  raw: unknown,
  schema: S,
): { ok: true; data: z.output<S> } | { ok: false; body: ApiError; status: ContentfulStatusCode } {
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fields: Record<string, string> = {};
    for (const issue of r.error.issues) {
      const k = issue.path.join(".") || "_";
      fields[k] ??= issue.message;
    }
    return { ok: false, body: apiError("validation_error", "Dữ liệu không hợp lệ", fields), status: 400 };
  }
  return { ok: true, data: r.data };
}
