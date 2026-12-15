"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchCurrentUser, type User } from "../lib/auth";

export default function LandingPage() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    fetchCurrentUser().then(setUser);
  }, []);

  return (
    <div className="landing-root">
      <header className="landing-nav">
        <div className="landing-container landing-nav-inner">
          <Link href="/" className="brand brand-link">
            <div className="brand-mark">
              B<span>•</span>
            </div>
            <div>
              <strong style={{ color: "#13241d" }}>BIOMECHANICS COACH</strong>
              <small style={{ color: "#5b6e63" }}>SOICT • HUST • PROJECT 3</small>
            </div>
          </Link>

          <nav className="landing-links" aria-label="Điều hướng chính">
            <a href="#features">Tính năng</a>
            <a href="#pipeline">Kiến trúc 3 tầng</a>
            <a href="#tracking">Theo dõi tiến độ</a>
          </nav>

          <div className="landing-nav-actions">
            {user ? (
              <>
                <Link href="/studio" className="btn-outline">
                  Mở Studio
                </Link>
                <Link href="/dashboard" className="btn-solid">
                  Vào Dashboard ({user.full_name.split(" ").slice(-1)[0]})
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className="btn-outline">
                  Đăng nhập
                </Link>
                <Link href="/register" className="btn-solid">
                  Đăng ký miễn phí
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="landing-hero-section">
          <div className="landing-container">
            <div className="landing-hero-card">
              <div className="landing-hero-copy">
                <div className="eyebrow">
                  <span /> AI BIOMECHANICS COACH • SQUAT LAB
                </div>
                <h1>
                  Phân tích kỹ thuật Squat.
                  <br />
                  <em>Theo dõi tiến bộ</em> từng buổi tập.
                </h1>
                <p>
                  Tải video tập luyện lên để trích xuất 33 khớp MediaPipe, tự động phân đoạn từng rep, đo góc gối, độ ngả thân,
                  tỉ lệ thân–ống chân, vận tốc đẩy và lưu lịch sử theo dõi cá nhân qua từng tuần.
                </p>
                <div className="landing-cta-row">
                  {user ? (
                    <>
                      <Link href="/dashboard" className="btn-lime">
                        Đi tới Dashboard theo dõi →
                      </Link>
                      <Link href="/studio" className="btn-ghost-dark">
                        Phân tích video mới
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link href="/register" className="btn-lime">
                        Tạo tài khoản &amp; Bắt đầu →
                      </Link>
                      <Link href="/login" className="btn-ghost-dark">
                        Tôi đã có tài khoản
                      </Link>
                    </>
                  )}
                </div>
                <div className="hero-pills">
                  <span>33 khớp MediaPipe Heavy</span>
                  <span>Biểu đồ góc đồng bộ video</span>
                  <span>Ảnh đáy rep &amp; tua ±1 frame</span>
                  <span>Lịch sử &amp; xu hướng cá nhân</span>
                </div>
              </div>

              <div className="hero-visual landing-hero-preview" aria-hidden="true">
                <div className="hero-visual-top">
                  <span>BIOMECHANICS TELEMETRY</span>
                  <b>LIVE STUDIO</b>
                </div>
                <svg className="hero-spark" viewBox="0 0 280 96" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="landingFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#d8f370" stopOpacity="0.38" />
                      <stop offset="100%" stopColor="#d8f370" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <line x1="0" y1="68" x2="280" y2="68" stroke="rgba(216,243,112,0.28)" strokeDasharray="4 4" />
                  <path
                    d="M0 16 C28 16, 48 22, 74 52 C92 74, 114 84, 134 78 C154 72, 174 28, 200 18 C226 12, 250 16, 280 15 L280 96 L0 96 Z"
                    fill="url(#landingFill)"
                  />
                  <path
                    d="M0 16 C28 16, 48 22, 74 52 C92 74, 114 84, 134 78 C154 72, 174 28, 200 18 C226 12, 250 16, 280 15"
                    fill="none"
                    stroke="#d8f370"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  <circle cx="134" cy="78" r="5" fill="#d8f370" />
                  <circle cx="134" cy="78" r="10" fill="rgba(216,243,112,0.24)" />
                </svg>
                <div className="hero-stats">
                  <div>
                    <span>GÓC GỐI ĐÁY</span>
                    <strong>88.4°</strong>
                  </div>
                  <div>
                    <span>NGẢ THÂN</span>
                    <strong>31.2°</strong>
                  </div>
                  <div>
                    <span>ĐỘ MƯỢT</span>
                    <strong>86/100</strong>
                  </div>
                </div>
                <div className="landing-mini-bars">
                  <div>
                    <span>Buổi 1</span>
                    <i style={{ width: "62%" }} />
                    <b>104°</b>
                  </div>
                  <div>
                    <span>Buổi 2</span>
                    <i style={{ width: "78%" }} />
                    <b>95°</b>
                  </div>
                  <div>
                    <span>Buổi 3</span>
                    <i style={{ width: "92%" }} />
                    <b>88°</b>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head">
              <div className="eyebrow">
                <span /> TÍNH NĂNG CỐT LÕI
              </div>
              <h2>Không chỉ đếm rep — hiểu sâu cơ sinh học chuyển động</h2>
              <p>
                Thiết kế theo tiêu chuẩn nghiên cứu thể thao: mọi nhận xét đều gắn liền với khung hình bằng chứng, ngưỡng so sánh minh bạch và cảnh báo độ tin cậy.
              </p>
            </div>

            <div className="landing-cards-3">
              <article className="landing-feature-card">
                <div className="landing-icon">01</div>
                <h3>Studio đồng bộ Video &amp; Đồ thị</h3>
                <p>
                  Nhấn trực tiếp vào bất kỳ điểm nào trên đồ thị góc gối và độ ngả thân để tua video tới đúng khung hình đó, kèm nút tua ±1 frame và slow-motion 0.25×.
                </p>
              </article>
              <article className="landing-feature-card">
                <div className="landing-icon">02</div>
                <h3>Đo lường chuyên sâu theo từng Rep</h3>
                <p>
                  Phân tích độ song song thân–ống chân (Trunk–Shin Parallelism), vận tốc góc hạ/đẩy, chỉ số độ mượt chuyển động và dấu hiệu suy giảm kỹ thuật cuối set.
                </p>
              </article>
              <article className="landing-feature-card">
                <div className="landing-icon">03</div>
                <h3>Lịch sử &amp; Biểu đồ tiến bộ cá nhân</h3>
                <p>
                  Mỗi tài khoản có không gian theo dõi riêng: lưu toàn bộ buổi tập, xem xu hướng cải thiện độ sâu gối và độ ổn định thân người theo thời gian.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section id="pipeline" className="landing-section landing-band">
          <div className="landing-container">
            <div className="landing-section-head">
              <div className="eyebrow">
                <span /> KIẾN TRÚC XỬ LÝ 3 TẦNG
              </div>
              <h2>Quy trình khép kín từ Video đến Gợi ý bài tập</h2>
            </div>

            <div className="landing-steps-grid">
              <div className="landing-step">
                <span>TẦNG 1 • POSE ESTIMATION</span>
                <strong>MediaPipe Pose Landmarker Heavy</strong>
                <p>Trích xuất 33 khớp 2D/3D từng khung hình, kiểm tra độ rõ khớp (visibility) và nhận diện góc quay khuyến nghị.</p>
              </div>
              <div className="landing-step">
                <span>TẦNG 2 • KINEMATICS &amp; FSM</span>
                <strong>Lọc tín hiệu &amp; Phân đoạn Rep</strong>
                <p>Lọc Savitzky-Golay không gây trễ pha, tách pha Hạ xuống – Đáy – Đẩy lên, hỗ trợ bổ sung hai bên đã kiểm chứng trên tập REHAB24-6.</p>
              </div>
              <div className="landing-step">
                <span>TẦNG 3 • COACHING &amp; TRACKING</span>
                <strong>Đánh giá có ngưỡng &amp; Lưu tiến độ</strong>
                <p>Sinh ảnh chụp đáy rep, gợi ý chỉnh sửa phi lâm sàng và tổng hợp Dashboard theo dõi tiến bộ cho từng người tập.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="tracking" className="landing-section">
          <div className="landing-container">
            <div className="landing-cta-banner">
              <div>
                <div className="eyebrow" style={{ color: "#d8f370" }}>
                  <span style={{ background: "#d8f370" }} /> SẴN SÀNG TẬP LUYỆN THÔNG MINH HƠN
                </div>
                <h2>Đăng nhập để lưu lịch sử và theo dõi từng buổi tập Squat</h2>
                <p>
                  Toàn bộ dữ liệu được lưu cục bộ trên máy chủ dự án. Kết quả chỉ phục vụ tham khảo kỹ thuật, không phải chẩn đoán y khoa.
                </p>
              </div>
              <div className="landing-cta-row">
                <Link href={user ? "/dashboard" : "/register"} className="btn-lime">
                  {user ? "Vào Dashboard ngay →" : "Đăng ký tài khoản →"}
                </Link>
                {!user && (
                  <Link href="/login" className="btn-ghost-dark">
                    Đăng nhập
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <span>
            <b>AI BIOMECHANICS COACH</b> • Đồ án Project III — Trường CNTT &amp; TT (SoICT), ĐHBK Hà Nội
          </span>
          <span>Ngưỡng đánh giá ở mức thử nghiệm nghiên cứu, không thay thế tư vấn y tế.</span>
        </div>
      </footer>
    </div>
  );
}
