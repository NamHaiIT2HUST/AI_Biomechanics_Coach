"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandLogo } from "../../components/BrandLogo";
import { fetchCurrentUser, registerUser } from "../../lib/auth";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
    if (password.length < 6) {
      setError("Mật khẩu phải có ít nhất 6 ký tự.");
      return;
    }
    setSubmitting(true);
    try {
      await registerUser({
        email,
        password,
        full_name: fullName,
      });
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đăng ký không thành công.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-v2-root">
      <div className="auth-v2-glow" aria-hidden="true" />
      <div className="auth-v2-card">
        <div className="auth-v2-header">
          <Link href="/" className="auth-v2-brand">
            <BrandLogo size={42} />
          </Link>
          <h1>Tạo tài khoản</h1>
          <p>Bước 1/2 · Tạo tài khoản đăng nhập, sau đó thiết lập hồ sơ thể chất cá nhân.</p>
        </div>

        <form onSubmit={onSubmit} className="auth-v2-form">
          <div className="auth-v2-field">
            <label htmlFor="reg-name">Tên hiển thị / Họ và tên</label>
            <input
              id="reg-name"
              type="text"
              required
              placeholder="Nguyễn Văn A"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div className="auth-v2-field">
            <label htmlFor="reg-email">Email</label>
            <input
              id="reg-email"
              type="email"
              required
              autoComplete="email"
              placeholder="ban@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="auth-v2-field">
            <label htmlFor="reg-password">Mật khẩu (tối thiểu 6 ký tự)</label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="auth-v2-step-hint">
            <span>✦ Bước tiếp theo:</span> Hoàn thiện chiều cao, cân nặng, trình độ &amp; mục tiêu tập luyện để AI chuẩn hóa đánh giá.
          </div>

          {error && (
            <div className="app-alert-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="auth-v2-submit" disabled={submitting}>
            {submitting ? "Đang khởi tạo..." : "Tiếp tục hoàn thiện hồ sơ →"}
          </button>
        </form>

        <div className="auth-v2-footer">
          <span>
            Đã có tài khoản? <Link href="/login">Đăng nhập</Link>
          </span>
          <Link href="/" className="auth-v2-back">
            ← Trang chủ
          </Link>
        </div>
      </div>
    </div>
  );
}
