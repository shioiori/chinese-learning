import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../../lib/api";

// App Android theo dõi (PLAN.md mục 9.4): tạo mã để một điện thoại khác theo dõi tình trạng bài hằng ngày của tài khoản này.

const WATCH_KEY = ["watch-code"] as const;

const dateFmt = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" });

export function WatchCodeSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: WATCH_KEY, queryFn: api.watchCode });
  // Mã vừa tạo: server chỉ giữ hash nên chỉ hiện được một lần.
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const create = useMutation({
    mutationFn: api.createWatchCode,
    onSuccess: (r) => {
      setFresh(r.code);
      setCopied(false);
      qc.setQueryData(WATCH_KEY, { exists: true, createdAt: r.createdAt });
    },
  });
  const revoke = useMutation({
    mutationFn: api.revokeWatchCode,
    onSuccess: (s) => {
      setFresh(null);
      qc.setQueryData(WATCH_KEY, s);
    },
  });
  const busy = create.isPending || revoke.isPending;
  const s = q.data;

  function copy() {
    if (!fresh) return;
    void navigator.clipboard?.writeText(fresh).then(() => setCopied(true), () => setCopied(false));
  }

  return (
    <section className="space-y-4 card p-5 sm:p-6">
      <div>
        <h2 className="font-semibold">App Android theo dõi</h2>
        <p className="text-sm text-ink-500">
          Nhận nhắc bài trên điện thoại Android (của bạn hoặc của phụ huynh) bằng app "Theo dõi học tập": app nhắc khi đến giờ
          mà bài chưa xong và báo khi làm xong. Trong app, nhập tên đăng nhập hoặc email của bạn và mã theo dõi dưới đây. Mã
          chỉ xem được tình trạng bài, không đăng nhập được.
        </p>
      </div>
      {q.isPending ? (
        <p className="text-sm text-ink-500">Đang tải…</p>
      ) : q.isError ? (
        <p className="text-sm text-son-600">{q.error.message}</p>
      ) : (
        <>
          {fresh ? (
            <div className="space-y-2 rounded-xl bg-ink-100 p-4">
              <p className="text-sm text-ink-700">Mã theo dõi mới (chỉ hiện một lần, hãy nhập vào app ngay):</p>
              <div className="flex flex-wrap items-center gap-3">
                <code className="select-all font-mono text-xl font-semibold tracking-wider">{fresh}</code>
                <button type="button" onClick={copy} className="btn btn-secondary btn-sm">
                  {copied ? "Đã chép" : "Chép mã"}
                </button>
              </div>
            </div>
          ) : s!.exists ? (
            <p className="text-sm text-green-700">
              Đã có mã theo dõi{s!.createdAt ? ` (tạo ngày ${dateFmt.format(new Date(s!.createdAt))})` : ""}. Quên mã thì tạo
              mã mới; app đang dùng mã cũ phải nhập lại.
            </p>
          ) : (
            <p className="text-sm text-ink-500">Chưa có mã theo dõi.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => create.mutate()} className="btn btn-primary btn-sm">
              {create.isPending ? "Đang tạo…" : s!.exists ? "Tạo mã mới" : "Tạo mã theo dõi"}
            </button>
            {s!.exists && (
              <button type="button" disabled={busy} onClick={() => revoke.mutate()} className="btn btn-ghost btn-sm">
                {revoke.isPending ? "Đang thu hồi…" : "Thu hồi mã"}
              </button>
            )}
          </div>
        </>
      )}
      {(create.isError || revoke.isError) && <p className="text-sm text-son-600">{(create.error ?? revoke.error)?.message}</p>}
    </section>
  );
}
