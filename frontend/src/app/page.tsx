"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BrandLogo } from "../components/BrandLogo";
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
      { id: "benefits", label: "Tính năng" },
      { id: "filming", label: "Cách quay" },
      { id: "pipeline", label: "Quy trình" },
      { id: "demo", label: "Mô phỏng" },
      { id: "trust", label: "Giới hạn" },
      { id: "roadmap", label: "Lộ trình" },
    ],
    login: "Đăng nhập / Đăng ký",
    dashboard: "Không gian tập",
    admin: "Quản trị",
    brandSub: "NỀN TẢNG CƠ SINH HỌC AI",
    heroBadge: "AI BIOMECHANICS COACH • SQUAT v1.0",
    heroTitle1: "AI Biomechanics Coach ",
    heroTitleGrad: "for Squat",
    heroDesc:
      "Tải video Squat của bạn lên để đếm rep tự động, đo góc gối, độ ngả thân, xem khung xương trực tiếp và nhận tóm tắt dễ hiểu từ HLV AI — minh bạch ngưỡng đo và cảnh báo độ tin cậy.",
    ctaPrimaryGuest: "Phân tích video Squat",
    ctaPrimaryUser: "Vào không gian tập",
    ctaSecondary: "Xem mô phỏng ↓",
    trustPills: ["✓ Đếm Rep & đo góc khớp", "✓ Khung xương trực tiếp", "✓ Xử lý 100% cục bộ"],
    hint3d: "Rê chuột để xoay 3D • Nhấn để quét động học",

    // 2. Bạn nhận được gì?
    benEyebrow: "BẠN NHẬN ĐƯỢC GÌ?",
    benTitle: "4 kết quả rõ ràng sau mỗi video Squat",
    benDesc: "Không cần biết chuyên sâu về cơ sinh học — mọi chỉ số đều được trực quan hóa để hiểu ngay trong 5 giây.",
    benefits: [
      {
        code: "ĐẾM REP",
        title: "Đếm số Rep & Tách pha",
        metric: "Hạ xuống · Đáy · Đẩy lên",
        desc: "Tự động phát hiện từng rep hoàn chỉnh, đo thời gian từng pha và đánh dấu mốc đáy trên dòng thời gian video.",
        accent: "accent-lime",
      },
      {
        code: "GÓC GỐI",
        title: "Góc gối tại điểm đáy",
        metric: "Tham chiếu ≤ 100°",
        desc: "Đo góc gập gối nhỏ nhất của mỗi rep giúp bạn biết mình đã xuống đủ sâu hay còn hơi nông.",
        accent: "accent-emerald",
      },
      {
        code: "NGẢ THÂN",
        title: "Độ ngả thân người",
        metric: "Tham chiếu ≤ 45°",
        desc: "Đo độ nghiêng lưng so với trục thẳng đứng, kết hợp so sánh thân–ống chân và dấu hiệu mỏi cuối set.",
        accent: "accent-cyan",
      },
      {
        code: "KHUNG XƯƠNG & AI",
        title: "Khung xương & HLV AI",
        metric: "Khung xương trực tiếp + Chat 1-1",
        desc: "Vẽ khung xương đổi màu trực tiếp trên video, xuất ảnh chụp đáy rep và hỏi đáp 1-1 với HLV AI 3D.",
        accent: "accent-lime",
      },
    ],

    // 3. Cách quay
    filmEyebrow: "CÁCH QUAY ĐỂ CÓ KẾT QUẢ TỐT",
    filmTitle: "4 nguyên tắc quay đơn giản trước khi tập",
    filmDesc: "Chất lượng góc quay quyết định trực tiếp độ chính xác của bộ đo 2D. Chỉ cần chuẩn bị đúng 1 lần:",
    filmingTips: [
      { num: "01", title: "Góc ngang hông (90°)", desc: "Đặt điện thoại vuông góc bên hông để thấy rõ cả vai, hông, gối và cổ chân." },
      { num: "02", title: "Cách người 2 – 3 mét", desc: "Lấy trọn từ đỉnh đầu đến hết bàn chân, kể cả lúc bạn ngồi xuống điểm thấp nhất." },
      { num: "03", title: "Đủ sáng & tránh che khớp", desc: "Tránh ngược sáng cửa sổ; không để bánh tạ hoặc vật cản che mất khớp hông, đầu gối." },
      { num: "04", title: "Cố định máy, ≥ 30 FPS", desc: "Dựng điện thoại cố định (không cầm rung tay), quay 3–10 rep với nhịp bình thường." },
    ],

    // 4. Quy trình xử lý video
    pipeEyebrow: "QUY TRÌNH XỬ LÝ VIDEO",
    pipeTitle: "Từ video thô đến báo cáo kỹ thuật minh bạch",
    pipeline: [
      { step: "01", tag: "POSE ESTIMATION", title: "Trích xuất 33 khớp", desc: "MediaPipe Pose Landmarker Heavy đọc từng khung hình và kiểm tra độ rõ khớp (visibility)." },
      { step: "02", tag: "SIGNAL & ANGLES", title: "Lọc nhiễu & Tính góc", desc: "Lọc Savitzky-Golay không trễ pha để tính góc gối, độ ngả thân, góc ống chân và vận tốc." },
      { step: "03", tag: "REP SEGMENTATION", title: "Tách Rep & Kiểm chứng", desc: "Máy trạng thái FSM tách từng nhịp Squat, hỗ trợ chế độ bổ sung 2 bên đã kiểm chứng." },
      { step: "04", tag: "COACHING & TRACKING", title: "Đối chiếu & Gợi ý AI", desc: "Vẽ khung xương, chụp ảnh bằng chứng điểm đáy, chấm điểm Form và lưu tiến độ cá nhân." },
    ],

    // 5. Demo mô phỏng
    demoEyebrow: "DEMO MÔ PHỎNG CÓ GẮN NHÃN",
    demoTitle: "Xem trước cách hệ thống đọc lỗi và phản hồi",
    demoDesc: "Khu vực dưới đây dùng dữ liệu mô phỏng minh họa để bạn trải nghiệm ngay giao diện phân tích mà chưa cần tải video.",

    // 6. Độ tin cậy và giới hạn
    trustEyebrow: "ĐỘ TIN CẬY VÀ GIỚI HẠN",
    trustTitle: "Trung thực về những gì hệ thống làm tốt — và những gì chưa hứa hẹn",
    trustDesc: "Minh bạch kỹ thuật giúp bạn dùng số đo đúng mục đích và tránh hiểu nhầm như một công cụ chẩn đoán y khoa.",
    verifiedTitle: "Đã nghiên cứu & kiểm chứng",
    verifiedItems: [
      "Nghiên cứu cải thiện bộ đếm rep trên tập dữ liệu chuẩn REHAB24-6 (195 rep Squat, 9 người, chia tập tách người nghiêm ngặt).",
      "Chế độ bổ sung hai bên (opt-in) được đánh giá 1 lần trên tập test độc lập với 0 ca đếm nhầm (0 False Positive).",
      "Tự động phát hiện khung hình thiếu người, khớp rõ thấp hoặc sát mép để gắn cờ thay vì ép kết luận.",
      "Video phân tích và Gương Webcam (/live) xử lý 100% cục bộ, không đẩy hình ảnh cá nhân lên máy chủ ngoài.",
    ],
    limitsTitle: "Giới hạn hiện tại (Chưa cam kết)",
    limitsItems: [
      "Chưa chính xác cho mọi góc quay: Các ngưỡng đo góc hiện tối ưu cho góc bên hông (90°); góc chính diện hoặc chéo mạnh có thể làm biến dạng góc 2D.",
      "Chưa thay thế đánh giá cá nhân hóa tuyệt đối: Tỷ lệ xương đùi/lưng và kiểu Squat (High-bar, Low-bar, Goblet) khác nhau ở mỗi người tập.",
      "Không phải chẩn đoán y khoa hay cam kết an toàn chấn thương: Điểm Form và gợi ý chỉ mang tính tham khảo kỹ thuật.",
    ],

    // 7. Roadmap
    roadEyebrow: "ROADMAP CÁC BÀI TẬP TIẾP THEO",
    roadTitle: "Mở rộng từ Squat v1.0 sang hệ sinh thái toàn thân",
    roadmap: [
      { code: "SQUAT", status: "live" as const, badge: "v1.0 • Đang hoạt động", title: "Barbell & Bodyweight Squat", desc: "Studio video, khung xương trực tiếp, HLV AI 3D và Gương Webcam." },
      { code: "DEADLIFT", status: "planned" as const, badge: "Tiếp theo", title: "Conventional & Romanian Deadlift", desc: "Đo góc bản lề hông (Hip Hinge), trục cột sống và quỹ đạo thanh đòn." },
      { code: "LUNGE", status: "planned" as const, badge: "Tiếp theo", title: "Lunge & Bulgarian Split Squat", desc: "Đánh giá cân bằng hai chân và độ lệch gối vào trong (Knee Valgus)." },
      { code: "UPPER", status: "planned" as const, badge: "Mở rộng", title: "Push-up & Overhead Press", desc: "Mở rộng thân trên với cùng lõi MediaPipe 33 khớp và cấu hình luật JSON." },
    ],

    // 8. Final CTA
    ctaEyebrow: "BẮT ĐẦU NGAY",
    ctaTitle: "Phân tích video Squat của bạn ngay hôm nay",
    ctaDesc: "Tạo tài khoản cục bộ hoặc dùng thử nhanh với tài khoản mẫu để trải nghiệm Studio, HLV AI 3D và Gương Webcam.",
    ctaBtn1: "Phân tích video Squat",
    ctaBtn2Guest: "Đăng nhập",
    ctaBtn2User: "Mở Gương Webcam",
    footerRight: "Công cụ hỗ trợ tham khảo kỹ thuật tập luyện — không phải chẩn đoán y khoa.",
  },
  en: {
    nav: [
      { id: "hero", label: "Overview" },
      { id: "benefits", label: "What You Get" },
      { id: "filming", label: "How to Film" },
      { id: "pipeline", label: "Pipeline" },
      { id: "demo", label: "Labeled Demo" },
      { id: "trust", label: "Trust & Limits" },
      { id: "roadmap", label: "Roadmap" },
    ],
    login: "Sign in / Sign up",
    dashboard: "Dashboard",
    admin: "Admin",
    brandSub: "AI BIOMECHANICS PLATFORM",
    heroBadge: "AI BIOMECHANICS COACH • SQUAT v1.0",
    heroTitle1: "AI Biomechanics Coach ",
    heroTitleGrad: "for Squat",
    heroDesc:
      "Upload a side-view Squat video for automatic rep counting, knee depth and trunk lean measurements, live skeleton overlay, and clear AI Coach summaries — with transparent confidence checks.",
    ctaPrimaryGuest: "Analyze Squat Video",
    ctaPrimaryUser: "Open Workspace",
    ctaSecondary: "Labeled Demo ↓",
    trustPills: ["✓ Rep Count & Joint Angles", "✓ Live Skeleton Overlay", "✓ 100% Local Processing"],
    hint3d: "Hover to tilt 3D rig • Click to scan",

    benEyebrow: "WHAT YOU GET",
    benTitle: "4 clear outputs from every Squat video",
    benDesc: "Designed for everyday lifters — every metric is visualized so you understand your set in 5 seconds.",
    benefits: [
      {
        code: "REP COUNT",
        title: "Automatic Rep Counting",
        metric: "Descent · Bottom · Ascent",
        desc: "Detects each complete repetition, measures phase durations, and marks exact bottom frames on the timeline.",
        accent: "accent-lime",
      },
      {
        code: "KNEE ANGLE",
        title: "Bottom Knee Angle",
        metric: "Reference ≤ 100°",
        desc: "Measures minimum knee flexion at the bottom of each rep to track squat depth consistently.",
        accent: "accent-emerald",
      },
      {
        code: "TRUNK LEAN",
        title: "Forward Trunk Lean",
        metric: "Reference ≤ 45°",
        desc: "Tracks torso inclination from vertical, trunk–shin alignment, and end-of-set fatigue drift.",
        accent: "accent-cyan",
      },
      {
        code: "OVERLAY & AI",
        title: "Live Overlay & 3D AI Coach",
        metric: "Live Canvas + 1-on-1 Chat",
        desc: "Color-coded skeleton overlay on video, bottom-frame snapshots, and JSON-grounded 3D AI Coach chat.",
        accent: "accent-lime",
      },
    ],

    filmEyebrow: "HOW TO FILM FOR BEST RESULTS",
    filmTitle: "4 simple filming rules before you lift",
    filmDesc: "Camera setup directly drives 2D angle accuracy. Set up once and get reliable tracking every session:",
    filmingTips: [
      { num: "01", title: "Side-on angle (90°)", desc: "Place your camera perpendicular to your side so shoulder, hip, knee, and ankle stay clear." },
      { num: "02", title: "2 – 3 meters away", desc: "Keep your full body from head to feet inside the frame, even at the lowest bottom point." },
      { num: "03", title: "Good lighting, no occlusion", desc: "Avoid strong backlight and keep plates or racks from blocking your hip and knee joints." },
      { num: "04", title: "Steady mount, ≥ 30 FPS", desc: "Prop the phone steadily and record 3–10 reps at your normal training cadence." },
    ],

    pipeEyebrow: "VIDEO PROCESSING PIPELINE",
    pipeTitle: "From raw footage to evidence-backed coaching",
    pipeline: [
      { step: "01", tag: "POSE ESTIMATION", title: "33-Joint Extraction", desc: "MediaPipe Pose Landmarker Heavy extracts per-frame landmarks and audits joint visibility." },
      { step: "02", tag: "SIGNAL & ANGLES", title: "Smoothing & Kinematics", desc: "Zero-phase Savitzky-Golay filter computes knee, trunk, shin angles, and angular velocity." },
      { step: "03", tag: "REP SEGMENTATION", title: "FSM Rep Detection", desc: "State-machine phase segmentation with validated opt-in bilateral supplement mode." },
      { step: "04", tag: "COACHING & TRACKING", title: "Insights & Progress", desc: "Renders live overlay, bottom snapshots, Form Score ring, and saves longitudinal history." },
    ],

    demoEyebrow: "LABELED INTERACTIVE DEMO",
    demoTitle: "Preview how the system flags cues and explains them",
    demoDesc: "Uses clearly labeled simulated data so you can explore the analysis experience before uploading a video.",

    trustEyebrow: "RELIABILITY & LIMITATIONS",
    trustTitle: "Honest about what is verified — and what we do not promise",
    trustDesc: "Clear technical boundaries make the feedback genuinely useful and prevent misinterpretation as medical advice.",
    verifiedTitle: "Researched & Verified",
    verifiedItems: [
      "Rep-counting improvements researched on REHAB24-6 (195 Squat reps, 9 subjects, strict subject-disjoint splits).",
      "Opt-in bilateral supplement evaluated once on a held-out test subject with 0 false positives.",
      "Automatically flags missing frames, low visibility, or out-of-frame joints instead of forcing conclusions.",
      "All Studio videos and Live Webcam (/live) sessions run 100% locally for privacy.",
    ],
    limitsTitle: "Current Limitations",
    limitsItems: [
      "Not guaranteed for every camera angle: 2D angle thresholds are designed for side-90° views; front or oblique views distort 2D measurements.",
      "Individual anatomy varies: Femur-to-torso proportions and squat styles (High-bar, Low-bar, Goblet) shift ideal joint angles.",
      "Not medical diagnosis or injury-safety guarantee: Scores and cues are experimental technique references only.",
    ],

    roadEyebrow: "NEXT EXERCISES ROADMAP",
    roadTitle: "Expanding from Squat v1.0 to full-body strength",
    roadmap: [
      { code: "SQUAT", status: "live" as const, badge: "v1.0 • Live", title: "Barbell & Bodyweight Squat", desc: "Full Video Studio, live overlay, 3D AI Coach, and Webcam Mirror." },
      { code: "DEADLIFT", status: "planned" as const, badge: "Next", title: "Conventional & Romanian Deadlift", desc: "Hip-hinge angle, neutral spine tracking, and vertical bar path." },
      { code: "LUNGE", status: "planned" as const, badge: "Next", title: "Lunge & Bulgarian Split Squat", desc: "Left–right symmetry and front-view knee valgus monitoring." },
      { code: "UPPER", status: "planned" as const, badge: "Planned", title: "Push-up & Overhead Press", desc: "Upper-body expansion sharing the same 33-joint core and JSON rule engine." },
    ],

    ctaEyebrow: "GET STARTED",
    ctaTitle: "Analyze your Squat video today",
    ctaDesc: "Create a local account or sign in with a demo account to try Studio, 3D AI Coach, and Live Webcam Mirror.",
    ctaBtn1: "Analyze Squat Video",
    ctaBtn2Guest: "Sign in",
    ctaBtn2User: "Live Webcam",
    footerRight: "Experimental technique reference tool — not a medical diagnosis.",
  },
};

