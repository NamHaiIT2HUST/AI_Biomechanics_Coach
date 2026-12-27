"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BrandLogo } from "../../components/BrandLogo";
import { fetchCurrentUser, loginUser } from "../../lib/auth";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const explicitNext = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Redirect immediately if already authenticated
  useEffect(() => {
    let active = true;
    fetchCurrentUser().then((u) => {
      if (!active || !u) return;
      router.replace(u.role === "admin" ? "/admin" : "/dashboard");
    });
    return () => {
      active = false;
    };
  }, [router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const auth = await loginUser(email, password);
      const isAdmin = auth.user.role === "admin";
      const fallback = isAdmin ? "/admin" : "/dashboard";
      const safeNext =
        explicitNext &&
        explicitNext.startsWith("/") &&
        !explicitNext.startsWith("//") &&
        !(isAdmin && (explicitNext.startsWith("/dashboard") || explicitNext.startsWith("/live"))) &&
        !(!isAdmin && explicitNext.startsWith("/admin"))
          ? explicitNext
          : fallback;
      router.push(safeNext);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng nhập không thành công.");
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  }

  return (
    <div className="auth-v2-root">
      <div className="auth-v2-glow" aria-hidden="true" />
      <div className="auth-v2-card">
        <div className="auth-v2-header">
          <Link href="/" className="auth-v2-brand">
            <BrandLogo size={42} />
          </Link>
          <h1>Đăng nhập</h1>
          <p>Tiếp tục theo dõi kỹ thuật &amp; dữ liệu buổi tập của bạn.</p>
        </div>

        <form onSubmit={onSubmit} className="auth-v2-form">
          <div className="auth-v2-field">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              placeholder="ban@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="auth-v2-field">
            <label htmlFor="login-password">Mật khẩu</label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <div className="app-alert-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="auth-v2-submit" disabled={submitting}>
            {submitting ? "Đang đăng nhập..." : "Đăng nhập →"}
          </button>
        </form>

        <div className="auth-v2-demo">
          <span>Dùng thử nhanh (1 chạm)</span>
          <div className="auth-v2-demo-row">
            <button type="button" onClick={() => fillDemo("admin@biomechanics.local", "Admin123!")}>
              <b>Admin</b>
              <small>Quản trị ẩn danh</small>
            </button>
            <button type="button" onClick={() => fillDemo("user@biomechanics.local", "User123!")}>
              <b>User mẫu</b>
              <small>3 buổi tập sẵn</small>
            </button>
          </div>
        </div>

        <div className="auth-v2-footer">
          <span>
            Chưa có tài khoản? <Link href="/register">Đăng ký</Link>
          </span>
          <Link href="/" className="auth-v2-back">
            ← Trang chủ
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="app-loading-dark"><div className="spinner-ring" /></div>}>
      <LoginForm />
    </Suspense>
  );
}
