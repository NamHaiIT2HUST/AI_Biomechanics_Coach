"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FaqAccordion } from "../components/landing/FaqAccordion";
import { HeroBiomechanics3D } from "../components/landing/HeroBiomechanics3D";
import { LandingSandboxDemo } from "../components/landing/LandingSandboxDemo";
import { ScrollReveal } from "../components/landing/ScrollReveal";
import { SpatialConstellationCanvas } from "../components/landing/SpatialConstellationCanvas";
import { TiltCard3D } from "../components/landing/TiltCard3D";
import { fetchCurrentUser, type User } from "../lib/auth";

const NAV_ITEMS = [
  { id: "hero", label: "Tổng quan" },
  { id: "pillars", label: "Kiến trúc" },
  { id: "exercises", label: "Bài tập" },
  { id: "sandbox", label: "Mô phỏng" },
  { id: "roadmap", label: "Lộ trình" },
  { id: "faq", label: "FAQ" },
];

const PILLARS = [
  {
    num: "01",
    tag: "COMPUTER VISION",
    badge: "MediaPipe 33 Khớp",
    title: "Nhận diện khung xương chính xác",
    desc: "Trích xuất 33 khớp 2D/3D từng khung hình, tự lọc nhiễu độ rõ và vẽ khung xương đổi màu trực tiếp trên video.",
    accent: "accent-lime",
  },
  {
    num: "02",
    tag: "BIOMECHANICS ENGINE",
    badge: "Cấu hình đa bài tập",
    title: "Đo góc khớp & Phân đoạn Rep",
    desc: "Lọc Savitzky-Golay không trễ pha, tách pha tự động, đo góc gối, ngả thân, vận tốc và nhận diện mỏi cuối set.",
    accent: "accent-emerald",
  },
  {
    num: "03",
    tag: "AI COACH AGENT",
    badge: "Gemini / OpenAI",
    title: "Tư vấn 1-1 bám sát số đo thật",
    desc: "Chuyển hóa dữ liệu JSON thành nhận xét dễ hiểu trong 5 giây, kèm theo dõi lịch sử cá nhân và gương Webcam trực tiếp.",
    accent: "accent-cyan",
  },
];

const EXERCISES = [
  {
    code: "SQUAT",
    name: "Barbell & Bodyweight Squat",
    status: "live" as const,
    badge: "v1.0 • Hoạt động",
    metrics: "Độ sâu gối · Ngả thân · Thân–ống chân · Tempo",
    desc: "Đã hoàn thiện Studio phân tích, Gương Live Webcam và kiểm chứng định lượng trên tập REHAB24-6.",
  },
  {
    code: "DEADLIFT",
    name: "Conventional & Romanian Deadlift",
    status: "planned" as const,
    badge: "v2.0 • Mở rộng",
    metrics: "Bản lề hông · Trục cột sống · Quỹ đạo tạ",
    desc: "Cảnh báo sớm lỗi cong lưng dưới, kéo hông sớm và mất ổn định trọng tâm khi nâng tải.",
  },
  {
    code: "LUNGE",
    name: "Lunge & Bulgarian Split Squat",
    status: "planned" as const,
    badge: "v2.0 • Mở rộng",
    metrics: "Cân bằng trái–phải · Độ lệch gối (Valgus)",
    desc: "Đánh giá đối xứng hai chân kết hợp góc quay chính diện và góc chéo.",
  },
  {
    code: "UPPER",
    name: "Push-up & Overhead Press",
    status: "planned" as const,
    badge: "v2.0 • Mở rộng",
    metrics: "Góc khuỷu tay · Độ võng lưng · Trục đẩy vai",
    desc: "Hoàn thiện hệ sinh thái toàn thân trên cùng lõi Pose 33 khớp và AI Coach Agent.",
  },
];

const ROADMAP = [
  {
    phase: "GIAI ĐOẠN 01 • HIỆN TẠI",
    status: "active" as const,
    title: "Lõi sinh cơ học & Squat v1.0",
    points: [
      "Hoàn thiện kiến trúc 3 tầng: CV 33 khớp, Kinematics FSM & AI Coach Agent.",
      "Kiểm chứng trên tập REHAB24-6 với 162/162 kiểm thử tự động đạt chuẩn.",
      "Ra mắt Studio phân tích, Dashboard cá nhân và Gương Live Webcam.",
    ],
  },
  {
    phase: "GIAI ĐOẠN 02 • MỞ RỘNG",
    status: "next" as const,
    title: "Đa bài tập & Đa góc quay",
    points: [
      "Triển khai cấu hình cho Deadlift, Lunge, Push-up và Overhead Press.",
      "Tự động phân loại bài tập và phát hiện lỗi góc chính diện (Knee Valgus).",
      "Tích hợp kho tri thức RAG y văn thể thao cho HLV AI.",
    ],
  },
  {
    phase: "GIAI ĐOẠN 03 • TOÀN DIỆN",
    status: "future" as const,
    title: "Mô phỏng 3D & Cá nhân hóa",
    points: [
      "Tái dựng khung xương 3D xoay 360° so sánh trực tiếp với form mẫu.",
      "Lộ trình cải thiện kỹ thuật cá nhân hóa theo lịch sử tập luyện dài hạn.",
      "Tối ưu thời gian thực trên thiết bị di động tại phòng gym.",
    ],
  },
];

