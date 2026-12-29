"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BrandLogo } from "./BrandLogo";
import { UserProfileModal } from "./UserProfileModal";
import { fetchCurrentUser, fitnessLevelLabels, logoutUser, type User } from "../lib/auth";

export type AppLang = "vi" | "en";

type AppShellProps = {
  breadcrumb: string;
  breadcrumbEn?: string;
  topActions?: ReactNode | ((lang: AppLang) => ReactNode);
  contentClassName?: string;
  requireAdmin?: boolean;
  userOnly?: boolean;
  children: (ctx: {
    user: User;
    setUser: (u: User) => void;
    lang: AppLang;
    openProfileModal: () => void;
  }) => ReactNode;
};

const LEVEL_EN: Record<string, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

type NavItem = {
  href: string;
  label: string;
  sub: string;
  short: string;
  icon: ReactNode;
  badge?: "live";
};

const ICONS = {
  admin: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  ),
  dashboard: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  ),
  studio: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="6 4 20 12 6 20 6 4" />
    </svg>
  ),
  live: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
    </svg>
  ),
  home: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z" />
    </svg>
  ),
};

export function AppShell({
  breadcrumb,
  breadcrumbEn,
  topActions,
  contentClassName,
  requireAdmin = false,
  userOnly = false,
  children,
}: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [lang, setLang] = useState<AppLang>("vi");
  const [profileOpen, setProfileOpen] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("biomechanics:theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
      const savedLang = window.localStorage.getItem("biomechanics:lang");
      if (savedLang === "vi" || savedLang === "en") setLang(savedLang);
    } catch {}
  }, []);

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
      if (userOnly && u.role === "admin") {
        router.replace("/admin");
        return;
      }
      setUser(u);
      setChecking(false);
    });
    return () => {
      active = false;
    };
  }, [router, pathname, requireAdmin, userOnly]);

  function toggleTheme() {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem("biomechanics:theme", next);
      } catch {}
      return next;
    });
  }

  function toggleLang() {
    setLang((prev) => {
      const next: AppLang = prev === "vi" ? "en" : "vi";
      try {
        window.localStorage.setItem("biomechanics:lang", next);
      } catch {}
      return next;
    });
  }

  async function handleLogout() {
    await logoutUser();
    router.push("/");
  }

  const isEn = lang === "en";

  if (checking || !user) {
    return (
      <div className="app-loading-dark">
        <div className="spinner-ring" />
        <p>{isEn ? "Authenticating..." : "Đang xác thực..."}</p>
      </div>
    );
  }

  const navItems: NavItem[] =
    user.role === "admin"
      ? [
          {
            href: "/admin",
            label: isEn ? "Athlete Monitor" : "Quản trị học viên",
            sub: isEn ? "Anonymized stats · Zero PII" : "Thống kê ẩn danh · Zero PII",
            short: isEn ? "Admin" : "Quản trị",
            icon: ICONS.admin,
          },
          {
            href: "/studio",
            label: isEn ? "Test Studio" : "Studio thử nghiệm",
            sub: isEn ? "Video & AI Coach sandbox" : "Kiểm thử video & HLV AI",
            short: "Studio",
            icon: ICONS.studio,
          },
        ]
      : [
          {
            href: "/dashboard",
            label: isEn ? "Overview" : "Tổng quan",
            sub: isEn ? "Progress & session history" : "Tiến độ & lịch sử tập",
            short: isEn ? "Overview" : "Tổng quan",
            icon: ICONS.dashboard,
          },
          {
            href: "/studio",
            label: isEn ? "Video Analysis" : "Phân tích video",
            sub: isEn ? "Upload clip · Overlay & AI" : "Tải clip · Khung xương & AI",
            short: isEn ? "Analyze" : "Phân tích",
            icon: ICONS.studio,
          },
          {
            href: "/live",
            label: isEn ? "Live Mirror" : "Gương tập Live",
            sub: isEn ? "Real-time webcam coach" : "Webcam thời gian thực",
            short: isEn ? "Live" : "Gương Live",
            icon: ICONS.live,
            badge: "live",
          },
        ];

  const activeIdx = navItems.findIndex((item) => item.href === pathname);

  const initials = user.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  return (
    <div className={`app-shell-v2 ${theme === "light" ? "app-light" : ""}`}>
      <aside className="app-sidebar-v2">
        <Link href="/" className="brand brand-link">
          <BrandLogo size={36} />
          <div>
            <strong className="app-brand-name">BIOMECHANICS</strong>
            <small className="app-brand-sub">
              {user.role === "admin"
                ? isEn
                  ? "ADMIN CONSOLE"
                  : "QUẢN TRỊ HỆ THỐNG"
                : isEn
                ? "AI BIOMECHANICS COACH"
                : "HLV CƠ SINH HỌC AI"}
            </small>
          </div>
        </Link>

        <div className="app-nav-group-label">
          {user.role === "admin" ? (isEn ? "ADMINISTRATION" : "ĐIỀU HÀNH") : isEn ? "WORKSPACE" : "KHÔNG GIAN TẬP"}
        </div>
        <nav className="app-nav-v2" aria-label={isEn ? "Primary navigation" : "Điều hướng chính"}>
          {activeIdx >= 0 && (
            <span
              className="app-nav-slider-v2"
              style={{ transform: `translateY(${activeIdx * 60}px)` }}
              aria-hidden="true"
            />
          )}
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`app-nav-link-v2 ${pathname === item.href ? "active" : ""}`}
            >
              <span className="app-nav-ico">{item.icon}</span>
              <span className="app-nav-text">
                <span className="app-nav-title-row">
                  <strong>{item.label}</strong>
                  {item.badge === "live" && <i className="app-nav-live-dot" aria-hidden="true" />}
                </span>
                <small>{item.sub}</small>
              </span>
            </Link>
          ))}
        </nav>

        <div className="app-sidebar-footer">
          <div className="app-scope-card">
            <div className="app-scope-top">
              <span className="app-scope-dot" aria-hidden="true" />
              <strong>Squat · v1.0</strong>
              <span className="app-scope-pill">{isEn ? "Local" : "Cục bộ"}</span>
            </div>
            <p>{isEn ? "MediaPipe 33 joints · Best at 90° side view" : "MediaPipe 33 khớp · Tối ưu góc quay ngang 90°"}</p>
          </div>

          <Link href="/" className="app-nav-link-v2 quiet">
            <span className="app-nav-ico">{ICONS.home}</span>
            <span>{isEn ? "Landing Page" : "Trang giới thiệu"}</span>
          </Link>

          <div className="app-user-pill">
            <button
              type="button"
              className="app-user-trigger"
              onClick={() => setProfileOpen(true)}
              title={isEn ? "View & edit personal profile" : "Xem & chỉnh sửa hồ sơ cá nhân"}
            >
              <div className="app-avatar-v2">{initials || "U"}</div>
              <div className="app-user-info">
                <span className="app-user-name-row">
                  <strong>{user.full_name}</strong>
                  <em className="app-user-edit-chip">{isEn ? "Profile" : "Hồ sơ"}</em>
                </span>
                <small>
                  {user.role === "admin"
                    ? isEn
                      ? "Administrator"
                      : "Quản trị viên"
                    : [
                        isEn
                          ? LEVEL_EN[user.fitness_level] || user.fitness_level
                          : fitnessLevelLabels[user.fitness_level],
                        user.height_cm ? `${user.height_cm}cm` : null,
                        user.weight_kg ? `${user.weight_kg}kg` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                </small>
              </div>
            </button>
            <button
              type="button"
              className="app-logout-icon"
              onClick={handleLogout}
              title={isEn ? "Sign out" : "Đăng xuất"}
              aria-label={isEn ? "Sign out" : "Đăng xuất"}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      <div className="app-main-col">
        <header className="app-topbar-v2">
          <div className="app-crumb">
            <span>{user.role === "admin" ? (isEn ? "ADMIN" : "QUẢN TRỊ") : isEn ? "WORKSPACE" : "LUYỆN TẬP"}</span>
            <i>/</i>
            <b>{isEn && breadcrumbEn ? breadcrumbEn : breadcrumb}</b>
          </div>
          <div className="app-top-right">
            {typeof topActions === "function" ? topActions(lang) : topActions}
            <button
              type="button"
              className="app-lang-btn"
              onClick={toggleLang}
              title={isEn ? "Chuyển sang Tiếng Việt" : "Switch to English"}
              aria-label={isEn ? "Switch language" : "Chuyển đổi ngôn ngữ"}
            >
              <span className={lang === "vi" ? "on" : ""}>VI</span>
              <i>/</i>
              <span className={lang === "en" ? "on" : ""}>EN</span>
            </button>
            <button
              type="button"
              className="app-icon-btn"
              onClick={toggleTheme}
              title={theme === "dark" ? (isEn ? "Light mode" : "Chế độ sáng") : isEn ? "Dark mode" : "Chế độ tối"}
              aria-label={isEn ? "Toggle color theme" : "Chuyển chế độ sáng tối"}
            >
              {theme === "dark" ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>
          </div>
        </header>

        <main className={`app-canvas-v2 ${contentClassName || ""}`}>
          <div key={pathname} className="page-enter">
            {children({ user, setUser, lang, openProfileModal: () => setProfileOpen(true) })}
          </div>
        </main>
      </div>

      <UserProfileModal
        open={(user.role === "user" && !user.profile_completed) || profileOpen}
        mode={user.role === "user" && !user.profile_completed ? "setup" : "edit"}
        lang={lang}
        user={user}
        onSaved={(updated) => setUser(updated)}
        onClose={() => setProfileOpen(false)}
      />

      <nav className="app-mobile-nav" aria-label="Điều hướng di động">
        {navItems.map((item) => (
          <Link key={item.href} href={item.href} className={pathname === item.href ? "active" : ""}>
            {item.icon}
            <span>{item.short}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
