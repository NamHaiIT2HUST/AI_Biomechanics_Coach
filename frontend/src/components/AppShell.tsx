"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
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
  short: string;
  shortcut?: string;
  icon: ReactNode;
  badge?: "live";
};

const ICONS = {
  admin: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  ),
  dashboard: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  ),
  studio: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2.5" />
      <polygon points="10 9 15 12 10 15 10 9" fill="currentColor" stroke="none" />
    </svg>
  ),
  live: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="2.6" />
      <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
    </svg>
  ),
  profile: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.5-3.8 4.5-5.5 8-5.5s6.5 1.7 8 5.5" />
    </svg>
  ),
  home: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z" />
    </svg>
  ),
  plus: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  sidebarToggle: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <line x1="9" y1="3" x2="9" y2="21" />
    </svg>
  ),
};

const NAV_STRIDE = 42; // 38px item height + 4px gap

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
  const sidebarRef = useRef<HTMLElement>(null);

  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [lang, setLang] = useState<AppLang>("vi");
  const [profileOpen, setProfileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  // Sliding ghost hover pill index for primary & secondary nav groups
  const [hoverPrimaryIdx, setHoverPrimaryIdx] = useState<number | null>(null);
  const [hoverAccountIdx, setHoverAccountIdx] = useState<number | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("biomechanics:theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
      const savedLang = window.localStorage.getItem("biomechanics:lang");
      if (savedLang === "vi" || savedLang === "en") setLang(savedLang);
      const savedCol = window.localStorage.getItem("biomechanics:sidebar-collapsed");
      if (savedCol === "1") setCollapsed(true);
    } catch {}
  }, []);

  // Keyboard shortcut Ctrl/Cmd + B to toggle sidebar rail
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        setCollapsed((prev) => {
          const next = !prev;
          try {
            window.localStorage.setItem("biomechanics:sidebar-collapsed", next ? "1" : "0");
          } catch {}
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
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

  function toggleSidebar() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("biomechanics:sidebar-collapsed", next ? "1" : "0");
      } catch {}
      return next;
    });
  }

  // Zero-rerender 60fps cursor spotlight tracking inside sidebar
  function handleSidebarMouseMove(e: React.MouseEvent<HTMLElement>) {
    const el = sidebarRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--sb-mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--sb-my", `${e.clientY - rect.top}px`);
    el.style.setProperty("--sb-op", "1");
  }

  function handleSidebarMouseLeave() {
    const el = sidebarRef.current;
    if (el) el.style.setProperty("--sb-op", "0");
    setHoverPrimaryIdx(null);
    setHoverAccountIdx(null);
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
            short: isEn ? "Admin" : "Quản trị",
            shortcut: "1",
            icon: ICONS.admin,
          },
          {
            href: "/studio",
            label: isEn ? "Test Studio" : "Studio thử nghiệm",
            short: "Studio",
            shortcut: "2",
            icon: ICONS.studio,
          },
        ]
      : [
          {
            href: "/dashboard",
            label: isEn ? "Overview" : "Tổng quan",
            short: isEn ? "Overview" : "Tổng quan",
            shortcut: "1",
            icon: ICONS.dashboard,
          },
          {
            href: "/studio",
            label: isEn ? "Video Analysis" : "Phân tích video",
            short: isEn ? "Analyze" : "Phân tích",
            shortcut: "2",
            icon: ICONS.studio,
          },
          {
            href: "/live",
            label: isEn ? "Live Mirror" : "Gương tập Live",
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

  const userSubline =
    user.role === "admin"
      ? isEn
        ? "Administrator"
        : "Quản trị viên"
      : [
          user.height_cm ? `${user.height_cm}cm` : null,
          user.weight_kg ? `${user.weight_kg}kg` : null,
          !user.height_cm && !user.weight_kg
            ? isEn
              ? LEVEL_EN[user.fitness_level] || user.fitness_level
              : fitnessLevelLabels[user.fitness_level]
            : null,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <div className={`app-shell-v2 ${theme === "light" ? "app-light" : ""} ${collapsed ? "sidebar-collapsed" : ""}`}>
      <aside
        ref={sidebarRef}
        className={`app-sidebar-v2 ${collapsed ? "collapsed" : ""}`}
        onMouseMove={handleSidebarMouseMove}
        onMouseLeave={handleSidebarMouseLeave}
      >
        {/* Cursor-following ambient radial spotlight */}
        <div className="sb-spotlight" aria-hidden="true" />

        {/* Brand + Collapse Toggle */}
        <div className="sb-top-row">
          <Link href="/" className="sb-brand-link" data-tooltip="Biomechanics Coach">
            <BrandLogo size={30} />
            {!collapsed && (
              <div className="sb-brand-copy">
                <strong className="app-brand-name">BIOMECHANICS</strong>
                <small className="app-brand-sub">
                  {user.role === "admin" ? (isEn ? "ADMIN" : "QUẢN TRỊ") : "SQUAT COACH"}
                </small>
              </div>
            )}
          </Link>

          <button
            type="button"
            className="sb-collapse-btn"
            onClick={toggleSidebar}
            title={collapsed ? (isEn ? "Expand sidebar (Ctrl+B)" : "Mở rộng thanh bên (Ctrl+B)") : isEn ? "Collapse sidebar (Ctrl+B)" : "Thu gọn thanh bên (Ctrl+B)"}
            aria-label={isEn ? "Toggle sidebar" : "Thu gọn hoặc mở rộng thanh bên"}
          >
            {ICONS.sidebarToggle}
          </button>
        </div>

        {/* Primary Quick Action Button (Linear / ChatGPT style) */}
        <Link
          href="/studio"
          className="sb-quick-cta"
          data-tooltip={isEn ? "New Squat Analysis" : "Phân tích video mới"}
        >
          <span className="sb-quick-ico">{ICONS.plus}</span>
          {!collapsed && <span>{isEn ? "New Analysis" : "Phân tích mới"}</span>}
        </Link>

        {/* Group 1: Main Workspace Navigation */}
        {!collapsed && (
          <div className="sb-section-label">
            {user.role === "admin" ? (isEn ? "ADMIN" : "ĐIỀU HÀNH") : isEn ? "WORKSPACE" : "LUYỆN TẬP"}
          </div>
        )}
        <nav
          className="sb-nav-group"
          aria-label={isEn ? "Primary navigation" : "Điều hướng chính"}
          onMouseLeave={() => setHoverPrimaryIdx(null)}
        >
          {/* Floating cursor hover ghost pill */}
          <span
            className={`sb-hover-pill ${hoverPrimaryIdx !== null ? "visible" : ""}`}
            style={{
              transform: `translateY(${(hoverPrimaryIdx ?? 0) * NAV_STRIDE}px)`,
            }}
            aria-hidden="true"
          />

          {/* Active item pill + left accent bar */}
          {activeIdx >= 0 && (
            <span
              className="sb-active-pill"
              style={{ transform: `translateY(${activeIdx * NAV_STRIDE}px)` }}
              aria-hidden="true"
            />
          )}

          {navItems.map((item, idx) => (
            <Link
              key={item.href}
              href={item.href}
              className={`sb-nav-row ${pathname === item.href ? "active" : ""}`}
              onMouseEnter={() => setHoverPrimaryIdx(idx)}
              data-tooltip={item.label}
            >
              <span className="sb-row-ico">{item.icon}</span>
              {!collapsed && <span className="sb-row-label">{item.label}</span>}
              {!collapsed && item.badge === "live" && (
                <span className="sb-live-badge" aria-hidden="true">
                  <i />
                  LIVE
                </span>
              )}
              {!collapsed && item.shortcut && !item.badge && (
                <kbd className="sb-kbd">{item.shortcut}</kbd>
              )}
            </Link>
          ))}
        </nav>

        <div className="sb-divider" aria-hidden="true" />

        {/* Group 2: Account & Links */}
        {!collapsed && <div className="sb-section-label">{isEn ? "ACCOUNT" : "TÀI KHOẢN"}</div>}
        <div className="sb-nav-group" onMouseLeave={() => setHoverAccountIdx(null)}>
          <span
            className={`sb-hover-pill ${hoverAccountIdx !== null ? "visible" : ""}`}
            style={{
              transform: `translateY(${(hoverAccountIdx ?? 0) * NAV_STRIDE}px)`,
            }}
            aria-hidden="true"
          />

          <button
            type="button"
            className="sb-nav-row"
            onClick={() => setProfileOpen(true)}
            onMouseEnter={() => setHoverAccountIdx(0)}
            data-tooltip={isEn ? "Personal Profile" : "Hồ sơ cá nhân"}
          >
            <span className="sb-row-ico">{ICONS.profile}</span>
            {!collapsed && <span className="sb-row-label">{isEn ? "Personal Profile" : "Hồ sơ cá nhân"}</span>}
          </button>

          <Link
            href="/"
            className="sb-nav-row"
            onMouseEnter={() => setHoverAccountIdx(1)}
            data-tooltip={isEn ? "Landing Page" : "Trang giới thiệu"}
          >
            <span className="sb-row-ico">{ICONS.home}</span>
            {!collapsed && <span className="sb-row-label">{isEn ? "Landing Page" : "Trang giới thiệu"}</span>}
            {!collapsed && <span className="sb-ext-arrow" aria-hidden="true">↗</span>}
          </Link>
        </div>

        {/* Bottom Compact User Profile Card */}
        <div className="sb-footer">
          <div className="sb-user-card">
            <button
              type="button"
              className="sb-user-btn"
              onClick={() => setProfileOpen(true)}
              title={isEn ? "Edit personal profile" : "Chỉnh sửa hồ sơ cá nhân"}
              data-tooltip={`${user.full_name} · ${isEn ? "Profile" : "Hồ sơ"}`}
            >
              <span className="sb-avatar">{initials || "U"}</span>
              {!collapsed && (
                <span className="sb-user-meta">
                  <strong>{user.full_name}</strong>
                  <small>{userSubline}</small>
                </span>
              )}
            </button>

            {!collapsed && (
              <button
                type="button"
                className="sb-logout-btn"
                onClick={handleLogout}
                title={isEn ? "Sign out" : "Đăng xuất"}
                aria-label={isEn ? "Sign out" : "Đăng xuất"}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            )}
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

      <nav className="app-mobile-nav" aria-label={isEn ? "Mobile navigation" : "Điều hướng di động"}>
        {navItems.map((item) => (
          <Link key={item.href} href={item.href} className={pathname === item.href ? "active" : ""}>
            {item.icon}
            <span>{item.short}</span>
          </Link>
        ))}
        <button type="button" className="app-mobile-profile-btn" onClick={() => setProfileOpen(true)}>
          {ICONS.profile}
          <span>{isEn ? "Profile" : "Hồ sơ"}</span>
        </button>
      </nav>
    </div>
  );
}
