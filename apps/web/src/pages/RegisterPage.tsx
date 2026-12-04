import { PASSWORD_MIN_LENGTH, registerRequestSchema, USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, type RegisterRequest } from "@cl/shared";
import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Card, Field, FormError, SubmitButton } from "../components/form";
import { useAuthConfig, useSetMe } from "../features/auth/auth";
import { api, ApiRequestError } from "../lib/api";

type Form = RegisterRequest & { confirm: string };

export function RegisterPage() {
  const config = useAuthConfig();
  const [form, setForm] = useState<Form>({ displayName: "", username: "", email: "", password: "", confirm: "" });
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const setMe = useSetMe();
  const navigate = useNavigate();

  const register = useMutation({
    mutationFn: api.register,
    onSuccess: (data) => {
      setMe(data);
      navigate("/", { replace: true });
    },
  });
  const serverErr = register.error instanceof ApiRequestError ? register.error : null;
  const errors = { ...serverErr?.fields, ...clientErrors };

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setClientErrors((c) => ({ ...c, [k]: "" }));
  };

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const { confirm, ...body } = form;
    // Kiểm tra trước bằng chính schema của server để báo lỗi ngay.
    const r = registerRequestSchema.safeParse(body);
    const errs: Record<string, string> = {};
    if (!r.success) for (const i of r.error.issues) errs[String(i.path[0])] ??= i.message;
    if (confirm !== form.password) errs.confirm = "Mật khẩu nhập lại không khớp";
    setClientErrors(errs);
    if (Object.keys(errs).length) return;
    register.reset();
    register.mutate(body);
  }

  if (config.isPending) return <p className="text-stone-500">Đang tải…</p>;
  if (!config.data?.allowSignup) {
    return (
      <Card title="Đăng ký">
        <p className="text-stone-600">Đăng ký tài khoản mới hiện đang bị khoá.</p>
        <Link to="/login" className="mt-4 inline-block font-medium text-red-600 hover:underline">
          ← Về trang đăng nhập
        </Link>
      </Card>
    );
  }

  const topError = serverErr && !Object.keys(serverErr.fields).length ? serverErr.message : null;

  return (
    <Card title="Tạo tài khoản">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormError message={topError ?? (register.error && !serverErr ? "Có lỗi xảy ra" : null)} />
        <Field label="Tên hiển thị" name="displayName" autoComplete="nickname" value={form.displayName} onChange={set("displayName")} error={errors.displayName} />
        <Field
          label="Tên đăng nhập"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={form.username}
          onChange={set("username")}
          error={errors.username}
          hint={`${USERNAME_MIN_LENGTH}–${USERNAME_MAX_LENGTH} ký tự: chữ a-z, số, dấu _ hoặc . và bắt đầu bằng chữ cái.`}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={set("email")}
          error={errors.email}
        />
        <Field
          label="Mật khẩu"
          name="password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set("password")}
          error={errors.password}
          hint={`Tối thiểu ${PASSWORD_MIN_LENGTH} ký tự.`}
        />
        <Field
          label="Nhập lại mật khẩu"
          name="confirm"
          type="password"
          autoComplete="new-password"
          value={form.confirm}
          onChange={set("confirm")}
          error={errors.confirm}
        />
        <SubmitButton pending={register.isPending}>Đăng ký</SubmitButton>
      </form>
      <p className="mt-4 text-center text-sm text-stone-600">
        Đã có tài khoản?{" "}
        <Link to="/login" className="font-medium text-red-600 hover:underline">
          Đăng nhập
        </Link>
      </p>
    </Card>
  );
}
