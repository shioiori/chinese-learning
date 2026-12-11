import { changePasswordRequestSchema, PASSWORD_MIN_LENGTH, updateProfileRequestSchema, type PublicUser } from "@cl/shared";
import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Field, FormError, SubmitButton } from "../components/form";
import { useLogoutAndLeave, useMe, useSetMe } from "../features/auth/auth";
import { NotificationsSection } from "../features/notifications/Notifications";
import { WatchCodeSection } from "../features/notifications/WatchCode";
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
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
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

/** Thẻ "Tài khoản": xem thông tin, bấm "Sửa" để đổi tên hiển thị / email (đổi email cần mật khẩu hiện tại). */
function AccountSection({ user }: { user: PublicUser }) {
  const logout = useLogoutAndLeave();
  const setMe = useSetMe();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ displayName: user.displayName, email: user.email, currentPassword: "" });
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: api.updateProfile,
    onSuccess: (data) => {
      setMe(data);
      setEditing(false);
    },
  });
  const serverErr = save.error instanceof ApiRequestError ? save.error : null;
  const errors = { ...serverErr?.fields, ...clientErrors };
  const emailChanged = form.email.trim().toLowerCase() !== user.email;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setClientErrors((c) => ({ ...c, [k]: "" }));
  };

  function start() {
    setForm({ displayName: user.displayName, email: user.email, currentPassword: "" });
    setClientErrors({});
    save.reset();
    setEditing(true);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const body = { ...form, currentPassword: emailChanged ? form.currentPassword : undefined };
    const r = updateProfileRequestSchema.safeParse(body);
    const errs: Record<string, string> = {};
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message;
    if (emailChanged && !form.currentPassword) errs.currentPassword = "Nhập mật khẩu hiện tại để đổi email";
    setClientErrors(errs);
    if (Object.keys(errs).length) return;
    save.reset();
    save.mutate(body);
  }

  const topError = serverErr && !Object.keys(serverErr.fields).length ? serverErr.message : null;

  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold">Tài khoản</h2>
        {!editing && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={start} className="btn btn-secondary btn-sm">
              Sửa
            </button>
            {/* Điện thoại không có menu bên trái nên để nút đăng xuất ở đây. */}
            <button type="button" onClick={logout.run} disabled={logout.pending} className="btn btn-ghost btn-sm md:hidden">
              Đăng xuất
            </button>
          </div>
        )}
      </div>
      {editing ? (
        <form onSubmit={onSubmit} className="max-w-lg space-y-4" noValidate>
          <FormError message={topError} />
          <Field
            label="Tên hiển thị"
            name="displayName"
            autoComplete="nickname"
            value={form.displayName}
            onChange={set("displayName")}
            error={errors.displayName}
          />
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={set("email")}
            error={errors.email}
            hint="Email dùng để đăng nhập (thay cho tên đăng nhập)."
          />
          {emailChanged && (
            <Field
              label="Mật khẩu hiện tại"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              value={form.currentPassword}
              onChange={set("currentPassword")}
              error={errors.currentPassword}
              hint="Cần để xác nhận đổi email."
            />
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={save.isPending} className="btn btn-primary">
              {save.isPending ? "Đang lưu…" : "Lưu"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="btn btn-secondary">
              Huỷ
            </button>
          </div>
        </form>
      ) : (
        <>
          {save.isSuccess && (
            <p role="status" className="mb-3 rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
              Đã lưu thông tin tài khoản.
            </p>
          )}
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-2 gap-y-2 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
            <dt className="text-ink-500">Tên hiển thị</dt>
            <dd>{user.displayName}</dd>
            <dt className="text-ink-500">Tên đăng nhập</dt>
            <dd>{user.username}</dd>
            <dt className="text-ink-500">Email</dt>
            <dd className="break-all">{user.email}</dd>
            <dt className="text-ink-500">Thông báo</dt>
            <dd>{user.notificationsEnabled ? "Đang bật" : <span className="text-ink-400">Chưa bật</span>}</dd>
          </dl>
        </>
      )}
    </section>
  );
}

function LearningPathSection() {
  const status = useOnboardingStatus();
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="mb-3 font-semibold">Chỉnh lộ trình</h2>
      {status.isPending ? (
        <p className="text-sm text-ink-500">Đang tải…</p>
      ) : isOnboarded(status.data) ? (
        <AdjustPathForm />
      ) : (
        <p className="text-sm text-ink-500">
          Chưa có lộ trình.{" "}
          <Link to="/onboarding" className="text-son-700 underline underline-offset-2">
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
      <h1 className="text-2xl font-semibold">Cài đặt</h1>

      <AccountSection user={user} />

      <LearningPathSection />

      <NotificationsSection />

      <WatchCodeSection />

      <section className="card p-5 sm:p-6">
        <h2 className="mb-3 font-semibold">Đổi mật khẩu</h2>
        <div className="max-w-lg">
          <ChangePasswordForm />
        </div>
      </section>
    </div>
  );
}
