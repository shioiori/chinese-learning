import { ConsoleNotifier } from "./console";
import { NtfyApi, NtfyNotifier } from "./ntfy";
import type { Notifier } from "./types";

export * from "./types";
export { ConsoleNotifier } from "./console";
export { NtfyApi, NtfyNotifier } from "./ntfy";

export const DEFAULT_NTFY_SERVER = "https://ntfy.sh";

type NotifyEnv = Env & { NTFY_SERVER?: string; NTFY_TOKEN?: string; APP_URL?: string };

/** Server ntfy (mặc định ntfy.sh công cộng). */
export function ntfyServer(env: Env): string {
  const v = String((env as NotifyEnv).NTFY_SERVER ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(v) ? v : DEFAULT_NTFY_SERVER;
}

/** NOTIFIER=ntfy → đẩy thật tới server ntfy; giá trị khác (vd console) chỉ ghi log. */
export function notifierFromEnv(env: Env): Notifier {
  const e = env as NotifyEnv;
  if (String(e.NOTIFIER).toLowerCase() === "ntfy") return new NtfyNotifier(env.DB, new NtfyApi(ntfyServer(env), e.NTFY_TOKEN || null));
  return new ConsoleNotifier(env.DB);
}

/** URL gốc của web (cho nút / bấm vào tin). Để trống thì tin không có link. */
export function appUrl(env: Env): string | null {
  const v = String((env as NotifyEnv).APP_URL ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(v) ? v : null;
}
