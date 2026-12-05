import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { NotificationStatus, NotifyIssue, PushDevice } from "@cl/shared";
import { api } from "../../lib/api";
import { ME_KEY } from "../auth/auth";
import {
  currentEndpoint,
  permission,
  pushBlocker,
  subscribeThisDevice,
  unsubscribeThisDevice,
  type PushBlocker,
} from "./push";

// Giai đoạn 9: thông báo đẩy qua Web Push, bật trên từng thiết bị (PLAN.md mục 9).

export const NOTIFICATIONS_KEY = ["notifications"] as const;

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
    <div role="alert" className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-medium">
        Gửi thông báo không thành công{" "}
        <span className="font-normal opacity-70">({timeFmt.format(new Date(issue.at))})</span>
      </p>
      {issue.error && <p className="break-words opacity-80">{issue.error}</p>}
      {withLink && (
        <Link to="/settings" className="inline-block text-son-700 underline underline-offset-2">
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
        className="mt-1 h-4 w-4 accent-son-600"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-ink-500">{hint}</span>
      </span>
    </label>
  );
}

const btn = "rounded-lg border border-ink-300 px-3 py-1.5 text-sm hover:bg-ink-100 disabled:opacity-50";
const primaryBtn = "rounded-lg bg-son-600 px-4 py-2 text-sm font-medium text-white hover:bg-son-700 disabled:opacity-50";

const BLOCKER_TEXT: Record<Exclude<PushBlocker, null>, string> = {
  dev: "Thông báo chỉ chạy trên bản build (trang chính thức hoặc wrangler dev), không chạy trên dev server Vite.",
  unsupported: "Trình duyệt này không hỗ trợ thông báo đẩy. Trên điện thoại Android hãy mở trang bằng Chrome.",
  "ios-install":
    "Trên iPhone / iPad, thông báo chỉ chạy khi đã cài app: bấm nút Chia sẻ → “Thêm vào màn hình chính”, rồi mở app từ màn hình chính và bật ở đây.",
};

