"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { loginUser } from "../../lib/auth";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await loginUser(email, password);
      router.push(nextPath.startsWith("/") ? nextPath : "/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng nhập không thành công.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <div className="auth-aside">
          <Link href="/" className="brand brand-link">
            <div className="brand-mark">
              B<span>•</span>
            </div>
            <div>
              <strong>BIOMECHANICS COACH</strong>
              <small>SOICT • HUST • PROJECT 3</small>
            </div>
          </Link>

          <div className="auth-aside-copy">
            <div className="eyebrow" style={{ color: "#d8f370" }}>
              <span style={{ background: "#d8f370" }} /> KHÔNG GIAN THEO DÕI CÁ NHÂN
            </div>
            <h1>Chào mừng trở lại phòng tập dữ liệu của bạn.</h1>
            <p>
              Đăng nhập để xem lại biểu đồ tiến bộ độ sâu gối, lịch sử các buổi phân tích Squat và mở lại từng video trong Studio khung hình.
            </p>
          </div>

          <ul className="auth-perks">
            <li>Lưu lịch sử phân tích riêng biệt theo tài khoản</li>
            <li>Theo dõi xu hướng độ sâu, độ ngả thân &amp; độ mượt qua từng buổi</li>
            <li>Mở lại bất kỳ buổi tập cũ nào trong Biomechanics Studio</li>
          </ul>
        </div>

        <div className="auth-card">
          <div className="auth-card-top">
            <Link href="/" className="auth-back-link">
              ← Về trang giới thiệu
            </Link>
          </div>
          <h2>Đăng nhập hệ thống</h2>
          <p className="muted">Nhập email và mật khẩu tài khoản của bạn để tiếp tục.</p>

          <form onSubmit={onSubmit} className="auth-form">
            <label className="field-label" htmlFor="login-email">
              Email
            </label>
            <input
              id="login-email"
              className="text-input"
              type="email"
              required
              autoComplete="email"
              placeholder="ban@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <label className="field-label" htmlFor="login-password">
              Mật khẩu
            </label>
            <input
              id="login-password"
              className="text-input"
              type="password"
              required
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            {error && (
              <div className="message error" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="primary" style={{ marginTop: 20 }} disabled={submitting}>
              {submitting ? "Đang đăng nhập..." : "Đăng nhập"}
            </button>
          </form>

          <p className="auth-switch">
            Chưa có tài khoản? <Link href="/register">Đăng ký ngay</Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="auth-loading-screen"><div className="spinner-ring" /></div>}>
      <LoginForm />
    </Suspense>
  );
}
