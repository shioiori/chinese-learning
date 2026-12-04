import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Card, Field, FormError, SubmitButton } from "../components/form";
import { useAuthConfig, useSetMe } from "../features/auth/auth";
import { api, ApiRequestError } from "../lib/api";

export function LoginPage() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const setMe = useSetMe();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const config = useAuthConfig();

  const login = useMutation({
    mutationFn: api.login,
    onSuccess: (data) => {
      setMe(data);
      navigate(from, { replace: true });
    },
  });
  const err = login.error instanceof ApiRequestError ? login.error : null;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    login.mutate({ identifier, password });
  }

  return (
    <Card title="Đăng nhập">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormError message={err?.message ?? (login.error ? "Có lỗi xảy ra" : null)} />
        <Field
          label="Tên đăng nhập hoặc email"
          name="identifier"
          autoComplete="username"
          required
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          error={err?.fields.identifier}
        />
        <Field
          label="Mật khẩu"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={err?.fields.password}
        />
        <SubmitButton pending={login.isPending}>Đăng nhập</SubmitButton>
      </form>
      {config.data?.allowSignup && (
        <p className="mt-4 text-center text-sm text-stone-600">
          Chưa có tài khoản?{" "}
          <Link to="/register" className="font-medium text-red-600 hover:underline">
            Đăng ký
          </Link>
        </p>
      )}
    </Card>
  );
}