function DeviceList({
  devices,
  thisEndpoint,
  busy,
  onRemove,
}: {
  devices: PushDevice[];
  thisEndpoint: string | null;
  busy: boolean;
  onRemove: (d: PushDevice) => void;
}) {
  return (
    <ul className="divide-y divide-ink-200 rounded-xl border border-ink-200 text-sm">
      {devices.map((d) => {
        const mine = d.endpoint === thisEndpoint;
        return (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <div className="min-w-0">
              <p className="font-medium">
                {d.label ?? "Thiết bị"}
                {mine && <span className="ml-2 rounded bg-son-50 px-1.5 py-0.5 text-xs text-son-700">thiết bị này</span>}
              </p>
              <p className="text-xs text-ink-500">
                Bật {timeFmt.format(new Date(d.createdAt))}
                {d.lastSuccessAt && ` · nhận tin gần nhất ${timeFmt.format(new Date(d.lastSuccessAt))}`}
              </p>
              {d.lastError && <p className="break-words text-xs text-son-600">Lỗi gửi: {d.lastError}</p>}
            </div>
            <button type="button" disabled={busy} className={btn} onClick={() => onRemove(d)}>
              {mine ? "Tắt trên máy này" : "Gỡ"}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function NotificationsSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: NOTIFICATIONS_KEY, queryFn: api.notificationStatus });
  const blocker = pushBlocker();
  // Endpoint push của trình duyệt đang dùng, để biết máy này đã bật chưa.
  const [thisEndpoint, setThisEndpoint] = useState<string | null>(null);
  useEffect(() => {
    void currentEndpoint().then(setThisEndpoint, () => setThisEndpoint(null));
  }, []);

  const onStatus = (s: NotificationStatus) => {
    qc.setQueryData(NOTIFICATIONS_KEY, s);
    void qc.invalidateQueries({ queryKey: ME_KEY });
  };
  const enable = useMutation({
    mutationFn: async (publicKey: string) => {
      const sub = await subscribeThisDevice(publicKey);
      const s = await api.subscribePush(sub);
      setThisEndpoint(sub.endpoint);
      return s;
    },
    onSuccess: onStatus,
  });
  const remove = useMutation({
    mutationFn: async (d: PushDevice) => {
      if (d.endpoint === thisEndpoint) {
        await unsubscribeThisDevice();
        setThisEndpoint(null);
      }
      return api.unsubscribePush({ id: d.id });
    },
    onSuccess: onStatus,
  });
  const settings = useMutation({ mutationFn: api.notificationSettings, onSuccess: onStatus });
  const test = useMutation({
    mutationFn: api.testNotification,
    // Gửi thử không ghi log, nhưng làm mới để cập nhật lỗi / lần nhận tin của từng thiết bị.
    onSettled: () => qc.invalidateQueries({ queryKey: NOTIFICATIONS_KEY }),
  });
  const busy = enable.isPending || remove.isPending;

  const s = q.data;
  const thisOn = !!s && !!thisEndpoint && s.devices.some((d) => d.endpoint === thisEndpoint);
  const denied = permission() === "denied";

  return (
    <section className="space-y-4 card p-5 sm:p-6">
      <div>
        <h2 className="font-semibold">Thông báo trên điện thoại</h2>
        <p className="text-sm text-ink-500">
          Nhắc bài lúc 20:00 nếu bài hôm nay chưa xong, và báo kết quả khi làm xong bài. Bật trên từng thiết bị muốn nhận
          tin: mở trang này trên điện thoại rồi bấm “Bật thông báo trên thiết bị này”.
        </p>
      </div>
      {q.isPending ? (
        <p className="text-sm text-ink-500">Đang tải…</p>
      ) : q.isError ? (
        <p className="text-sm text-son-600">{q.error.message}</p>
      ) : (
        <>
          {s!.issue && <NotifyIssueNotice issue={s!.issue} />}

          {blocker ? (
            <p className="rounded-xl bg-ink-100 p-3 text-sm text-ink-700">{BLOCKER_TEXT[blocker]}</p>
          ) : !s!.publicKey ? (
            <p className="rounded-xl bg-ink-100 p-3 text-sm text-ink-700">
              Server chưa cấu hình khoá Web Push (VAPID), chưa bật được thông báo.
            </p>
          ) : thisOn ? (
            <p className="text-sm text-green-700">Thiết bị này đang nhận thông báo.</p>
          ) : (
            <div className="space-y-2">
              <button type="button" disabled={busy} onClick={() => enable.mutate(s!.publicKey!)} className={primaryBtn}>
                {enable.isPending ? "Đang bật…" : "Bật thông báo trên thiết bị này"}
              </button>
              {denied && (
                <p className="text-xs text-son-600">
                  Trình duyệt đang chặn thông báo của trang này: mở cài đặt trang (biểu tượng ổ khoá cạnh địa chỉ) để cho
                  phép trước.
                </p>
              )}
            </div>
          )}

          {s!.devices.length > 0 && (
            <>
              <div className="space-y-2">
                <p className="text-sm font-medium">Thiết bị đang nhận thông báo</p>
                <DeviceList devices={s!.devices} thisEndpoint={thisEndpoint} busy={busy} onRemove={(d) => remove.mutate(d)} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={test.isPending} onClick={() => test.mutate()} className={primaryBtn}>
                  {test.isPending ? "Đang gửi…" : "Gửi tin thử"}
                </button>
                {test.isSuccess && <span className="text-sm text-green-700">Đã gửi tới các thiết bị, kiểm tra điện thoại.</span>}
                {test.isError && <span className="text-sm text-son-600">{test.error.message}</span>}
              </div>

              <div className="space-y-3 border-t border-ink-200 pt-4">
                <Toggle
                  label="Nhắc bài lúc 20:00"
                  hint="Chỉ gửi khi bài hôm nay còn câu chưa làm."
                  checked={s!.notifyReminder}
                  disabled={settings.isPending}
                  onChange={(v) => settings.mutate({ notifyReminder: v })}
                />
                <Toggle
                  label="Báo kết quả khi làm xong bài"
                  hint="Số câu đúng, số từ mới và chuỗi ngày học."
                  checked={s!.notifyCompleted}
                  disabled={settings.isPending}
                  onChange={(v) => settings.mutate({ notifyCompleted: v })}
                />
                {settings.isError && <p className="text-sm text-son-600">{settings.error.message}</p>}
              </div>
            </>
          )}
        </>
      )}
      {(enable.isError || remove.isError) && (
        <p className="text-sm text-son-600">{(enable.error ?? remove.error)?.message}</p>
      )}
    </section>
  );
}
