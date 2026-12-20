"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BrandLogo } from "./BrandLogo";
import { fetchCurrentUser, fitnessLevelLabels, logoutUser, type User } from "../lib/auth";

type AppShellProps = {
  breadcrumb: string;
  topActions?: ReactNode;
  contentClassName?: string;
  requireAdmin?: boolean;
  children: (ctx: { user: User; setUser: (u: User) => void }) => ReactNode;
};

export function AppShell({ breadcrumb, topActions, contentClassName, requireAdmin = false, children }: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    fetchCurrentUser().then((u) => {
      if (!active) return;
      if (!u) {
        router.replace(`/login?next=${encodeURIComponent(pathname || "/dashboard")}`);
        return;
      }
      if (requireAdmin && u.role !== "admin") {
        router.replace("/dashboard");
        return;
      }
      setUser(u);
      setChecking(false);
    });
    return () => {
      active = false;
    };
  }, [router, pathname, requireAdmin]);

  async function handleLogout() {
    await logoutUser();
    router.push("/");
  }

  if (checking || !user) {
    return (
      <div className="auth-loading-screen">
        <div className="spinner-ring" />
        <p>Đang xác thực phiên làm việc...</p>
      </div>
    );
  }

  const initials = user.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/" className="brand brand-link">
          <BrandLogo size={40} />
          <div>
            <strong>BIOMECHANICS</strong>
            <small>COACH / AI PLATFORM</small>
          </div>
        </Link>

        <div className="side-label">{user.role === "admin" ? "QUẢN TRỊ & HỆ THỐNG" : "HỆ THỐNG THEO DÕI"}</div>
        <nav className="side-nav-list" aria-label="Điều hướng chính">
          {(() => {
            const routes = user.role === "admin" ? ["/admin", "/dashboard", "/studio", "/live"] : ["/dashboard", "/studio", "/live"];
            const activeIdx = routes.indexOf(pathname || "");
            return activeIdx >= 0 ? (
              <span
                className="side-nav-slider"
                style={{ transform: `translateY(${activeIdx * 54}px)` }}
                aria-hidden="true"
              />
            ) : null;
          })()}
          {user.role === "admin" && (
            <Link href="/admin" className={`nav-btn ${pathname === "/admin" ? "nav-active" : ""}`}>
              <span className="nav-icon">◈</span>
              Quản trị học viên
              {pathname === "/admin" && <span className="nav-dot" />}
            </Link>
          )}
          <Link href="/dashboard" className={`nav-btn ${pathname === "/dashboard" ? "nav-active" : ""}`}>
            <span className="nav-icon">◫</span>
            Tổng quan &amp; Tiến độ
            {pathname === "/dashboard" && <span className="nav-dot" />}
          </Link>
          <Link href="/studio" className={`nav-btn ${pathname === "/studio" ? "nav-active" : ""}`}>
            <span className="nav-icon">▶</span>
            Studio phân tích
            {pathname === "/studio" && <span className="nav-dot" />}
          </Link>
          <Link href="/live" className={`nav-btn ${pathname === "/live" ? "nav-active" : ""}`}>
            <span className="nav-icon">◉</span>
            Gương tập trực tiếp
            {pathname === "/live" && <span className="nav-dot" />}
          </Link>
          <Link href="/" className="nav-btn">
            <span className="nav-icon">⌂</span>
            Trang giới thiệu
          </Link>
        </nav>

        <div className="side-bottom">
          <div className="side-user-card">
            <div className="side-avatar">{initials || "U"}</div>
            <div className="side-user-meta">
              <strong>{user.full_name}</strong>
              <small>{user.role === "admin" ? "Quản trị viên (Admin)" : fitnessLevelLabels[user.fitness_level]}</small>
            </div>
          </div>
          <button type="button" className="side-logout-btn" onClick={handleLogout}>
            Đăng xuất
          </button>
          <div className="side-line" />
          <div className="side-badge">SOICT • HUST</div>
          <p>Phân tích động học squat có đối chiếu từng khung hình.</p>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <div>
            WORKSPACE <b>/</b> {breadcrumb}
          </div>
          <div className="top-actions">
            {topActions}
            <div className="top-right">
              <i />
              {user.full_name}
            </div>
          </div>
        </header>

        <div className={`content ${contentClassName || ""}`}>
          {children({ user, setUser })}
          <footer>
            <span>
              BIOMECHANICS COACH <b>•</b> PROJECT 3
            </span>
            <span>Dữ liệu tài khoản và video được lưu cục bộ trên máy chủ backend (SQLite).</span>
          </footer>
        </div>
      </main>

      <nav className="mobile-bottom-nav" aria-label="Điều hướng di động">
        {user.role === "admin" && (
          <Link href="/admin" className={pathname === "/admin" ? "active" : ""}>
            <span>◈</span>
            <small>Quản trị</small>
          </Link>
        )}
        <Link href="/dashboard" className={pathname === "/dashboard" ? "active" : ""}>
          <span>◫</span>
          <small>Tổng quan</small>
        </Link>
        <Link href="/studio" className={pathname === "/studio" ? "active" : ""}>
          <span>▶</span>
          <small>Studio</small>
        </Link>
        <Link href="/live" className={pathname === "/live" ? "active" : ""}>
          <span>◉</span>
          <small>Gương Live</small>
        </Link>
      </nav>
    </div>
  );
}
