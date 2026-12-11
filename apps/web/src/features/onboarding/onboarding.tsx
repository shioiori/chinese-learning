import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { api } from "../../lib/api";
import { useMe } from "../auth/auth";

export const ONBOARDING_STATUS_KEY = ["onboarding", "status"] as const;
export const ONBOARDING_RESULT_KEY = ["onboarding", "result"] as const;

export function useOnboardingStatus(enabled = true) {
  return useQuery({ queryKey: ONBOARDING_STATUS_KEY, queryFn: api.onboardingStatus, staleTime: 60_000, enabled });
}

export function useOnboardingResult(enabled = true) {
  return useQuery({ queryKey: ONBOARDING_RESULT_KEY, queryFn: api.onboardingResult, enabled });
}

/** Làm mới trạng thái + kết quả sau mỗi bước onboarding. */
export function useRefreshOnboarding() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ONBOARDING_STATUS_KEY }),
      qc.invalidateQueries({ queryKey: ONBOARDING_RESULT_KEY }),
    ]);
}

/** Onboarding đã xong khi đã có kết quả khảo sát và lộ trình. */
export function isOnboarded(s: { placementDone: boolean; hasPath: boolean } | undefined) {
  return !!s && s.placementDone && s.hasPath;
}

/** Bắt buộc làm khảo sát trình độ trước khi vào các trang học (PLAN.md mục 5). Dùng bên trong RequireAuth. */
export function RequireOnboarded({ children }: { children: ReactNode }) {
  const isAdmin = useMe().data?.role === "admin";
  const status = useOnboardingStatus(!isAdmin);
  // Tài khoản admin không học (PLAN.md mục 16).
  if (isAdmin) return <Navigate to="/admin" replace />;
  if (status.isPending) return <p className="text-ink-500">Đang tải…</p>;
  if (status.isError) return <p className="text-son-600">Không tải được trạng thái khảo sát: {status.error.message}</p>;
  if (!isOnboarded(status.data)) return <Navigate to="/onboarding" replace />;
  return children;
}
