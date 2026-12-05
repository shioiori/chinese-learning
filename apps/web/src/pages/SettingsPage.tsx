import { changePasswordRequestSchema, PASSWORD_MIN_LENGTH } from "@cl/shared";
import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Field, FormError, SubmitButton } from "../components/form";
import { useMe } from "../features/auth/auth";
import { NotificationsSection } from "../features/notifications/Notifications";
import { AdjustPathForm } from "../features/onboarding/AdjustPathForm";
import { isOnboarded, useOnboardingStatus } from "../features/onboarding/onboarding";
import { api, ApiRequestError } from "../lib/api";

function ChangePasswordForm() {
  const [form, setForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const change = useMutation({
    mutationFn: api.changePassword,
    onSuccess: () => setForm({ currentPassword: "", newPassword: "", confirm: "" }),
  });
  const serverErr = change.error instanceof ApiRequestError ? change.error : null;
  const errors = { ...serverErr?.fields, ...clientErrors };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setClientErrors((c) => ({ ...c, [k]: "" }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const { confirm, ...body } = form;
    const r = changePasswordRequestSchema.safeParse(body);
    const errs: Record<string, string> = {};
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message;
    if (confirm !== form.newPassword) errs.confirm = "Mật khẩu nhập lại không khớp";
    setClientErrors(errs);
    if (Object.keys(errs).length) return;
    change.reset();
    change.mutate(body);
  }

  const topError = serverErr && !Object.keys(serverErr.fields).length ? serverErr.message : null;

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormError message={topError} />
      {change.isSuccess && (
        <p role="status" className="rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
          Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.
        </p>
      )}
      <Field
        label="Mật khẩu hiện tại"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        value={form.currentPassword}
        onChange={set("currentPassword")}
        error={errors.currentPassword}
      />
      <Field
        label="Mật khẩu mới"
        name="newPassword"
        type="password"
        autoComplete="new-password"
        value={form.newPassword}
        onChange={set("newPassword")}
        error={errors.newPassword}
        hint={`Tối thiểu ${PASSWORD_MIN_LENGTH} ký tự.`}
      />
      <Field
        label="Nhập lại mật khẩu mới"
        name="confirm"
        type="password"
        autoComplete="new-password"
        value={form.confirm}
        onChange={set("confirm")}
        error={errors.confirm}
      />
      <SubmitButton pending={change.isPending}>Đổi mật khẩu</SubmitButton>
    </form>
  );
}

function LearningPathSection() {
  const status = useOnboardingStatus();
  return (
    <section className="max-w-xl rounded-lg border border-stone-200 bg-white p-6">
      <h2 className="mb-3 font-semibold">Chỉnh lộ trình</h2>
      {status.isPending ? (
        <p className="text-sm text-stone-500">Đang tải…</p>
      ) : isOnboarded(status.data) ? (
        <AdjustPathForm />
      ) : (
        <p className="text-sm text-stone-500">
          Chưa có lộ trình.{" "}
          <Link to="/onboarding" className="text-red-700 underline underline-offset-2">
            Làm khảo sát trình độ
          </Link>{" "}
          để dựng lộ trình trước.
        </p>
      )}
    </section>
  );
}

export function SettingsPage() {
  const user = useMe().data;
  if (!user) return null;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Cài đặt</h1>

      <section className="rounded-lg border border-stone-200 bg-white p-6">
        <h2 className="mb-3 font-semibold">Tài khoản</h2>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-2 text-sm">
          <dt className="text-stone-500">Tên hiển thị</dt>
          <dd>{user.displayName}</dd>
          <dt className="text-stone-500">Tên đăng nhập</dt>
          <dd>{user.username}</dd>
          <dt className="text-stone-500">Email</dt>
          <dd>{user.email}</dd>
          <dt className="text-stone-500">Thông báo</dt>
          <dd>{user.notificationsEnabled ? "Đang bật (ntfy)" : <span className="text-stone-400">Chưa bật</span>}</dd>
        </dl>
      </section>

      <LearningPathSection />

      <NotificationsSection />

      <section className="max-w-md rounded-lg border border-stone-200 bg-white p-6">
        <h2 className="mb-3 font-semibold">Đổi mật khẩu</h2>
        <ChangePasswordForm />
      </section>
    </div>
  );
}
