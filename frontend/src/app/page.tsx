"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FaqAccordion } from "../components/landing/FaqAccordion";
import { HeroBiomechanics3D } from "../components/landing/HeroBiomechanics3D";
import { LandingSandboxDemo } from "../components/landing/LandingSandboxDemo";
import { ScrollReveal } from "../components/landing/ScrollReveal";
import { SpatialConstellationCanvas } from "../components/landing/SpatialConstellationCanvas";
import { TiltCard3D } from "../components/landing/TiltCard3D";
import { fetchCurrentUser, type User } from "../lib/auth";

const PILLARS = [
  {
    num: "01",
    tag: "TẦNG 1 • COMPUTER VISION",
    badge: "MediaPipe Heavy • 33 Khớp",
    title: "Trích xuất khung xương & Khung phủ trực tiếp",
    desc: "Phân tích từng khung hình bằng MediaPipe Pose Landmarker Heavy kết hợp OpenCV, kiểm tra độ rõ khớp (visibility), vẽ đường dóng trục thẳng đứng và khung xương đổi màu trực tiếp trên video.",
    accent: "accent-lime",
  },
  {
    num: "02",
    tag: "TẦNG 2 • KINEMATICS & FSM",
    badge: "Cấu hình mở rộng đa bài tập",
    title: "Động cơ động học & Phân đoạn Rep chuẩn hóa",
    desc: "Lọc Savitzky-Golay không trễ pha, tách pha chuyển động tự động theo cấu hình bài tập (JSON), đo góc khớp, độ song song thân–ống chân, vận tốc góc và nhận diện dấu hiệu mỏi cuối set.",
    accent: "accent-emerald",
  },
  {
    num: "03",
    tag: "TẦNG 3 • AI COACH AGENT",
    badge: "Gemini / OpenAI • Grounded JSON",
    title: "Trợ lý HLV AI giải thích dễ hiểu & Theo dõi tiến độ",
    desc: "HLV AI đọc trực tiếp JSON số đo thật để tóm tắt buổi tập trong 5 giây, trả lời câu hỏi 1-1 không bịa số, lưu lịch sử theo tài khoản và hỗ trợ Gương tập trực tiếp qua Webcam (/live).",
    accent: "accent-cyan",
  },
];

const EXERCISES = [
  {
    code: "SQUAT",
    name: "Barbell & Bodyweight Squat",
    status: "live" as const,
    badge: "v1.0 • Đang hoạt động",
    metrics: "Góc gối đáy · Độ ngả thân · Thân–ống chân · Tempo · Mỏi cuối set",
    desc: "Bài tập chuẩn đầu tiên đã hoàn thiện trọn bộ Studio phân tích, Gương Live Webcam và đối chuẩn thực nghiệm trên bộ dữ liệu REHAB24-6.",
  },
  {
    code: "DEADLIFT",
    name: "Conventional & Romanian Deadlift",
    status: "planned" as const,
    badge: "v2.0 • Đồ án Tốt nghiệp",
    metrics: "Bản lề hông (Hip Hinge) · Độ trung lập cột sống · Quỹ đạo tạ",
    desc: "Phát hiện sớm lỗi cong lưng dưới, kéo hông quá sớm và mất cân bằng trọng tâm khi nâng tải nặng.",
  },
  {
    code: "LUNGE",
    name: "Lunge & Bulgarian Split Squat",
    status: "planned" as const,
    badge: "v2.0 • Đồ án Tốt nghiệp",
    metrics: "Cân bằng trái–phải · Độ đổ gối vào trong (Valgus) · Độ ổn định hông",
    desc: "Mở rộng góc quay chính diện và góc chéo để đánh giá tính đối xứng giữa hai chân cho người tập.",
  },
  {
    code: "UPPER",
    name: "Push-up & Overhead Press",
    status: "planned" as const,
    badge: "v2.0 • Đồ án Tốt nghiệp",
    metrics: "Góc khuỷu tay · Độ võng lưng · Quỹ đạo đẩy vai thẳng trục",
    desc: "Hoàn thiện bộ bài tập toàn thân (Lower + Upper Body) dùng chung một lõi Pose 33 khớp và AI Coach Agent.",
  },
];