export default function LandingPage() {
  const [user, setUser] = useState<User | null>(null);
  const [lang, setLang] = useState<Lang>("vi");
  const [theme, setTheme] = useState<Theme>("dark");
  const [activeSec, setActiveSec] = useState("hero");
  const [scrollPct, setScrollPct] = useState(0);
  const navRef = useRef<HTMLElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  // Zero-rerender 60fps cursor spotlight via CSS variables
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const onMove = (e: MouseEvent) => {
      el.style.setProperty("--mx", `${e.clientX}px`);
      el.style.setProperty("--my", `${e.clientY}px`);
      el.style.setProperty("--spot-op", "1");
    };
    const onLeave = () => {
      el.style.setProperty("--spot-op", "0");
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("mouseleave", onLeave);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseleave", onLeave);
    };
  }, []);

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
    const navIds = t.nav.map((item) => item.id);
    const onScroll = () => {
      const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const docH = document.documentElement.scrollHeight - window.innerHeight;
      setScrollPct(docH > 0 ? Math.min(100, Math.max(0, (scrollY / docH) * 100)) : 0);

      // If near the bottom of the page, highlight the final nav section
      if (docH > 0 && scrollY >= docH - 48) {
        setActiveSec(navIds[navIds.length - 1]);
        return;
      }

      // Trigger when a section crosses the upper-third of the viewport (feel natural)
      const triggerY = Math.max(160, Math.round(window.innerHeight * 0.35));
      let current = navIds[0];
      for (const id of navIds) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= triggerY) {
          current = id;
        }
      }
      setActiveSec(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [t.nav]);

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
    const raf = requestAnimationFrame(updatePill);
    window.addEventListener("resize", updatePill);
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(updatePill).catch(() => {});
    }
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePill);
    };
  }, [activeSec, lang]);

  function scrollToSection(e: React.MouseEvent, id: string) {
    e.preventDefault();
    setActiveSec(id);
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 82;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  const primaryDest = user ? (user.role === "admin" ? "/admin" : "/studio") : "/register";

  return (
    <div ref={rootRef} className={`lp-dark-root ${theme === "light" ? "lp-light" : ""}`}>
      <SpatialConstellationCanvas />
      <div className="lp-cyber-grid" aria-hidden="true" />
      <div className="lp-cursor-spotlight" aria-hidden="true" />
      <div className="lp-ambient-top" aria-hidden="true" />
      <div className="lp-ambient-left" aria-hidden="true" />
      <div className="lp-ambient-right" aria-hidden="true" />

      {/* Sticky Glass Navbar */}
      <header className="lp-nav">
        <div className="lp-nav-inner">
          <Link href="/" className="brand brand-link lp-brand-nowrap">
            <BrandLogo size={40} />
            <div>
              <strong className="lp-brand-title">BIOMECHANICS COACH</strong>
              <small className="lp-brand-sub">{t.brandSub}</small>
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

            <Link href={user ? (user.role === "admin" ? "/admin" : "/dashboard") : "/login"} className="lp-nav-cta-pro">
              <span>{user ? (user.role === "admin" ? t.admin : t.dashboard) : t.login}</span>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3.5 8h9m0 0-3.5-3.5M12.5 8 9 11.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          </div>
        </div>
        <div className="lp-scroll-progress" style={{ width: `${scrollPct}%` }} aria-hidden="true" />
      </header>

      {/* Floating Right-Edge Section Slider */}
      <aside className="lp-side-rail" aria-label="Thanh trượt mục lục">
        <div className="lp-side-rail-track">
          <div
            className="lp-side-rail-thumb"
            style={{
              transform: `translateY(${Math.max(0, t.nav.findIndex((i) => i.id === activeSec)) * 34}px)`,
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
        {/* 1. HERO: AI Biomechanics Coach for Squat */}
        <section id="hero" className="lp-hero">
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <h1 style={{ marginTop: 0 }}>
                {t.heroTitle1}
                <span className="lp-gradient-text">{t.heroTitleGrad}</span>
              </h1>

              <p className="lp-hero-desc">{t.heroDesc}</p>

              <div className="lp-cta-group">
                <Link href={primaryDest} className="lp-btn-primary-glow">
                  <span>{user ? t.ctaPrimaryUser : t.ctaPrimaryGuest}</span>
                  <b>→</b>
                </Link>
                <a href="#demo" className="lp-btn-outline-dark" onClick={(e) => scrollToSection(e, "demo")}>
                  {t.ctaSecondary}
                </a>
              </div>

              <div className="lp-hero-trust">
                {t.trustPills.map((item) => (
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

        {/* 2. BẠN NHẬN ĐƯỢC GÌ? [Rep count] [Knee angle] [Trunk lean] [Overlay] */}
        <section id="benefits" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">{t.benEyebrow}</span>
                <h2>{t.benTitle}</h2>
                <p>{t.benDesc}</p>
              </div>
            </ScrollReveal>

            <div className="lp-benefits-grid">
              {t.benefits.map((b, idx) => (
                <ScrollReveal key={b.code} delay={idx * 75}>
                  <TiltCard3D className={`lp-pillar-card ${b.accent}`}>
                    <div className="lp-pillar-top-bar" />
                    <div className="lp-pillar-meta">
                      <span className="lp-pillar-tag">{b.code}</span>
                      <span className="lp-pillar-badge">{b.metric}</span>
                    </div>
                    <h3>{b.title}</h3>
                    <p>{b.desc}</p>
                  </TiltCard3D>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 3. CÁCH QUAY ĐỂ CÓ KẾT QUẢ TỐT */}
        <section id="filming" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">{t.filmEyebrow}</span>
                <h2>{t.filmTitle}</h2>
                <p>{t.filmDesc}</p>
              </div>
            </ScrollReveal>

            <div className="lp-flow-grid">
              {t.filmingTips.map((tip, idx) => (
                <ScrollReveal key={tip.num} delay={idx * 75}>
                  <div className="lp-flow-card">
                    <div className="lp-flow-num">{tip.num}</div>
                    <h3>{tip.title}</h3>
                    <p>{tip.desc}</p>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 4. QUY TRÌNH XỬ LÝ VIDEO */}
        <section id="pipeline" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">{t.pipeEyebrow}</span>
                <h2>{t.pipeTitle}</h2>
              </div>
            </ScrollReveal>

            <div className="lp-pipe-grid">
              {t.pipeline.map((p, idx) => (
                <ScrollReveal key={p.step} delay={idx * 80}>
                  <div className="lp-pipe-card">
                    <div className="lp-pipe-top">
                      <span className="lp-pipe-step">{p.step}</span>
                      <span className="lp-pipe-tag">{p.tag}</span>
                    </div>
                    <h3>{p.title}</h3>
                    <p>{p.desc}</p>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 5. DEMO MÔ PHỎNG CÓ GẮN NHÃN */}
        <section id="demo" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">{t.demoEyebrow}</span>
                <h2>{t.demoTitle}</h2>
                <p>{t.demoDesc}</p>
              </div>
            </ScrollReveal>

            <ScrollReveal delay={90}>
              <LandingSandboxDemo />
            </ScrollReveal>
          </div>
        </section>

        {/* 6. ĐỘ TIN CẬY VÀ GIỚI HẠN (HONEST SCIENTIFIC TRANSPARENCY) */}
        <section id="trust" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">{t.trustEyebrow}</span>
                <h2>{t.trustTitle}</h2>
                <p>{t.trustDesc}</p>
              </div>
            </ScrollReveal>

            <div className="lp-trust-grid">
              <ScrollReveal delay={60}>
                <div className="lp-trust-card verified">
                  <div className="lp-trust-head">
                    <span className="lp-trust-dot ok" />
                    <h3>{t.verifiedTitle}</h3>
                  </div>
                  <ul>
                    {t.verifiedItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </ScrollReveal>

              <ScrollReveal delay={140}>
                <div className="lp-trust-card limits">
                  <div className="lp-trust-head">
                    <span className="lp-trust-dot warn" />
                    <h3>{t.limitsTitle}</h3>
                  </div>
                  <ul>
                    {t.limitsItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </ScrollReveal>
            </div>
          </div>
        </section>

        {/* 7. ROADMAP CÁC BÀI TẬP TIẾP THEO */}
        <section id="roadmap" className="lp-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-sec-head center">
                <span className="lp-eyebrow">{t.roadEyebrow}</span>
                <h2>{t.roadTitle}</h2>
              </div>
            </ScrollReveal>

            <div className="lp-exercise-grid">
              {t.roadmap.map((ex, idx) => (
                <ScrollReveal key={ex.code} delay={idx * 75}>
                  <div className={`lp-ex-card ${ex.status}`}>
                    <div className="lp-ex-top">
                      <span className="lp-ex-code">{ex.code}</span>
                      <span className={`lp-ex-badge ${ex.status}`}>{ex.badge}</span>
                    </div>
                    <h3>{ex.title}</h3>
                    <p className="lp-ex-desc">{ex.desc}</p>
                  </div>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </section>

        {/* 8. CTA: PHÂN TÍCH VIDEO SQUAT */}
        <section className="lp-section lp-cta-section">
          <div className="lp-container">
            <ScrollReveal>
              <div className="lp-final-cta">
                <div>
                  <span className="lp-eyebrow">{t.ctaEyebrow}</span>
                  <h2>{t.ctaTitle}</h2>
                  <p>{t.ctaDesc}</p>
                </div>
                <div className="lp-cta-group" style={{ marginTop: 0 }}>
                  <Link href={primaryDest} className="lp-btn-primary-glow">
                    <span>{t.ctaBtn1}</span>
                    <b>→</b>
                  </Link>
                  <Link href={user ? "/live" : "/login"} className="lp-btn-outline-dark">
                    {user ? t.ctaBtn2User : t.ctaBtn2Guest}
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
