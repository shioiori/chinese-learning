import { useQuery } from "@tanstack/react-query";
import type { ComponentType, SVGProps } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import { RequireAdmin, RequireAuth, RequireGuest, RequireLearner, useLogoutAndLeave, useMe } from "./features/auth/auth";
import { AnnouncementModal } from "./features/announcements/AnnouncementModal";
import { isOnboarded, RequireOnboarded, useOnboardingStatus } from "./features/onboarding/onboarding";
import { useProgress } from "./features/progress/Dashboard";
import { CoinChip, CoinToast } from "./features/shop/coins";
import { OfflineBanner } from "./components/OfflineBanner";
import { APP_NAME, LOGO_TEXT, Seal } from "./components/form";
import { IconBag, IconBook, IconChart, IconCheck, IconFlame, IconLogout, IconMegaphone, IconPath, IconPractice, IconSettings, IconTarget, IconToday } from "./components/icons";
import { api } from "./lib/api";
import { AdminPage } from "./pages/AdminPage";
import { AssessmentPage } from "./pages/AssessmentPage";
import { LoginPage } from "./pages/LoginPage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { PathPage } from "./pages/PathPage";
import { PracticePage } from "./pages/PracticePage";
import { ProgressPage } from "./pages/ProgressPage";
import { RegisterPage } from "./pages/RegisterPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ShopPage } from "./pages/ShopPage";
import { TodayPage } from "./pages/TodayPage";
import { WordsPage } from "./pages/WordsPage";

type NavItem = { to: string; label: string; icon: ComponentType<SVGProps<SVGSVGElement>>; end?: boolean };

const NAV: NavItem[] = [
  { to: "/", label: "Mỗi ngày", icon: IconToday, end: true },
  { to: "/path", label: "Lộ trình", icon: IconPath },
  { to: "/progress", label: "Tiến độ", icon: IconChart },
  { to: "/practice", label: "Luyện tập", icon: IconPractice },
  { to: "/words", label: "Sổ tay", icon: IconBook },
  { to: "/shop", label: "Cửa hàng", icon: IconBag },
  { to: "/settings", label: "Cài đặt", icon: IconSettings },
];

/** Tài khoản admin không học: chỉ có trang Quản trị + Cài đặt (PLAN.md mục 16). */
const ADMIN_NAV: NavItem[] = [
  { to: "/admin", label: "Quản trị", icon: IconMegaphone },
  { to: "/settings", label: "Cài đặt", icon: IconSettings },
];

function useNav(): NavItem[] {
  return useMe().data?.role === "admin" ? ADMIN_NAV : NAV;
}

/** Ô nhỏ trên header: chuỗi ngày học + số câu còn lại hôm nay (chỉ khi đã xong onboarding). */
function StatsPill() {
  const isAdmin = useMe().data?.role === "admin";
  const status = useOnboardingStatus(!isAdmin);
  const on = isOnboarded(status.data);
  const today = useQuery({ queryKey: ["today"], queryFn: api.today, enabled: on });
  const progress = useProgress(on);
  if (!on) return null;
  const s = today.data?.session;
  const left = s ? s.total - s.done : null;
  const finished = s?.status === "completed";
  return (
    <div className="flex items-center rounded-full border border-ink-200 bg-surface text-sm">
      <span className="flex items-center gap-1 px-3 py-1.5" title="Chuỗi ngày học liên tiếp">
        <IconFlame className="text-orange-500" />
        <b className="font-semibold">{progress.data?.streak.current ?? "–"}</b>
        <span className="hidden text-ink-500 sm:inline">ngày</span>
      </span>
      <span className="h-4 w-px bg-ink-200" />
      <Link to="/" className="flex items-center gap-1 px-3 py-1.5 hover:text-son-700" title="Bài hôm nay">
        {finished ? (
          <>
            <IconCheck className="text-green-600" />
            <span className="font-medium">Xong</span>
          </>
        ) : (
          <>
            <IconTarget className="text-son-600" />
            <b className="font-semibold">{left ?? "–"}</b>
            <span className="hidden text-ink-500 sm:inline">câu</span>
          </>
        )}
      </Link>
    </div>
  );
}

/** Số xu (cửa hàng, PLAN.md mục 17): chỉ người học đã xong onboarding. */
function CoinPill() {
  const isAdmin = useMe().data?.role === "admin";
  const status = useOnboardingStatus(!isAdmin);
  if (isAdmin || !isOnboarded(status.data)) return null;
  return <CoinChip />;
}