const ROADMAP = [
  {
    phase: "GIAI ĐOẠN 1 • HIỆN TẠI (PROJECT III)",
    status: "active" as const,
    title: "Nền tảng lõi & Bài tập mẫu v1.0 (Squat)",
    points: [
      "Hoàn thiện kiến trúc 3 tầng: CV 33 khớp, Kinematics FSM và AI Coach Agent (Gemini / OpenAI).",
      "Kiểm chứng định lượng bộ đếm Rep & ML Baseline trên tập dữ liệu chuẩn REHAB24-6.",
      "Ra mắt Web Studio (Dễ hiểu / Chuyên sâu), Dashboard theo dõi cá nhân và Gương Live Webcam.",
    ],
  },
  {
    phase: "GIAI ĐOẠN 2 • MỞ RỘNG ĐA BÀI TẬP",
    status: "next" as const,
    title: "Thư viện bài tập toàn thân & Đa góc quay",
    points: [
      "Bổ sung cấu hình động học cho Deadlift, Lunge, Push-up và Overhead Press.",
      "Nâng cấp nhận diện tự động bài tập (Exercise Classifier) và phân tích góc chính diện (Knee Valgus).",
      "Tích hợp kho tri thức RAG y văn thể thao cho HLV AI Agent.",
    ],
  },
  {
    phase: "GIAI ĐOẠN 3 • ĐỒ ÁN TỐT NGHIỆP",
    status: "future" as const,
    title: "Mô phỏng 3D tương tác & Cá nhân hóa dài hạn",
    points: [
      "Tái dựng mô hình khung xương 3D xoay 360° so sánh trực tiếp với chuyển động chuẩn.",
      "Gợi ý lộ trình tập luyện cá nhân hóa theo lịch sử tiến bộ và thể trạng từng người tập.",
      "Tối ưu hiệu năng thời gian thực trên thiết bị di động & phòng gym thực tế.",
    ],
  },
];

const METRICS = [
  { value: "33", unit: "khớp 2D/3D", label: "Lõi MediaPipe Pose Heavy dùng chung đa bài tập" },
  { value: "195", unit: "rep chuẩn", label: "Đối chuẩn thực nghiệm v1.0 trên tập REHAB24-6" },
  { value: "162/162", unit: "tests PASS", label: "Kiểm thử tự động toàn bộ Backend & API" },
  { value: "100%", unit: "cục bộ", label: "Video & Webcam xử lý riêng tư, không đẩy cloud" },
];

