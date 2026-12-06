import { Navigate, useNavigate } from "react-router";
import { useOnboardingStatus, useRefreshOnboarding } from "../features/onboarding/onboarding";
import { Placement } from "../features/onboarding/Placement";
import { SurveyForm } from "../features/onboarding/SurveyForm";

/** Khảo sát trình độ: phần A → phần B → /path (PLAN.md mục 5). */
export function OnboardingPage() {
  const status = useOnboardingStatus();
  const refresh = useRefreshOnboarding();
  const navigate = useNavigate();

  if (status.isPending) return <p className="text-ink-500">Đang tải…</p>;
  if (status.isError) return <p className="text-son-600">Không tải được trạng thái: {status.error.message}</p>;
  const s = status.data;

  if (!s.surveyDone) return <SurveyForm onDone={() => void refresh()} />;
  if (!s.placementDone) {
    return (
      <Placement
        onFinished={async () => {
          await refresh();
          navigate("/progress?tab=placement", { replace: true });
        }}
      />
    );
  }
  return <Navigate to="/progress?tab=placement" replace />;
}