function TopBar({ name }: { name: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-ink-200 bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 md:px-6">
        <Link to="/" className="flex min-w-0 items-center gap-2" aria-label={`${APP_NAME} – về trang Mỗi ngày`}>
          <Seal />
          <span className="truncate text-xl font-semibold tracking-wide" lang="zh-CN">
            {LOGO_TEXT}
          </span>
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <StatsPill />
          <CoinPill />
          <Link
            to="/settings"
            title={name}
            aria-label={`Tài khoản: ${name}`}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-ink-900 text-sm font-semibold text-surface hover:bg-ink-800"
          >
            {name.trim().charAt(0).toUpperCase() || "?"}
          </Link>
        </div>
      </div>
    </header>
  );
}

/** Máy tính: thanh menu dọc bên trái (icon + nhãn) trong một khung bo tròn. */
function SideNav() {
  const nav = useNav();
  const logout = useLogoutAndLeave();
  const cls = ({ isActive }: { isActive: boolean }) =>
    `flex flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-[11px] font-medium transition-colors ${
      isActive ? "bg-son-600 text-white" : "text-ink-600 hover:bg-ink-100 hover:text-ink-900"
    }`;
  return (
    <nav aria-label="Menu chính" className="sticky top-20 mt-8 hidden w-22 shrink-0 self-start md:block">
      <div className="card flex flex-col gap-1 p-2">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={cls}>
            <Icon className="text-2xl" />
            {label}
          </NavLink>
        ))}
        <div className="my-1 border-t border-ink-200" />
        <button
          type="button"
          onClick={logout.run}
          disabled={logout.pending}
          className="flex flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-[11px] font-medium text-ink-500 hover:bg-ink-100 hover:text-son-700 disabled:opacity-50"
        >
          <IconLogout className="text-2xl" />
          Đăng xuất
        </button>
      </div>
    </nav>
  );
}

/** Điện thoại: thanh tab cố định dưới đáy. */
function BottomNav() {
  const nav = useNav();
  const cls = ({ isActive }: { isActive: boolean }) =>
    `flex min-w-0 flex-1 flex-col items-center gap-0.5 whitespace-nowrap py-2 text-[10px] font-medium ${isActive ? "text-son-600" : "text-ink-500"}`;
  return (
    <nav
      aria-label="Menu chính"
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-ink-200 bg-surface/95 backdrop-blur md:hidden"
    >
      <div className="mx-auto flex max-w-md">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={cls}>
            {({ isActive }) => (
              <>
                <span className={`flex h-7 w-11 items-center justify-center rounded-full ${isActive ? "bg-son-50" : ""}`}>
                  <Icon className="text-[22px]" />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

export function App() {
  const me = useMe();
  const user = me.data;
  return (
    <div className="min-h-dvh">
      {user && <TopBar name={user.displayName} />}
      <OfflineBanner />
      <div className="mx-auto flex max-w-6xl gap-6 px-4 md:px-6">
        {user && <SideNav />}
        <main className={`min-w-0 flex-1 py-6 md:py-8 ${user ? "pb-28 md:pb-12" : ""}`}>
          <div className="mx-auto max-w-3xl">
            <Routes>
              <Route path="/login" element={<RequireGuest><LoginPage /></RequireGuest>} />
              <Route path="/register" element={<RequireGuest><RegisterPage /></RequireGuest>} />
              <Route path="/onboarding" element={<RequireAuth><RequireLearner><OnboardingPage /></RequireLearner></RequireAuth>} />
              <Route path="/admin" element={<RequireAuth><RequireAdmin><AdminPage /></RequireAdmin></RequireAuth>} />
              <Route path="/path" element={<RequireAuth><RequireOnboarded><PathPage /></RequireOnboarded></RequireAuth>} />
              <Route path="/progress" element={<RequireAuth><RequireOnboarded><ProgressPage /></RequireOnboarded></RequireAuth>} />
              <Route path="/" element={<RequireAuth><RequireOnboarded><TodayPage /></RequireOnboarded></RequireAuth>} />
              <Route path="/practice" element={<RequireAuth><RequireOnboarded><PracticePage /></RequireOnboarded></RequireAuth>} />
              <Route path="/shop" element={<RequireAuth><RequireOnboarded><ShopPage /></RequireOnboarded></RequireAuth>} />
              <Route path="/words" element={<RequireAuth><RequireOnboarded><WordsPage /></RequireOnboarded></RequireAuth>} />
              <Route path="/test/:id" element={<RequireAuth><RequireOnboarded><AssessmentPage /></RequireOnboarded></RequireAuth>} />
              <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
              <Route path="*" element={<p>Không tìm thấy trang.</p>} />
            </Routes>
          </div>
        </main>
      </div>
      {user && <BottomNav />}
      {user?.role === "user" && <AnnouncementModal />}
      {user?.role === "user" && <CoinToast />}
    </div>
  );
}
