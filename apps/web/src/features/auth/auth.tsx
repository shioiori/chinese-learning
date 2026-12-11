import type { MeResponse } from "@cl/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { api } from "../../lib/api";

export const ME_KEY = ["auth", "me"] as const;

/** Người dùng hiện tại (null nếu chưa đăng nhập). */
export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: api.me, staleTime: 5 * 60_000, select: (d) => d.user });
}

export function useAuthConfig() {
  return useQuery({ queryKey: ["auth", "config"], queryFn: api.authConfig, staleTime: Infinity });
}

/** Sau đăng nhập / đăng ký: ghi user vào cache để các trang thấy ngay. */
export function useSetMe() {
  const qc = useQueryClient();
  return (data: MeResponse) => qc.setQueryData(ME_KEY, data);
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.logout,
    onSettled: () => {
      // Không dùng qc.clear(): nó gỡ query `me` khỏi cache trong khi observer của App (header, menu) vẫn
      // bám vào query cũ, nên header giữ user cũ (App không re-render khi chỉ đổi route).
      // Ghi `me` = null trước để mọi observer nhận ngay, rồi mới bỏ dữ liệu còn lại của người dùng cũ.
      qc.setQueryData<MeResponse>(ME_KEY, { user: null });
      qc.removeQueries({ predicate: (q) => !(q.queryKey[0] === ME_KEY[0] && q.queryKey[1] === ME_KEY[1]) });
    },
  });
}

/** Đăng xuất rồi về trang đăng nhập (menu bên trái và trang Cài đặt). */
export function useLogoutAndLeave() {
  const logout = useLogout();
  const navigate = useNavigate();
  return {
    pending: logout.isPending,
    run: () => logout.mutate(undefined, { onSettled: () => navigate("/login", { replace: true }) }),
  };
}

function Loading() {
  return <p className="text-ink-500">Đang tải…</p>;
}

/** Chỉ cho vào khi đã đăng nhập; nếu chưa thì chuyển tới /login và nhớ trang định vào. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const me = useMe();
  const loc = useLocation();
  if (me.isPending) return <Loading />;
  if (me.isError) return <p className="text-son-600">Không tải được phiên đăng nhập: {me.error.message}</p>;
  if (!me.data) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return children;
}

/** Trang chỉ dành cho khách (login/register): đã đăng nhập thì về trang định vào (hoặc trang chủ). */
export function RequireGuest({ children }: { children: ReactNode }) {
  const me = useMe();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  if (me.isPending) return <Loading />;
  // Sau khi đăng nhập, cache `me` đổi → guard này chạy trước navigate() của form, nên phải tôn trọng `from`.
  if (me.data) return <Navigate to={from} replace />;
  return children;
}

/** Trang chỉ dành cho admin (dùng bên trong RequireAuth). Người học về trang chủ. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const me = useMe();
  if (me.data?.role !== "admin") return <Navigate to="/" replace />;
  return children;
}

/** Trang học: tài khoản admin không học, chuyển sang /admin (dùng bên trong RequireAuth). */
export function RequireLearner({ children }: { children: ReactNode }) {
  const me = useMe();
  if (me.data?.role === "admin") return <Navigate to="/admin" replace />;
  return children;
}
