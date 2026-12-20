"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "../components/BrandLogo";
import { FaqAccordion } from "../components/landing/FaqAccordion";
import { HeroBiomechanics3D } from "../components/landing/HeroBiomechanics3D";
import { LandingSandboxDemo } from "../components/landing/LandingSandboxDemo";
import { ScrollReveal } from "../components/landing/ScrollReveal";
import { SpatialConstellationCanvas } from "../components/landing/SpatialConstellationCanvas";
import { TiltCard3D } from "../components/landing/TiltCard3D";
import { fetchCurrentUser, type User } from "../lib/auth";

type Lang = "vi" | "en";
type Theme = "dark" | "light";

const COPY = {
  vi: {
    nav: [
      { id: "hero", label: "Tổng quan" },
      { id: "pillars", label: "Kiến trúc" },
      { id: "exercises", label: "Bài tập" },
      { id: "sandbox", label: "Mô phỏng" },
      { id: "roadmap", label: "Lộ trình" },
      { id: "faq", label: "FAQ" },
    ],
    login: "Đăng nhập / Đăng ký",
    dashboard: "Dashboard",
    heroBadge: "AI BIOMECHANICS PLATFORM • MULTI-EXERCISE VISION",
    heroTitle1: "Phân tích chuyển động Gym bằng ",
    heroTitleGrad: "Computer Vision & HLV AI",
    heroDesc:
      "Nền tảng phân tích sinh cơ học thời gian thực giúp chuẩn hóa kỹ thuật tập luyện đa bài tập — khởi đầu chuyên sâu với Squat v1.0 và mở rộng toàn thân cho Deadlift, Lunge, Push-up.",
    ctaPrimaryGuest: "Trải nghiệm ngay",
    ctaPrimaryUser: "Vào Dashboard",
    ctaSecondary: "Xem mô phỏng ↓",
    trust: ["✓ 33 khớp 2D/3D", "✓ Gương Webcam Live", "✓ HLV AI bám sát số đo"],
    hint3d: "Rê chuột để xoay 3D • Nhấn để quét động học",
    pillarsEyebrow: "KIẾN TRÚC 3 TẦNG",
    pillarsTitle: "Một lõi sinh cơ học cho mọi bài tập sức mạnh",
    pillarsDesc: "Tách biệt lớp trích xuất khung xương, bộ luật cấu hình JSON và HLV AI để mở rộng nhanh, minh bạch.",
    pillars: [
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
    ],
    exEyebrow: "THƯ VIỆN BÀI TẬP",
    exTitle: "Khởi đầu với Squat v1.0, mở rộng hệ sinh thái toàn thân",
    exDesc: "Mỗi bài tập đều được chuẩn hóa khớp mục tiêu, kiểm chứng định lượng và tích hợp chung vào Studio.",
    exMetricLabel: "Chỉ số trọng tâm:",
    exCta: "Thử phân tích Squat →",
    exercises: [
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
    ],
    sandboxEyebrow: "MÔ PHỎNG TƯƠNG TÁC",
    sandboxTitle: "Cách AI đọc lỗi và giải thích trong 5 giây",
    sandboxDesc: "Chọn 1 trong 3 tình huống mẫu để xem khung xương, vòng điểm Form và phản hồi HLV AI thay đổi trực tiếp.",
    metrics: [
      { value: "33", unit: "khớp 2D/3D", label: "Lõi MediaPipe Heavy dùng chung" },
      { value: "195", unit: "rep chuẩn", label: "Đối chuẩn trên tập REHAB24-6" },
      { value: "162/162", unit: "tests PASS", label: "Kiểm thử tự động Backend & API" },
      { value: "100%", unit: "cục bộ", label: "Xử lý video & webcam riêng tư" },
    ],
    roadEyebrow: "LỘ TRÌNH PHÁT TRIỂN",
    roadTitle: "Từ nền tảng lõi v1.0 đến hệ thống toàn diện",
    roadmap: [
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
    ],
    faqEyebrow: "CÂU HỎI THƯỜNG GẶP",
    faqTitle: "Minh bạch về công nghệ & giới hạn",
    finalEyebrow: "SẴN SÀNG BẮT ĐẦU",
    finalTitle: "Nâng chuẩn kỹ thuật tập luyện bằng dữ liệu thật",
    finalDesc: "Đăng ký cục bộ trong 20 giây để mở Studio phân tích, HLV AI và Gương Webcam trực tiếp.",
    finalCta1Guest: "Đăng ký miễn phí",
    finalCta1User: "Mở Studio",
    finalCta2Guest: "Đăng nhập",
    finalCta2User: "Gương Webcam",
    footerRight: "Hệ thống hỗ trợ tham khảo kỹ thuật tập luyện, không thay thế chẩn đoán y khoa.",
  },
  en: {
    nav: [
      { id: "hero", label: "Overview" },
      { id: "pillars", label: "Architecture" },
      { id: "exercises", label: "Exercises" },
      { id: "sandbox", label: "Sandbox" },
      { id: "roadmap", label: "Roadmap" },
      { id: "faq", label: "FAQ" },
    ],
    login: "Sign in / Sign up",
    dashboard: "Dashboard",
    heroBadge: "AI BIOMECHANICS PLATFORM • MULTI-EXERCISE VISION",
    heroTitle1: "Analyze Gym Movement with ",
    heroTitleGrad: "Computer Vision & AI Coach",
    heroDesc:
      "Real-time biomechanics platform built to standardize multi-exercise strength training — launching with validated Squat v1.0 and scaling to Deadlift, Lunge, and Push-up.",
    ctaPrimaryGuest: "Try it now",
    ctaPrimaryUser: "Open Dashboard",
    ctaSecondary: "Interactive Demo ↓",
    trust: ["✓ 33 2D/3D Keypoints", "✓ Live Webcam Mirror", "✓ JSON-Grounded AI Coach"],
    hint3d: "Hover to tilt 3D rig • Click to trigger scan pulse",
    pillarsEyebrow: "3-LAYER ARCHITECTURE",
    pillarsTitle: "One biomechanics engine built for every lift",
    pillarsDesc: "Decoupled pose estimation, JSON-configurable kinematic rules, and grounded AI coaching for rapid expansion.",
    pillars: [
      {
        num: "01",
        tag: "COMPUTER VISION",
        badge: "MediaPipe 33 Joints",
        title: "Precision Skeleton & Live Overlay",
        desc: "Extracts 33 2D/3D landmarks per frame, filters visibility noise, and draws color-coded live skeletons over video.",
        accent: "accent-lime",
      },
      {
        num: "02",
        tag: "BIOMECHANICS ENGINE",
        badge: "Multi-Exercise Config",
        title: "Joint Angles & Rep Segmentation",
        desc: "Zero-phase Savitzky-Golay smoothing, automatic phase detection, angular velocity, smoothness, and fatigue tracking.",
        accent: "accent-emerald",
      },
      {
        num: "03",
        tag: "AI COACH AGENT",
        badge: "Gemini / OpenAI",
        title: "1-on-1 Grounded Form Coaching",
        desc: "Translates kinematic JSON into plain 5-second feedback, tracks longitudinal progress, and powers Live Webcam mode.",
        accent: "accent-cyan",
      },
    ],
    exEyebrow: "EXERCISE LIBRARY",
    exTitle: "Starting with Squat v1.0, scaling to full-body strength",
    exDesc: "Every exercise follows a rigorous validation pipeline and plugs directly into the unified Studio & Dashboard.",
    exMetricLabel: "Key Metrics:",
    exCta: "Analyze Squat Now →",
    exercises: [
      {
        code: "SQUAT",
        name: "Barbell & Bodyweight Squat",
        status: "live" as const,
        badge: "v1.0 • Live",
        metrics: "Knee Depth · Trunk Lean · Trunk–Shin · Tempo",
        desc: "Full Analysis Studio, Live Webcam Mirror, and quantitative validation on the REHAB24-6 benchmark.",
      },
      {
        code: "DEADLIFT",
        name: "Conventional & Romanian Deadlift",
        status: "planned" as const,
        badge: "v2.0 • Expanding",
        metrics: "Hip Hinge · Spine Neutrality · Bar Path",
        desc: "Early detection of lumbar rounding, premature hip rise, and center-of-mass drift under load.",
      },
      {
        code: "LUNGE",
        name: "Lunge & Bulgarian Split Squat",
        status: "planned" as const,
        badge: "v2.0 • Expanding",
        metrics: "Left–Right Symmetry · Knee Valgus",
        desc: "Multi-angle front and diagonal tracking for unilateral lower-body stability.",
      },
      {
        code: "UPPER",
        name: "Push-up & Overhead Press",
        status: "planned" as const,
        badge: "v2.0 • Expanding",
        metrics: "Elbow Path · Core Sag · Vertical Press",
        desc: "Completing a full-body strength suite powered by the same 33-joint Pose core and AI Coach.",
      },
    ],
    sandboxEyebrow: "INTERACTIVE SANDBOX",
    sandboxTitle: "See how AI detects form cues in 5 seconds",
    sandboxDesc: "Switch between 3 realistic scenarios to watch the skeleton, Form Score ring, and AI Coach respond live.",
    metrics: [
      { value: "33", unit: "2D/3D joints", label: "Shared MediaPipe Heavy Pose core" },
      { value: "195", unit: "reps", label: "Benchmarked on REHAB24-6 dataset" },
      { value: "162/162", unit: "tests PASS", label: "Automated Backend & API test suite" },
      { value: "100%", unit: "local", label: "Private local video & webcam processing" },
    ],
    roadEyebrow: "PRODUCT ROADMAP",
    roadTitle: "From v1.0 core engine to full multi-exercise platform",
    roadmap: [
      {
        phase: "PHASE 01 • LIVE",
        status: "active" as const,
        title: "Biomechanics Core & Squat v1.0",
        points: [
          "3-layer architecture: 33-joint CV, Kinematics FSM & Grounded AI Coach.",
          "Validated on REHAB24-6 with 162/162 passing automated tests.",
          "Launched Analysis Studio, Progress Dashboard, and Live Webcam Mirror.",
        ],
      },
      {
        phase: "PHASE 02 • EXPANSION",
        status: "next" as const,
        title: "Multi-Exercise & Multi-Angle",
        points: [
          "Config packs for Deadlift, Lunge, Push-up, and Overhead Press.",
          "Automatic exercise classification and front-view Knee Valgus tracking.",
          "Sports-science RAG knowledge base for deeper AI Coach answers.",
        ],
      },
      {
        phase: "PHASE 03 • FULL PLATFORM",
        status: "future" as const,
        title: "3D Interactive Twin & Personalization",
        points: [
          "360° 3D skeleton replay side-by-side against reference form.",
          "Personalized progression plans from longitudinal session history.",
          "Mobile-optimized real-time inference for everyday gym sessions.",
        ],
      },
    ],
    faqEyebrow: "FREQUENTLY ASKED QUESTIONS",
    faqTitle: "Transparent technology & scope",
    finalEyebrow: "READY TO START",
    finalTitle: "Elevate your lifting form with real kinematic data",
    finalDesc: "Create a local account in 20 seconds to unlock Analysis Studio, AI Coach, and Live Webcam Mirror.",
    finalCta1Guest: "Create free account",
    finalCta1User: "Open Studio",
    finalCta2Guest: "Sign in",
    finalCta2User: "Live Mirror",
    footerRight: "Experimental technique reference tool — not a substitute for medical diagnosis.",
  },
};

