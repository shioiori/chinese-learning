import { Link, NavLink, Route, Routes, useNavigate } from "react-router";
import { RequireAuth, RequireGuest, useLogout, useMe } from "./features/auth/auth";
import { RequireOnboarded } from "./features/onboarding/onboarding";
import { OfflineBanner } from "./components/OfflineBanner";
import { AssessmentPage } from "./pages/AssessmentPage";
import { LoginPage } from "./pages/LoginPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { PathPage } from "./pages/PathPage";
import { PracticePage } from "./pages/PracticePage";
import { RegisterPage } from "./pages/RegisterPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TodayPage } from "./pages/TodayPage";

function UserMenu() {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  if (!me.data) return null;
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `hover:text-red-600 ${isActive ? "text-red-600" : "text-stone-600"}`;
  return (
    <div className="flex items-center gap-4 text-sm">
      <span className="hidden text-stone-500 sm:inline">Xin chào, {me.data.displayName}</span>
      <NavLink to="/" end className={linkCls}>
        Mỗi ngày
      </NavLink>
      <NavLink to="/path" className={linkCls}>
        Lộ trình
      </NavLink>
      <NavLink to="/practice" className={linkCls}>
        Luyện tập
      </NavLink>
      <NavLink to="/settings" className={linkCls}>
        Cài đặt
      </NavLink>
      <button
        type="button"
        disabled={logout.isPending}
        onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/login", { replace: true }) })}
        className="text-stone-600 hover:text-red-600 disabled:opacity-50"
      >
        Đăng xuất
      </button>
    </div>
  );
}

export function App() {
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <nav className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link to="/" className="text-lg font-semibold">
            <span className="text-red-600">学</span> HSK
          </Link>
          <UserMenu />
        </nav>
      </header>
      <OfflineBanner />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Routes>
          <Route path="/login" element={<RequireGuest><LoginPage /></RequireGuest>} />
          <Route path="/register" element={<RequireGuest><RegisterPage /></RequireGuest>} />
          <Route path="/onboarding" element={<RequireAuth><OnboardingPage /></RequireAuth>} />
          <Route path="/path" element={<RequireAuth><RequireOnboarded><PathPage /></RequireOnboarded></RequireAuth>} />
          <Route path="/" element={<RequireAuth><RequireOnboarded><TodayPage /></RequireOnboarded></RequireAuth>} />
          <Route path="/practice" element={<RequireAuth><RequireOnboarded><PracticePage /></RequireOnboarded></RequireAuth>} />
          <Route path="/test/:id" element={<RequireAuth><RequireOnboarded><AssessmentPage /></RequireOnboarded></RequireAuth>} />
          <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
          <Route path="*" element={<p>Không tìm thấy trang.</p>} />
        </Routes>
      </main>
    </div>
  );
}
