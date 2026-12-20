"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { BrandLogo } from "../../components/BrandLogo";
import { loginUser } from "../../lib/auth";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const explicitNext = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const auth = await loginUser(email, password);
      const fallback = auth.user.role === "admin" ? "/admin" : "/dashboard";
      const target = explicitNext && explicitNext.startsWith("/") ? explicitNext : fallback;
      router.push(target);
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
    <div className="auth-page">
      <div className="auth-shell">
        <div className="auth-aside">
          <Link href="/" className="brand brand-link">
            <BrandLogo size={40} />
            <div>
              <strong>BIOMECHANICS COACH</strong>
              <small>AI FITNESS PLATFORM</small>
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

          <div className="demo-accounts-box">
            <span>TÀI KHOẢN THỬ NGHIỆM (NHẤN ĐỂ ĐIỀN NHANH)</span>
            <div className="demo-accounts-grid">
              <button
                type="button"
                className="demo-account-btn"
                onClick={() => fillDemo("admin@biomechanics.local", "Admin123!")}
              >
                <b>Admin (Quản trị)</b>
                <small>admin@biomechanics.local</small>
              </button>
              <button
                type="button"
                className="demo-account-btn"
                onClick={() => fillDemo("user@biomechanics.local", "User123!")}
              >
                <b>User (Người tập mẫu)</b>
                <small>user@biomechanics.local</small>
              </button>
            </div>
          </div>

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