export default function LandingPage() {
  const [user, setUser] = useState<User | null>(null);
  const [lang, setLang] = useState<Lang>("vi");
  const [theme, setTheme] = useState<Theme>("dark");
  const [activeSec, setActiveSec] = useState("hero");
  const [scrollPct, setScrollPct] = useState(0);
  const navRef = useRef<HTMLElement>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  const t = COPY[lang];

  useEffect(() => {
    fetchCurrentUser().then(setUser);
    try {
      const savedTheme = window.localStorage.getItem("biomechanics:theme");
      if (savedTheme === "light" || savedTheme === "dark") setTheme(savedTheme);
      const savedLang = window.localStorage.getItem("biomechanics:lang");
      if (savedLang === "vi" || savedLang === "en") setLang(savedLang);
    } catch {}
  }, []);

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
      const next = prev === "vi" ? "en" : "vi";
      try {
        window.localStorage.setItem("biomechanics:lang", next);
      } catch {}
      return next;
    });
  }

  useEffect(() => {
    const onScroll = () => {
      const docH = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(docH > 0 ? Math.min(100, Math.max(0, (window.scrollY / docH) * 100)) : 0);

      const offset = 150;
      let current = "hero";
      for (const item of COPY.vi.nav) {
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
  }, [activeSec, lang]);

  function scrollToSection(e: React.MouseEvent, id: string) {
    e.preventDefault();
    setActiveSec(id);
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 82;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  return (
    <div className={`lp-dark-root ${theme === "light" ? "lp-light" : ""}`}>
      <SpatialConstellationCanvas />

      <div className="lp-ambient-top" aria-hidden="true" />
      <div className="lp-ambient-left" aria-hidden="true" />
      <div className="lp-ambient-right" aria-hidden="true" />

      {/* Sticky Glass Navbar: Brand | Centered Sliding Nav | Lang + Theme + Sign In */}
      <header className="lp-nav">
        <div className="lp-nav-inner">
          <Link href="/" className="brand brand-link lp-brand-nowrap">
            <BrandLogo size={40} />
            <div>
              <strong className="lp-brand-title">BIOMECHANICS COACH</strong>
              <small className="lp-brand-sub">AI FITNESS PLATFORM</small>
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
            {t.nav.map((item) => (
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
            <button
              type="button"
              className="lp-util-btn lp-lang-btn"
              onClick={toggleLang}
              title={lang === "vi" ? "Switch to English" : "Chuyển sang Tiếng Việt"}
              aria-label="Chuyển đổi ngôn ngữ"
            >
              <span className={lang === "vi" ? "on" : ""}>VI</span>
              <i>/</i>
              <span className={lang === "en" ? "on" : ""}>EN</span>
            </button>

            <button
              type="button"
              className="lp-util-btn lp-theme-btn"
              onClick={toggleTheme}
              title={theme === "dark" ? "Chế độ sáng" : "Chế độ tối"}
              aria-label="Chuyển chế độ sáng tối"
            >
              {theme === "dark" ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>

            <span className="lp-nav-sep" aria-hidden="true" />

            <Link href={user ? "/dashboard" : "/login"} className="lp-nav-cta-pro">
              <span>{user ? t.dashboard : t.login}</span>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3.5 8h9m0 0-3.5-3.5M12.5 8 9 11.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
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
              transform: `translateY(${t.nav.findIndex((i) => i.id === activeSec) * 34}px)`,
            }}
          />
          {t.nav.map((item) => (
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
                <span>{t.heroBadge}</span>
              </div>

              <h1>
                {t.heroTitle1}
                <span className="lp-gradient-text">{t.heroTitleGrad}</span>
              </h1>

              <p className="lp-hero-desc">{t.heroDesc}</p>

              <div className="lp-cta-group">
                <Link href={user ? "/dashboard" : "/register"} className="lp-btn-primary-glow">
                  <span>{user ? t.ctaPrimaryUser : t.ctaPrimaryGuest}</span>
                  <b>→</b>
                </Link>
                <a href="#sandbox" className="lp-btn-outline-dark" onClick={(e) => scrollToSection(e, "sandbox")}>
                  {t.ctaSecondary}
                </a>
              </div>

              <div className="lp-hero-trust">
                {t.trust.map((item) => (
                  <span key={item}>{item}</span>
                ))}
              </div>
            </div>

            <div className="lp-hero-3d-col">
              <HeroBiomechanics3D />
              <p className="lp-3d-hint">{t.hint3d}</p>
            </div>
          </div>
        </section>

        {/* 3 PILLARS */}
        <section id="pillars" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">{t.pillarsEyebrow}</span>
                <h2>{t.pillarsTitle}</h2>
                <p>{t.pillarsDesc}</p>
              </div>
            </ScrollReveal>

            <div className="lp-pillars-grid">
              {t.pillars.map((p, idx) => (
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
                <span className="lp-eyebrow">{t.exEyebrow}</span>
                <h2>{t.exTitle}</h2>
                <p>{t.exDesc}</p>
              </div>
            </ScrollReveal>

            <div className="lp-exercise-grid">
              {t.exercises.map((ex, idx) => (
                <ScrollReveal key={ex.code} delay={idx * 80}>
                  <div className={`lp-ex-card ${ex.status}`}>
                    <div className="lp-ex-top">
                      <span className="lp-ex-code">{ex.code}</span>
                      <span className={`lp-ex-badge ${ex.status}`}>{ex.badge}</span>
                    </div>
                    <h3>{ex.name}</h3>
                    <p className="lp-ex-desc">{ex.desc}</p>
                    <div className="lp-ex-metrics">
                      <span>{t.exMetricLabel}</span>
                      <b>{ex.metrics}</b>
                    </div>
                    {ex.status === "live" && (
                      <Link href={user ? "/studio" : "/register"} className="lp-ex-cta">
                        {t.exCta}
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
                <span className="lp-eyebrow">{t.sandboxEyebrow}</span>
                <h2>{t.sandboxTitle}</h2>
                <p>{t.sandboxDesc}</p>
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
                {t.metrics.map((m) => (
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
                <span className="lp-eyebrow">{t.roadEyebrow}</span>
                <h2>{t.roadTitle}</h2>
              </div>
            </ScrollReveal>

            <div className="lp-roadmap-grid">
              {t.roadmap.map((r, idx) => (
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
                <span className="lp-eyebrow">{t.faqEyebrow}</span>
                <h2>{t.faqTitle}</h2>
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
                  <span className="lp-eyebrow">{t.finalEyebrow}</span>
                  <h2>{t.finalTitle}</h2>
                  <p>{t.finalDesc}</p>
                </div>
                <div className="lp-cta-group" style={{ marginTop: 0 }}>
                  <Link href={user ? "/studio" : "/register"} className="lp-btn-primary-glow">
                    <span>{user ? t.finalCta1User : t.finalCta1Guest}</span>
                    <b>→</b>
                  </Link>
                  <Link href={user ? "/live" : "/login"} className="lp-btn-outline-dark">
                    {user ? t.finalCta2User : t.finalCta2Guest}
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
            <b>AI BIOMECHANICS COACH</b> • SoICT — Hanoi University of Science and Technology
          </span>
          <span>{t.footerRight}</span>
        </div>
      </footer>
    </div>
  );
}
