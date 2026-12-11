import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { IconMegaphone } from "../../components/icons";
import { api } from "../../lib/api";

export const ANNOUNCEMENTS_KEY = ["announcements"] as const;

/**
 * Thông báo admin gửi (PLAN.md mục 16): hộp nổi giữa màn hình mỗi khi người học mở web (đã đăng nhập),
 * lần lượt từng tin (cũ trước), tới khi bấm "Đã biết và không hiện lại".
 */
export function AnnouncementModal() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ANNOUNCEMENTS_KEY, queryFn: api.announcements, staleTime: 60_000 });
  const dismiss = useMutation({
    mutationFn: api.dismissAnnouncement,
    onSuccess: (_d, id) => {
      qc.setQueryData(ANNOUNCEMENTS_KEY, (old: typeof q.data) =>
        old ? { announcements: old.announcements.filter((a) => a.id !== id) } : old,
      );
    },
  });
  const btn = useRef<HTMLButtonElement>(null);
  const list = q.data?.announcements ?? [];
  const a = list[0];

  useEffect(() => {
    if (a) btn.current?.focus();
  }, [a?.id]);

  if (!a) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/40 p-4" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-title"
        className="card flex max-h-[85dvh] w-full max-w-md flex-col p-5 shadow-xl sm:p-6"
      >
        <div className="mb-3 flex items-center gap-2 text-son-700">
          <IconMegaphone className="text-xl" />
          <span className="text-sm font-medium">Thông báo</span>
          {list.length > 1 && <span className="ml-auto text-xs text-ink-500">1 / {list.length}</span>}
        </div>
        <h2 id="announcement-title" className="mb-2 text-lg font-semibold">
          {a.title}
        </h2>
        <p className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words text-ink-700">{a.body}</p>
        <p className="mt-3 text-xs text-ink-500">{new Date(a.createdAt).toLocaleString("vi-VN")}</p>
        {dismiss.isError && <p className="mt-2 text-sm text-son-700">{dismiss.error.message}</p>}
        <button
          ref={btn}
          type="button"
          className="btn btn-primary mt-4 w-full"
          disabled={dismiss.isPending}
          onClick={() => dismiss.mutate(a.id)}
        >
          {dismiss.isPending ? "Đang lưu…" : "Đã biết và không hiện lại"}
        </button>
      </div>
    </div>
  );
}