export default function LandingPage() {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    fetchCurrentUser().then(setUser);
  }, []);

  return (
    <div className="lp-dark-root">
      <SpatialConstellationCanvas />

      <div className="lp-ambient-top" aria-hidden="true" />
      <div className="lp-ambient-left" aria-hidden="true" />
      <div className="lp-ambient-right" aria-hidden="true" />

      {/* Sticky Glass Navbar */}
      <header className="lp-nav">
        <div className="lp-container lp-nav-inner">
          <Link href="/" className="brand brand-link">
            <div className="brand-mark">
              B<span>•</span>
            </div>
            <div>
              <strong style={{ color: "#f3faf5" }}>BIOMECHANICS COACH</strong>
              <small style={{ color: "#8fb3a1" }}>SOICT • HUST • AI FITNESS PLATFORM</small>
            </div>
          </Link>

          <nav className="lp-nav-links" aria-label="Điều hướng">
            <a href="#pillars">Kiến trúc 3 tầng</a>
            <a href="#exercises">Thư viện bài tập</a>
            <a href="#sandbox">Mô phỏng v1.0</a>
            <a href="#roadmap">Lộ trình phát triển</a>
            <a href="#faq">Hỏi đáp</a>
          </nav>

          <div className="lp-nav-actions">
            {user ? (
              <>
                <Link href="/live" className="lp-btn-glass">
                  Gương Live
                </Link>
                <Link href="/dashboard" className="lp-btn-lime-sm">
                  Vào Dashboard →
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className="lp-btn-glass">
                  Đăng nhập
                </Link>
                <Link href="/register" className="lp-btn-lime-sm">
                  Đăng ký miễn phí
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="lp-main">
        {/* HERO SECTION */}
        <section className="lp-hero">
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <div className="lp-badge-top">
                <i />
                <span>NỀN TẢNG SINH CƠ HỌC AI • VER 1.0 (SQUAT) → ĐA BÀI TẬP</span>
              </div>

              <h1>
                Phân tích chuyển động Gym bằng{" "}
                <span className="lp-gradient-text">Computer Vision &amp; HLV AI Agent</span>
              </h1>

              <p className="lp-hero-desc">
                <b>AI Biomechanics Coach</b> là nền tảng phân tích kỹ thuật tập luyện đa bài tập — khởi đầu ở{" "}
                <b>phiên bản v1.0 (Project III)</b> với bài tập <b>Squat</b> đã kiểm chứng chuyên sâu, hướng tới hệ sinh thái
                toàn thân (<i>Deadlift, Lunge, Push-up, Overhead Press</i>) cho <b>Đồ án Tốt nghiệp</b>.
              </p>

              <div className="lp-cta-group">
                <Link href={user ? "/dashboard" : "/register"} className="lp-btn-primary-glow">
                  <span>{user ? "Mở Dashboard theo dõi" : "Trải nghiệm bản v1.0 ngay"}</span>
                  <b>→</b>
                </Link>
                <a href="#exercises" className="lp-btn-outline-dark">
                  Xem thư viện bài tập &amp; Lộ trình ↓
                </a>
              </div>

              <div className="lp-hero-trust">
                <span>✓ Lõi 33 khớp dùng chung đa bài tập</span>
                <span>✓ Gương tập Webcam (/live)</span>
                <span>✓ HLV AI bám sát số đo thật</span>
              </div>
            </div>

            <div className="lp-hero-3d-col">
              <HeroBiomechanics3D />
              <p className="lp-3d-hint">Rê chuột để xoay mô hình 3D • Nhấn để phát xung quét động học</p>
            </div>
          </div>
        </section>

        {/* 3 PILLARS WITH 3D TILT CARDS */}
        <section id="pillars" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">KIẾN TRÚC LÕI MỞ RỘNG ĐA BÀI TẬP</span>
                <h2>Một động cơ 3 tầng — sẵn sàng cho mọi bài tập sức mạnh</h2>
                <p>
                  Thay vì viết mã cứng cho từng bài tập, hệ thống tách biệt hoàn toàn lớp trích xuất khung xương, bộ cấu hình
                  luật sinh cơ học (JSON) và trợ lý HLV AI để mở rộng bài tập mới nhanh chóng, minh bạch.
                </p>
              </div>
            </ScrollReveal>

            <div className="lp-pillars-grid">
              {PILLARS.map((p, idx) => (
                <ScrollReveal key={p.num} delay={idx * 90}>
                  <TiltCard3D className={`lp-pillar-card ${p.accent}`}>
                    <div className="lp-pillar-top-bar" />
                    <div className="lp-pillar-watermark">{p.num}</div>
                    <div className="lp-pillar-meta">
                      <span className="lp-pillar-tag">{p.tag}</span>
                      <span className="lp-pillar-badge">{p.badge}</span>
                    </div>
                    <h3>{p.title}</h3>
                    <p>{p.desc}</p>
                  </TiltCard3D>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* EXERCISE LIBRARY SECTION (v1.0 LIVE -> v2.0 GRADUATION THESIS) */}
        <section id="exercises" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">THƯ VIỆN BÀI TẬP &amp; PHẠM VI MỞ RỘNG</span>
                <h2>Khởi đầu chuẩn sâu với Squat v1.0, mở rộng toàn thân cho Đồ án Tốt nghiệp</h2>
                <p>
                  Mỗi bài tập đều đi qua quy trình chuẩn hóa: chọn bộ khớp mục tiêu, kiểm chứng định lượng trên tập dữ liệu
                  mở và tích hợp vào cùng một không gian Studio &amp; Dashboard.
                </p>
              </div>
            </ScrollReveal>

            <div className="lp-exercise-grid">
              {EXERCISES.map((ex, idx) => (
                <ScrollReveal key={ex.code} delay={idx * 80}>
                  <div className={`lp-ex-card ${ex.status}`}>
                    <div className="lp-ex-top">
                      <span className="lp-ex-code">{ex.code}</span>
                      <span className={`lp-ex-badge ${ex.status}`}>{ex.badge}</span>
                    </div>
                    <h3>{ex.name}</h3>
                    <p className="lp-ex-desc">{ex.desc}</p>
                    <div className="lp-ex-metrics">
                      <span>Chỉ số trọng tâm:</span>
                      <b>{ex.metrics}</b>
                    </div>
                    {ex.status === "live" && (
                      <Link href={user ? "/studio" : "/register"} className="lp-ex-cta">
                        Thử phân tích Squat ngay →
                      </Link>
                    )}
                  </div>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* INTERACTIVE LIVE SANDBOX */}
        <section id="sandbox" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">MÔ PHỎNG TƯƠNG TÁC • BÀI TẬP MẪU v1.0 (SQUAT)</span>
                <h2>Trải nghiệm cách AI đọc lỗi và giải thích trong 5 giây</h2>
                <p>
                  Bấm chuyển giữa 3 tình huống mẫu bên dưới để xem khung xương, vòng điểm Form 0–100 và phản hồi tiếng Việt từ
                  HLV AI thay đổi trực tiếp.
                </p>
              </div>
            </ScrollReveal>

            <ScrollReveal delay={100}>
              <LandingSandboxDemo />
            </ScrollReveal>
          </div>
        </section>

        {/* REAL BENCHMARK & SCIENTIFIC HONESTY STRIP */}
        <section className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-metrics-band">
                {METRICS.map((m) => (
                  <div key={m.label} className="lp-metric-cell">
                    <div className="lp-metric-val">
                      <strong>{m.value}</strong>
                      <span>{m.unit}</span>
                    </div>
                    <p>{m.label}</p>
                  </div>
                ))}
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* ROADMAP: PROJECT III -> GRADUATION THESIS */}
        <section id="roadmap" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">LỘ TRÌNH PHÁT TRIỂN SẢN PHẨM</span>
                <h2>Từ Project III đến Đồ án Tốt nghiệp hoàn chỉnh</h2>
                <p>
                  Kiến trúc được thiết kế ngay từ đầu để kế thừa trọn vẹn mã nguồn, cơ sở dữ liệu và chuẩn kiểm thử khi mở
                  rộng sang hệ thống huấn luyện đa bài tập.
                </p>
              </div>
            </ScrollReveal>

            <div className="lp-roadmap-grid">
              {ROADMAP.map((r, idx) => (
                <ScrollReveal key={r.phase} delay={idx * 90}>
                  <div className={`lp-roadmap-card ${r.status}`}>
                    <span className="lp-roadmap-phase">{r.phase}</span>
                    <h3>{r.title}</h3>
                    <ul>
                      {r.points.map((pt) => (
                        <li key={pt}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="lp-section">
          <div className="lp-container lp-faq-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">CÂU HỎI THƯỜNG GẶP</span>
                <h2>Minh bạch về phạm vi, công nghệ &amp; giới hạn</h2>
              </div>
            </ScrollReveal>
            <ScrollReveal delay={80}>
              <FaqAccordion />
            </ScrollReveal>
          </div>
        </section>

        {/* FINAL CTA BANNER */}
        <section className="lp-section lp-cta-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-final-cta">
                <div>
                  <span className="lp-eyebrow">TRẢI NGHIỆM PHIÊN BẢN v1.0</span>
                  <h2>Bắt đầu theo dõi kỹ thuật tập luyện bằng dữ liệu thật</h2>
                  <p>
                    Đăng ký tài khoản cục bộ trong 20 giây để dùng thử Studio phân tích, Trợ lý HLV AI và Gương tập Webcam
                    trực tiếp ngay trên máy của bạn.
                  </p>
                </div>
                <div className="lp-cta-group" style={{ marginTop: 0 }}>
                  <Link href={user ? "/studio" : "/register"} className="lp-btn-primary-glow">
                    <span>{user ? "Mở Studio phân tích" : "Đăng ký miễn phí"}</span>
                    <b>→</b>
                  </Link>
                  <Link href={user ? "/live" : "/login"} className="lp-btn-outline-dark">
                    {user ? "Mở Gương Webcam" : "Đăng nhập"}
                  </Link>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <span>
            <b>AI BIOMECHANICS COACH</b> • Project III → Đồ án Tốt nghiệp — Trường CNTT &amp; TT (SoICT), ĐHBK Hà Nội
          </span>
          <span>Ngưỡng đánh giá ở mức thử nghiệm nghiên cứu, không thay thế tư vấn hay chẩn đoán y khoa.</span>
        </div>
      </footer>
    </div>
  );
}