const METRICS = [
  { value: "33", unit: "khớp 2D/3D", label: "Lõi MediaPipe Heavy dùng chung" },
  { value: "195", unit: "rep chuẩn", label: "Đối chuẩn trên tập REHAB24-6" },
  { value: "162/162", unit: "tests PASS", label: "Kiểm thử tự động Backend & API" },
  { value: "100%", unit: "cục bộ", label: "Xử lý video & webcam riêng tư" },
];

export default function LandingPage() {
  const [user, setUser] = useState<User | null>(null);
  const [activeSec, setActiveSec] = useState("hero");
  const [scrollPct, setScrollPct] = useState(0);
  const navRef = useRef<HTMLElement>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  useEffect(() => {
    fetchCurrentUser().then(setUser);
  }, []);

  // Track active section + top scroll progress bar
  useEffect(() => {
    const onScroll = () => {
      const docH = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(docH > 0 ? Math.min(100, Math.max(0, (window.scrollY / docH) * 100)) : 0);

      const offset = 150;
      let current = "hero";
      for (const item of NAV_ITEMS) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= offset) {
          current = item.id;
        }
      }
      setActiveSec(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Update sliding pill position smoothly whenever activeSec or window width changes
  useEffect(() => {
    const updatePill = () => {
      const navEl = navRef.current;
      const activeEl = linkRefs.current[activeSec];
      if (!navEl || !activeEl) return;
      const navRect = navEl.getBoundingClientRect();
      const actRect = activeEl.getBoundingClientRect();
      setPill({
        left: actRect.left - navRect.left,
        width: actRect.width,
        ready: true,
      });
    };
    updatePill();
    window.addEventListener("resize", updatePill);
    return () => window.removeEventListener("resize", updatePill);
  }, [activeSec]);

  function scrollToSection(e: React.MouseEvent, id: string) {
    e.preventDefault();
    setActiveSec(id);
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 82;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  return (
    <div className="lp-dark-root">
      <SpatialConstellationCanvas />

      <div className="lp-ambient-top" aria-hidden="true" />
      <div className="lp-ambient-left" aria-hidden="true" />
      <div className="lp-ambient-right" aria-hidden="true" />

      {/* Sticky Glass Navbar with Sliding Pill + Scroll Progress */}
      <header className="lp-nav">
        <div className="lp-container lp-nav-inner">
          <Link href="/" className="brand brand-link lp-brand-nowrap">
            <div className="brand-mark">
              B<span>•</span>
            </div>
            <div>
              <strong style={{ color: "#f3faf5" }}>BIOMECHANICS COACH</strong>
              <small style={{ color: "#8fb3a1" }}>AI FITNESS PLATFORM</small>
            </div>
          </Link>

          <nav ref={navRef} className="lp-nav-links" aria-label="Điều hướng">
            <span
              className="lp-nav-slider"
              style={{
                opacity: pill.ready ? 1 : 0,
                transform: `translateX(${pill.left}px)`,
                width: `${pill.width}px`,
              }}
              aria-hidden="true"
            />
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                ref={(el) => {
                  linkRefs.current[item.id] = el;
                }}
                href={`#${item.id}`}
                className={activeSec === item.id ? "active" : ""}
                onClick={(e) => scrollToSection(e, item.id)}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="lp-nav-actions">
            {user ? (
              <>
                <Link href="/live" className="lp-btn-glass">
                  Gương Live
                </Link>
                <Link href="/dashboard" className="lp-btn-lime-sm">
                  Dashboard →
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className="lp-btn-glass">
                  Đăng nhập
                </Link>
                <Link href="/register" className="lp-btn-lime-sm">
                  Bắt đầu
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="lp-scroll-progress" style={{ width: `${scrollPct}%` }} aria-hidden="true" />
      </header>

      {/* Floating Right-Edge Vertical Section Slider */}
      <aside className="lp-side-rail" aria-label="Thanh trượt mục lục">
        <div className="lp-side-rail-track">
          <div
            className="lp-side-rail-thumb"
            style={{
              transform: `translateY(${NAV_ITEMS.findIndex((i) => i.id === activeSec) * 34}px)`,
            }}
          />
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`lp-side-rail-dot ${activeSec === item.id ? "active" : ""}`}
              onClick={(e) => scrollToSection(e, item.id)}
              title={item.label}
              aria-label={item.label}
            >
              <span className="lp-side-rail-tip">{item.label}</span>
            </button>
          ))}
        </div>
      </aside>

      <main className="lp-main">
        {/* HERO SECTION */}
        <section id="hero" className="lp-hero">
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <div className="lp-badge-top">
                <i />
                <span>AI BIOMECHANICS PLATFORM • MULTI-EXERCISE VISION</span>
              </div>

              <h1>
                Phân tích chuyển động Gym bằng{" "}
                <span className="lp-gradient-text">Computer Vision &amp; HLV AI</span>
              </h1>

              <p className="lp-hero-desc">
                Nền tảng phân tích sinh cơ học thời gian thực giúp chuẩn hóa kỹ thuật tập luyện đa bài tập — khởi đầu chuyên
                sâu với <b>Squat v1.0</b> và mở rộng toàn thân cho <i>Deadlift, Lunge, Push-up</i>.
              </p>

              <div className="lp-cta-group">
                <Link href={user ? "/dashboard" : "/register"} className="lp-btn-primary-glow">
                  <span>{user ? "Vào Dashboard" : "Trải nghiệm ngay"}</span>
                  <b>→</b>
                </Link>
                <a href="#sandbox" className="lp-btn-outline-dark" onClick={(e) => scrollToSection(e, "sandbox")}>
                  Xem mô phỏng ↓
                </a>
              </div>

              <div className="lp-hero-trust">
                <span>✓ 33 khớp 2D/3D</span>
                <span>✓ Gương Webcam Live</span>
                <span>✓ HLV AI bám sát số đo</span>
              </div>
            </div>

            <div className="lp-hero-3d-col">
              <HeroBiomechanics3D />
              <p className="lp-3d-hint">Rê chuột để xoay 3D • Nhấn để quét động học</p>
            </div>
          </div>
        </section>

        {/* 3 PILLARS */}
        <section id="pillars" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">KIẾN TRÚC 3 TẦNG</span>
                <h2>Một lõi sinh cơ học cho mọi bài tập sức mạnh</h2>
                <p>Tách biệt lớp trích xuất khung xương, bộ luật cấu hình JSON và HLV AI để mở rộng nhanh, minh bạch.</p>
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

        {/* EXERCISE LIBRARY */}
        <section id="exercises" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">THƯ VIỆN BÀI TẬP</span>
                <h2>Khởi đầu với Squat v1.0, mở rộng hệ sinh thái toàn thân</h2>
                <p>Mỗi bài tập đều được chuẩn hóa khớp mục tiêu, kiểm chứng định lượng và tích hợp chung vào Studio.</p>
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
                        Thử phân tích Squat →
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
                <span className="lp-eyebrow">MÔ PHỎNG TƯƠNG TÁC</span>
                <h2>Cách AI đọc lỗi và giải thích trong 5 giây</h2>
                <p>Chọn 1 trong 3 tình huống mẫu để xem khung xương, vòng điểm Form và phản hồi HLV AI thay đổi trực tiếp.</p>
              </div>
            </ScrollReveal>

            <ScrollReveal delay={90}>
              <LandingSandboxDemo />
            </ScrollReveal>
          </div>
        </section>

        {/* METRICS BAND */}
        <section className="lp-section lp-section-tight">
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

        {/* ROADMAP */}
        <section id="roadmap" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">LỘ TRÌNH PHÁT TRIỂN</span>
                <h2>Từ nền tảng lõi v1.0 đến hệ thống toàn diện</h2>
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
                <h2>Minh bạch về công nghệ &amp; giới hạn</h2>
              </div>
            </ScrollReveal>
            <ScrollReveal delay={80}>
              <FaqAccordion />
            </ScrollReveal>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="lp-section lp-cta-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-final-cta">
                <div>
                  <span className="lp-eyebrow">SẴN SÀNG BẮT ĐẦU</span>
                  <h2>Nâng chuẩn kỹ thuật tập luyện bằng dữ liệu thật</h2>
                  <p>Đăng ký cục bộ trong 20 giây để mở Studio phân tích, HLV AI và Gương Webcam trực tiếp.</p>
                </div>
                <div className="lp-cta-group" style={{ marginTop: 0 }}>
                  <Link href={user ? "/studio" : "/register"} className="lp-btn-primary-glow">
                    <span>{user ? "Mở Studio" : "Đăng ký miễn phí"}</span>
                    <b>→</b>
                  </Link>
                  <Link href={user ? "/live" : "/login"} className="lp-btn-outline-dark">
                    {user ? "Gương Webcam" : "Đăng nhập"}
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
            <b>AI BIOMECHANICS COACH</b> • SoICT — Đại học Bách khoa Hà Nội
          </span>
          <span>Hệ thống hỗ trợ tham khảo kỹ thuật tập luyện, không thay thế chẩn đoán y khoa.</span>
        </div>
      </footer>
    </div>
  );
}
