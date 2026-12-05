import { Link, useLocation } from "react-router";

// Trang xem nội dung một thông báo đẩy (PLAN.md mục 9), không cần đăng nhập.
// Service worker (public/sw.js) mở /notice#<JSON đã encodeURIComponent>: { t: tiêu đề, b: nội dung, u: đường dẫn, at: ms }.
// Phần sau # không gửi lên server, nên trang không lưu và không lộ dữ liệu; mở lại thì chỉ đọc từ địa chỉ.

export type Notice = { title: string; body: string; path: string | null; at: number | null };

const MAX_LEN = 2000;
const timeFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** Đọc nội dung từ hash; sai định dạng thì null. Đường dẫn chỉ nhận trang trong app ("/…", không phải "//…"). */
export function parseNotice(hash: string): Notice | null {
  const raw = hash.replace(/^#/, "");
  if (!raw) return null;
  try {
    const d = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" ? v.slice(0, MAX_LEN) : "");
    const title = str(d.t);
    const body = str(d.b);
    if (!title && !body) return null;
    const u = str(d.u);
    const path = u.startsWith("/") && !u.startsWith("//") ? u : null;
    const at = typeof d.at === "number" && Number.isFinite(d.at) ? d.at : null;
    return { title, body, path, at };
  } catch {
    return null;
  }
}

export function NoticePage() {
  const notice = parseNotice(useLocation().hash);
  if (!notice) {
    return (
      <section className="card space-y-3 p-6">
        <h1 className="text-xl font-semibold">Không có nội dung thông báo</h1>
        <p className="text-sm text-ink-500">Liên kết này không chứa thông báo nào, hoặc đã bị cắt mất.</p>
        <Link to="/" className="inline-block text-son-700 underline underline-offset-2">
          Về trang chính
        </Link>
      </section>
    );
  }
  return (
    <article className="card space-y-4 p-6">
      <header className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Thông báo</p>
        <h1 className="text-xl font-semibold">{notice.title || "Thông báo"}</h1>
        {notice.at !== null && <p className="text-xs text-ink-500">{timeFmt.format(new Date(notice.at))}</p>}
      </header>
      {notice.body && <p className="whitespace-pre-line text-base leading-relaxed">{notice.body}</p>}
      <div className="flex flex-wrap gap-2 border-t border-ink-200 pt-4">
        {notice.path && (
          <Link
            to={notice.path}
            className="rounded-lg bg-son-600 px-4 py-2 text-sm font-medium text-white hover:bg-son-700"
          >
            Mở trong app
          </Link>
        )}
        {notice.path !== "/" && (
          <Link to="/" className="rounded-lg border border-ink-300 px-4 py-2 text-sm hover:bg-ink-100">
            Về trang chính
          </Link>
        )}
      </div>
    </article>
  );
}
