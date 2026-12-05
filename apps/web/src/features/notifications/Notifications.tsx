import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import type { NotificationStatus, NotifyIssue } from "@cl/shared";
import { api } from "../../lib/api";
import { ME_KEY } from "../auth/auth";

// Giai đoạn 9: thông báo đẩy qua app ntfy trên điện thoại Android (PLAN.md mục 9).

export const NOTIFICATIONS_KEY = ["notifications"] as const;
const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=io.heckel.ntfy";
const FDROID_URL = "https://f-droid.org/packages/io.heckel.ntfy/";

const timeFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
});

/** Báo lần gửi thông báo gần nhất bị lỗi. Dùng ở Dashboard và Cài đặt. */
export function NotifyIssueNotice({ issue, withLink }: { issue: NotifyIssue; withLink?: boolean }) {
  return (
    <div role="alert" className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-medium">
        Gửi thông báo không thành công{" "}
        <span className="font-normal opacity-70">({timeFmt.format(new Date(issue.at))})</span>
      </p>
      {issue.error && <p className="break-words opacity-80">{issue.error}</p>}
      {withLink && (
        <Link to="/settings" className="inline-block text-red-700 underline underline-offset-2">
          Mở Cài đặt thông báo
        </Link>
      )}
    </div>
  );
}

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 accent-red-600"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-stone-500">{hint}</span>
      </span>
    </label>
  );
}

const btn = "rounded-md border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-100 disabled:opacity-50";
const primaryBtn = "rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50";

function Subscribe({ s }: { s: NotificationStatus }) {
  const [copied, setCopied] = useState(false);
  const isDefaultServer = s.server === "https://ntfy.sh";
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm">
      <li>
        Trên điện thoại, cài app <b>ntfy</b> (miễn phí) từ{" "}
        <a href={PLAY_STORE_URL} target="_blank" rel="noreferrer" className="text-red-700 underline underline-offset-2">
          Google Play
        </a>{" "}
        hoặc{" "}
        <a href={FDROID_URL} target="_blank" rel="noreferrer" className="text-red-700 underline underline-offset-2">
          F-Droid
        </a>
        .
      </li>
      <li className="space-y-2">
        <span>Đăng ký nhận tin của topic riêng của bạn:</span>
        <div className="flex flex-wrap items-center gap-2">
          {s.appLink && (
            <a href={s.appLink} className="rounded-md bg-sky-600 px-3 py-1.5 font-medium text-white hover:bg-sky-700">
              Mở trong app ntfy
            </a>
          )}
          <span className="text-stone-500">hoặc trong app bấm + rồi nhập topic</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-stone-100 px-2 py-1 font-mono text-sm">{s.topic}</code>
          <button
            type="button"
            className={btn}
            onClick={() => {
              void navigator.clipboard?.writeText(s.topic ?? "").then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              });
            }}
          >
            {copied ? "Đã chép" : "Sao chép"}
          </button>
        </div>
        {!isDefaultServer && (
          <p className="text-stone-500">
            Server: <code>{s.server}</code> (trong app chọn "Use another server").
          </p>
        )}
        <p className="text-xs text-stone-500">
          Nút "Mở trong app ntfy" chỉ chạy khi mở trang này trên chính điện thoại đã cài app.
        </p>
      </li>
      <li>Bấm "Gửi tin thử" bên dưới và kiểm tra điện thoại.</li>
    </ol>
  );
}

export function NotificationsSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: NOTIFICATIONS_KEY, queryFn: api.notificationStatus });
  const onStatus = (s: NotificationStatus) => {
    qc.setQueryData(NOTIFICATIONS_KEY, s);
    void qc.invalidateQueries({ queryKey: ME_KEY });
  };
  const enable = useMutation({ mutationFn: api.enableNotifications, onSuccess: onStatus });
  const disable = useMutation({ mutationFn: api.disableNotifications, onSuccess: onStatus });
  const settings = useMutation({ mutationFn: api.notificationSettings, onSuccess: onStatus });
  const test = useMutation({
    mutationFn: api.testNotification,
    // Gửi thử thành công/thất bại không ghi log, nhưng làm mới để ẩn/hiện cảnh báo nếu có.
    onSettled: () => qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
  const busy = enable.isPending || disable.isPending;

  return (
    <section className="max-w-xl space-y-4 rounded-lg border border-stone-200 bg-white p-6">
      <div>
        <h2 className="font-semibold">Thông báo trên điện thoại</h2>
        <p className="text-sm text-stone-500">
          Nhắc bài lúc 20:00 nếu bài hôm nay chưa xong, và báo kết quả khi làm xong bài. Gửi qua app ntfy, không cần tạo
          tài khoản.
        </p>
      </div>
      {q.isPending ? (
        <p className="text-sm text-stone-500">Đang tải…</p>
      ) : q.isError ? (
        <p className="text-sm text-red-600">{q.error.message}</p>
      ) : !q.data.enabled ? (
        <button type="button" disabled={busy} onClick={() => enable.mutate({})} className={primaryBtn}>
          {enable.isPending ? "Đang bật…" : "Bật thông báo"}
        </button>
      ) : (
        <>
          {q.data.issue && <NotifyIssueNotice issue={q.data.issue} />}
          <Subscribe s={q.data} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={test.isPending} onClick={() => test.mutate()} className={primaryBtn}>
              {test.isPending ? "Đang gửi…" : "Gửi tin thử"}
            </button>
            {test.isSuccess && <span className="text-sm text-green-700">Đã gửi, kiểm tra điện thoại.</span>}
            {test.isError && <span className="text-sm text-red-600">{test.error.message}</span>}
          </div>

          <div className="space-y-3 border-t border-stone-200 pt-4">
            <Toggle
              label="Nhắc bài lúc 20:00"
              hint="Chỉ gửi khi bài hôm nay còn câu chưa làm."
              checked={q.data.notifyReminder}
              disabled={settings.isPending}
              onChange={(v) => settings.mutate({ notifyReminder: v })}
            />
            <Toggle
              label="Báo kết quả khi làm xong bài"
              hint="Số câu đúng, số từ mới và chuỗi ngày học."
              checked={q.data.notifyCompleted}
              disabled={settings.isPending}
              onChange={(v) => settings.mutate({ notifyCompleted: v })}
            />
            {settings.isError && <p className="text-sm text-red-600">{settings.error.message}</p>}
          </div>

          <div className="space-y-2 border-t border-stone-200 pt-4 text-sm">
            <p className="text-xs text-stone-500">
              Ai biết topic đều đọc được thông báo của bạn. Đừng chia sẻ topic; nếu lỡ lộ thì tạo topic mới rồi đăng ký lại
              trong app.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                className={btn}
                onClick={() => {
                  if (window.confirm("Tạo topic mới? Topic cũ sẽ ngừng nhận tin, bạn phải đăng ký lại trong app ntfy.")) {
                    enable.mutate({ rotate: true });
                  }
                }}
              >
                Tạo topic mới
              </button>
              <button type="button" disabled={busy} className={btn} onClick={() => disable.mutate()}>
                {disable.isPending ? "Đang tắt…" : "Tắt thông báo"}
              </button>
            </div>
          </div>
        </>
      )}
      {(enable.isError || disable.isError) && (
        <p className="text-sm text-red-600">{(enable.error ?? disable.error)?.message}</p>
      )}
    </section>
  );
}
