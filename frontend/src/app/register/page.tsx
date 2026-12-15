"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { registerUser, type FitnessLevel } from "../../lib/auth";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel>("beginner");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
              <span style={{ background: "#d8f370" }} /> BẮT ĐẦU HÀNH TRÌNH
            </div>
            <h1>Tạo hồ sơ tập luyện sinh cơ học của riêng bạn.</h1>
            <p>
              Lưu lại thông tin thể trạng cơ bản và theo dõi sự cải thiện kỹ thuật Squat của bạn qua từng video phân tích.
            </p>
          </div>

          <ul className="auth-perks">
            <li>Dashboard tổng hợp số buổi tập, tổng rep và xu hướng góc gối</li>
            <li>Lưu ảnh bằng chứng điểm đáy rep và đồ thị động học</li>
            <li>Bảo vệ dữ liệu cá nhân: chỉ tài khoản của bạn xem được video của mình</li>
          </ul>
        </div>

        <div className="auth-card">
          <div className="auth-card-top">
            <Link href="/" className="auth-back-link">
              ← Về trang giới thiệu
            </Link>
          </div>
          <h2>Đăng ký tài khoản</h2>
          <p className="muted">Hoàn toàn cục bộ trên máy chủ dự án — mất chưa đầy 30 giây.</p>

          <form onSubmit={onSubmit} className="auth-form">
            <label className="field-label" htmlFor="reg-name">
              Họ và tên
            </label>
            <input
              id="reg-name"
              className="text-input"
              type="text"
              required
              placeholder="Nguyễn Văn A"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />

            <label className="field-label" htmlFor="reg-email">
              Email
            </label>
            <input
              id="reg-email"
              className="text-input"
              type="email"
              required
              autoComplete="email"
              placeholder="ban@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <label className="field-label" htmlFor="reg-password">
              Mật khẩu (tối thiểu 6 ký tự)
            </label>
            <input
              id="reg-password"
              className="text-input"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="Nhập mật khẩu"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <div className="auth-row-2">
              <div>
                <label className="field-label" htmlFor="reg-height">
                  Chiều cao (cm, tuỳ chọn)
                </label>
                <input
                  id="reg-height"
                  className="text-input"
                  type="number"
                  min={100}
                  max={250}
                  step="0.5"
                  placeholder="170"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="reg-level">
                  Trình độ tập luyện
                </label>
                <div className="select-wrap">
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
            </div>

            {error && (
              <div className="message error" role="alert">
                {error}
              </div>
            )}

            <button type="submit" className="primary" style={{ marginTop: 20 }} disabled={submitting}>
              {submitting ? "Đang tạo tài khoản..." : "Tạo tài khoản & Vào hệ thống"}
            </button>
          </form>

          <p className="auth-switch">
            Đã có tài khoản? <Link href="/login">Đăng nhập</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
