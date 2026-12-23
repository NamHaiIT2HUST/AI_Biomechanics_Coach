"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandLogo } from "../../components/BrandLogo";
import { fetchCurrentUser, registerUser, type FitnessLevel } from "../../lib/auth";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>("beginner");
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
      const parsedHeight = heightCm.trim() ? Number(heightCm) : null;
      await registerUser({
        email,
        password,
        full_name: fullName,
        height_cm: parsedHeight && Number.isFinite(parsedHeight) ? parsedHeight : null,
        fitness_level: fitnessLevel,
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
          <p>Lưu lịch sử phân tích và theo dõi tiến bộ cá nhân.</p>
        </div>

        <form onSubmit={onSubmit} className="auth-v2-form">
          <div className="auth-v2-field">
            <label htmlFor="reg-name">Họ và tên</label>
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

          <div className="auth-v2-row2">
            <div className="auth-v2-field">
              <label htmlFor="reg-height">Chiều cao (cm)</label>
              <input
                id="reg-height"
                type="number"
                min={100}
                max={250}
                step="0.5"
                placeholder="170"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
              />
            </div>
            <div className="auth-v2-field">
              <label htmlFor="reg-level">Trình độ</label>
              <select
                id="reg-level"
                value={fitnessLevel}
                onChange={(e) => setFitnessLevel(e.target.value as FitnessLevel)}
              >
                <option value="beginner">Người mới</option>
                <option value="intermediate">Trung cấp</option>
                <option value="advanced">Nâng cao</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="app-alert-error" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="auth-v2-submit" disabled={submitting}>
            {submitting ? "Đang tạo..." : "Tạo tài khoản →"}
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
