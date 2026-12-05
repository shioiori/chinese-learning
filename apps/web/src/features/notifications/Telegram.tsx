import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { TelegramIssue, TelegramLinkResponse, TelegramStatus } from "@cl/shared";
import { api } from "../../lib/api";
import { ME_KEY } from "../auth/auth";

// Giai đoạn 9: liên kết Telegram bot + công tắc thông báo (PLAN.md mục 9).

export const TELEGRAM_KEY = ["telegram"] as const;

const timeFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
});

/** Báo sự cố gửi tin (bị chặn / gửi lỗi). Dùng ở Dashboard và Cài đặt. */
export function TelegramIssueNotice({ issue, withLink }: { issue: TelegramIssue; withLink?: boolean }) {
  return (
    <div role="alert" className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-medium">
        {issue.kind === "blocked"
          ? "Bot Telegram đã bị chặn nên tài khoản đã được ngắt kết nối"
          : "Gửi tin Telegram không thành công"}{" "}
        <span className="font-normal opacity-70">({timeFmt.format(new Date(issue.at))})</span>
      </p>
      {issue.kind === "blocked" ? (
        <p>Bỏ chặn bot trong Telegram rồi kết nối lại để tiếp tục nhận nhắc bài.</p>
      ) : (
        issue.error && <p className="break-words opacity-80">{issue.error}</p>
      )}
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

export function TelegramSection() {
  const qc = useQueryClient();
  const [link, setLink] = useState<TelegramLinkResponse | null>(null);
  const q = useQuery({
    queryKey: TELEGRAM_KEY,
    queryFn: api.telegramStatus,
    // Đang chờ người dùng bấm Start trong Telegram: hỏi lại mỗi 3 giây cho tới khi kết nối xong hoặc mã hết hạn.
    refetchInterval: (query) =>
      link && !query.state.data?.linked && Date.parse(link.expiresAt) > Date.now() ? 3000 : false,
  });
  const linked = q.data?.linked ?? false;
  useEffect(() => {
    // Vừa kết nối xong (người dùng bấm Start trong Telegram): bỏ link, cập nhật thông tin tài khoản.
    if (link && linked) {
      setLink(null);
      void qc.invalidateQueries({ queryKey: ME_KEY });
    }
  }, [link, linked, qc]);

  const onStatus = (s: TelegramStatus) => {
    qc.setQueryData(TELEGRAM_KEY, s);
    void qc.invalidateQueries({ queryKey: ME_KEY });
  };
  const create = useMutation({ mutationFn: api.telegramLink, onSuccess: setLink });
  const unlink = useMutation({ mutationFn: api.telegramUnlink, onSuccess: onStatus });
  const settings = useMutation({ mutationFn: api.telegramSettings, onSuccess: onStatus });

  return (
    <section className="max-w-xl space-y-4 rounded-lg border border-stone-200 bg-white p-6">
      <div>
        <h2 className="font-semibold">Thông báo Telegram</h2>
        <p className="text-sm text-stone-500">Nhắc bài lúc 20:00 nếu bài hôm nay chưa xong, và gửi kết quả khi làm xong bài.</p>
      </div>
      {q.isPending ? (
        <p className="text-sm text-stone-500">Đang tải…</p>
      ) : q.isError ? (
        <p className="text-sm text-red-600">{q.error.message}</p>
      ) : (
        <>
          {q.data.issue && <TelegramIssueNotice issue={q.data.issue} />}
          {linked ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="rounded bg-green-100 px-2 py-1 text-sm text-green-800">✓ Đã kết nối</span>
              <button
                type="button"
                disabled={unlink.isPending}
                onClick={() => unlink.mutate()}
                className="rounded-md border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-100 disabled:opacity-50"
              >
                {unlink.isPending ? "Đang ngắt…" : "Ngắt kết nối"}
              </button>
            </div>
          ) : !q.data.botConfigured ? (
            <p className="rounded-md bg-stone-100 px-3 py-2 text-sm text-stone-600">
              Chưa cấu hình bot Telegram (biến <code>TELEGRAM_BOT_USERNAME</code>), nên chưa kết nối được.
            </p>
          ) : link && Date.parse(link.expiresAt) > Date.now() ? (
            <div className="space-y-2 text-sm">
              <a
                href={link.url}
                target="_blank"
                rel="noreferrer"
                className="inline-block rounded-md bg-sky-600 px-4 py-2 font-medium text-white hover:bg-sky-700"
              >
                Mở Telegram và bấm Start
              </a>
              <p className="text-stone-500">
                Link dùng một lần, hết hạn lúc {timeFmt.format(new Date(link.expiresAt))}. Trang này tự cập nhật khi kết nối xong.
              </p>
            </div>
          ) : (
            <button
              type="button"
              disabled={create.isPending}
              onClick={() => create.mutate()}
              className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {create.isPending ? "Đang tạo link…" : "Kết nối Telegram"}
            </button>
          )}
          {create.isError && <p className="text-sm text-red-600">{create.error.message}</p>}
          {unlink.isError && <p className="text-sm text-red-600">{unlink.error.message}</p>}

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
        </>
      )}
    </section>
  );
}
