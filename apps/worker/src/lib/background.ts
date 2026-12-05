import type { Context } from "hono";

/**
 * Chạy việc phụ sau khi đã trả response (ctx.waitUntil). Lỗi chỉ ghi log, không làm hỏng request.
 * Không có ExecutionContext (vd test gọi app.request) thì chờ xong tại chỗ — caller nên `await`.
 */
export async function runInBackground(c: Context, task: Promise<unknown>): Promise<void> {
  const safe = task.then(
    () => undefined,
    (err) => console.error("[background] lỗi", err),
  );
  let ctx: ExecutionContext | undefined;
  try {
    ctx = c.executionCtx as ExecutionContext;
  } catch {
    ctx = undefined;
  }
  if (ctx) ctx.waitUntil(safe);
  else await safe;
}
