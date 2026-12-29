"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandLogo } from "./BrandLogo";
import type { AppLang } from "./AppShell";

type Props = {
  userName: string;
  open: boolean;
  lang?: AppLang;
  onClose: () => void;
};

type GuideTab = {
  id: string;
  shortVi: string;
  shortEn: string;
  badgeVi: string;
  badgeEn: string;
  titleVi: string;
  titleEn: string;
  descVi: string;
  descEn: string;
};

const TABS: GuideTab[] = [
  {
    id: "filming",
    shortVi: "1. Cách quay",
    shortEn: "1. Filming",
    badgeVi: "PHẦN 1 / 4 · CHUẨN BỊ GÓC QUAY 90°",
    badgeEn: "PART 1 / 4 · 90° SIDE-VIEW FILMING",
    titleVi: "Quay đúng góc để hệ thống đo chuẩn ngay lần đầu",
    titleEn: "Film properly for accurate 2D joint angle extraction",
    descVi:
      "Lõi MediaPipe Pose Landmarker Heavy trích xuất 33 khớp từ video 2D. Đặt máy đúng 4 nguyên tắc sau giúp giảm tối đa nhiễu và sai lệch góc:",
    descEn:
      "MediaPipe Pose Landmarker Heavy extracts 33 joints from 2D footage. Follow these 4 setup rules for clean, reliable measurements:",
  },
  {
    id: "workflow",
    shortVi: "2. Chế độ tập",
    shortEn: "2. Modes",
    badgeVi: "PHẦN 2 / 4 · STUDIO VIDEO & GƯƠNG LIVE",
    badgeEn: "PART 2 / 4 · VIDEO STUDIO & LIVE MIRROR",
    titleVi: "Hai chế độ phân tích linh hoạt cho mọi buổi tập",
    titleEn: "Two complementary analysis modes for your workouts",
    descVi:
      "Dùng Studio khi cần báo cáo chuyên sâu có khung xương & ảnh điểm đáy; dùng Gương Live khi muốn tập trực tiếp với giọng nhắc tức thì:",
    descEn:
      "Use Video Studio for deep per-rep reports & skeleton replay; use Live Mirror for real-time webcam feedback:",
  },
  {
    id: "metrics",
    shortVi: "3. Chỉ số & AI",
    shortEn: "3. Metrics & AI",
    badgeVi: "PHẦN 3 / 4 · ĐỌC CHỈ SỐ & HLV AI 3D",
    badgeEn: "PART 3 / 4 · BIOMECHANICS METRICS & AI COACH",
    titleVi: "Hiểu nhanh các ngưỡng đo Squat và cách hỏi HLV AI",
    titleEn: "Understand Squat reference thresholds & the 3D AI Coach",
    descVi:
      "Mọi phản hồi đều dựa trên dữ liệu đo thực tế từ từng rep (không đoán mò). Bạn có thể chuyển đổi giữa chế độ Dễ hiểu và Chuyên sâu bất cứ lúc nào:",
    descEn:
      "Every cue is grounded in measured per-rep kinematics. Switch between Simple and Expert views inside Studio anytime:",
  },
  {
    id: "tracking",
    shortVi: "4. Tiến bộ & Lưu ý",
    shortEn: "4. Tracking & Limits",
    badgeVi: "PHẦN 4 / 4 · NHẬT KÝ, BẢO MẬT & GIỚI HẠN",
    badgeEn: "PART 4 / 4 · JOURNAL, PRIVACY & LIMITATIONS",
    titleVi: "Theo dõi tiến độ dài hạn và dùng số đo đúng mục đích",
    titleEn: "Track long-term progress with transparent technical limits",
    descVi:
      "Toàn bộ buổi tập được nhóm theo từng ngày trên trang Tổng quan để bạn so sánh sự cải thiện theo tuần, đồng thời minh bạch rõ giới hạn kỹ thuật:",
    descEn:
      "All sessions are grouped by date on your Overview so you can monitor weekly improvements with full technical transparency:",
  },
];

export function OnboardingGuideModal({ userName, open, lang = "vi", onClose }: Props) {
  const isEn = lang === "en";
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const current = TABS[step];
  const isLast = step === TABS.length - 1;

  function handleDismiss() {
    setStep(0);
    onClose();
  }

  return (
    <div className="onb-backdrop" role="dialog" aria-modal="true" aria-label={isEn ? "User Guide" : "Hướng dẫn sử dụng"} onClick={handleDismiss}>
      <div className="onb-modal onb-guide-pro" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="onb-top">
          <div className="onb-brand">
            <BrandLogo size={34} />
            <div>
              <strong>{isEn ? `Guide for ${userName}` : `Hướng dẫn sử dụng · ${userName}`}</strong>
              <span>{isEn ? "Complete workflow for AI Biomechanics Coach (Squat v1.0)" : "Quy trình chuẩn cho AI Biomechanics Coach (Squat v1.0)"}</span>
            </div>
          </div>
          <button type="button" className="onb-close" onClick={handleDismiss} aria-label={isEn ? "Close guide" : "Đóng hướng dẫn"}>
            ✕
          </button>
        </div>

        {/* Clickable 4-Step Tabs */}
        <div className="onb-tab-strip" role="tablist">
          {TABS.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={idx === step}
              className={`onb-tab-btn ${idx === step ? "active" : ""} ${idx < step ? "done" : ""}`}
              onClick={() => setStep(idx)}
            >
              {isEn ? t.shortEn : t.shortVi}
            </button>
          ))}
        </div>

        {/* Step Body */}
        <div key={step} className="onb-body onb-step-enter">
          <span className="onb-badge">{isEn ? current.badgeEn : current.badgeVi}</span>
          <h2>{isEn ? current.titleEn : current.titleVi}</h2>
          <p>{isEn ? current.descEn : current.descVi}</p>

          {step === 0 && (
            <div className="guide-section-stack">
              <div className="guide-grid-4">
                <div className="onb-card">
                  <i>90°</i>
                  <strong>{isEn ? "Side-on at hip height" : "Đặt máy ngang hông (90°)"}</strong>
                  <span>
                    {isEn
                      ? "Position camera perpendicular to your side (~80–100 cm high) so shoulder, hip, knee, and ankle align cleanly."
                      : "Đặt điện thoại vuông góc bên hông (cao khoảng 80–100 cm) để thấy rõ trục vai – hông – gối – cổ chân."}
                  </span>
                </div>
                <div className="onb-card">
                  <i>2–3m</i>
                  <strong>{isEn ? "Full body in frame" : "Cách người 2 – 3 mét"}</strong>
                  <span>
                    {isEn
                      ? "Keep head to feet fully visible even at the deepest point of the squat; avoid cropping ankles."
                      : "Lấy trọn từ đỉnh đầu đến hết bàn chân kể cả khi hạ xuống điểm đáy thấp nhất, không cắt mất cổ chân."}
                  </span>
                </div>
                <div className="onb-card">
                  <i>30+</i>
                  <strong>{isEn ? "Steady mount · ≥ 30 FPS" : "Cố định máy · ≥ 30 FPS"}</strong>
                  <span>
                    {isEn
                      ? "Use MP4 or MOV (≤ 100 MiB), record 3–10 natural reps without handheld shaking."
                      : "Dùng định dạng MP4/MOV (≤ 100 MiB), đặt máy cố định (không cầm rung tay) và quay 3–10 rep tự nhiên."}
                  </span>
                </div>
                <div className="onb-card">
                  <i>☀</i>
                  <strong>{isEn ? "Clear lighting, no rack" : "Đủ sáng & tránh che khớp"}</strong>
                  <span>
                    {isEn
                      ? "Avoid strong backlight; ensure weight plates or rack posts do not block hip or knee landmarks."
                      : "Tránh ngược sáng cửa sổ; không để bánh tạ hoặc khung rack che khuất khớp hông, đầu gối."}
                  </span>
                </div>
              </div>

              <div className="guide-dodont">
                <div className="guide-do">
                  <strong>✓ {isEn ? "Recommended" : "Nên làm"}</strong>
                  <span>
                    {isEn
                      ? "Wear fitted shorts/leggings and stand 1s upright before rep 1 and after the final rep so the rep detector locks cleanly."
                      : "Mặc đồ gọn gàng, đứng thẳng khoảng 1 giây trước rep đầu và sau rep cuối để bộ đếm FSM nhận diện trọn vẹn."}
                  </span>
                </div>
                <div className="guide-dont">
                  <strong>✕ {isEn ? "Avoid" : "Tránh"}</strong>
                  <span>
                    {isEn
                      ? "Front/45° oblique angles distort 2D knee & trunk angles. If joints are occluded, the system flags a low-confidence warning."
                      : "Quay chính diện hoặc chéo mạnh làm sai lệch góc 2D. Nếu khớp bị che khuất, hệ thống sẽ tự gắn cờ cảnh báo độ phủ."}
                  </span>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="guide-section-stack">
              <div className="guide-two-col">
                <div className="guide-feature-box">
                  <div className="gf-head">
                    <span className="gf-pill lime">STUDIO</span>
                    <strong>{isEn ? "Video Analysis (/studio)" : "Phân tích video chuyên sâu (/studio)"}</strong>
                  </div>
                  <ul>
                    <li>
                      {isEn
                        ? "Upload MP4/MOV → choose camera angle (Side 90° recommended) and rep speed (Standard ≥ 1.0s or Fast ≥ 0.8s)."
                        : "Tải video MP4/MOV → chọn góc quay (Bên hông 90°) và tốc độ đếm rep (Mặc định ≥ 1,0s hoặc Nhanh ≥ 0,8s)."}
                    </li>
                    <li>
                      {isEn
                        ? "Optional Bilateral Supplement mode (validated with 0 false positives on REHAB24-6 test set) helps recover missed reps."
                        : "Tùy chọn Bổ sung rep hai bên (kiểm chứng 0 ca đếm nhầm trên tập test REHAB24-6) giúp hạn chế sót rep."}
                    </li>
                    <li>
                      {isEn
                        ? "Outputs: 0–100 Form Score, color-coded live skeleton canvas, bottom-frame snapshots, kinematics chart & JSON export."
                        : "Trả về: Điểm Form 0–100, khung xương đổi màu trực tiếp, ảnh chụp đáy từng rep, biểu đồ động học & tải JSON."}
                    </li>
                  </ul>
                </div>

                <div className="guide-feature-box">
                  <div className="gf-head">
                    <span className="gf-pill cyan">LIVE</span>
                    <strong>{isEn ? "Live Webcam Mirror (/live)" : "Gương tập trực tiếp (/live)"}</strong>
                  </div>
                  <ul>
                    <li>
                      {isEn
                        ? "Runs 100% locally via MediaPipe WebAssembly in your browser — webcam frames never leave your device."
                        : "Chạy 100% MediaPipe WebAssembly ngay trên trình duyệt — hình ảnh webcam không bao giờ gửi ra ngoài."}
                    </li>
                    <li>
                      {isEn
                        ? "Counts reps in real time, overlays knee/trunk angles live, and plays Vietnamese voice cues."
                        : "Đếm rep thời gian thực, hiện góc gối – lưng trực tiếp trên gương và phát giọng nhắc tự động."}
                    </li>
                    <li>
                      {isEn
                        ? "Click Finish & Save to store rep angles & Form Score into your Workout History (zero video stored)."
                        : "Bấm Kết thúc & Lưu để ghi nhận số rep & điểm Form vào Lịch sử luyện tập (không lưu tệp hình ảnh)."}
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="guide-section-stack">
              <div className="guide-metric-table">
                <div className="gmt-row">
                  <span className="gmt-val">≤ 100°</span>
                  <div>
                    <strong>{isEn ? "Bottom Knee Angle" : "Góc gối tại điểm đáy"}</strong>
                    <small>
                      {isEn
                        ? "Smallest knee flexion angle per rep. ≤ 100° meets the reference depth; higher values indicate shallower squats."
                        : "Góc gập gối nhỏ nhất ở đáy rep. ≤ 100° là đạt độ sâu chuẩn tham chiếu; càng lớn nghĩa là xuống càng nông."}
                    </small>
                  </div>
                </div>
                <div className="gmt-row">
                  <span className="gmt-val">≤ 45°</span>
                  <div>
                    <strong>{isEn ? "Forward Trunk Lean" : "Độ ngả thân người"}</strong>
                    <small>
                      {isEn
                        ? "Torso inclination from vertical at bottom. Staying ≤ 45° reduces excessive lower-back shear."
                        : "Độ nghiêng trục vai–hông so với phương thẳng đứng. Giữ ≤ 45° giúp ổn định cột sống và hạn chế đổ lưng."}
                    </small>
                  </div>
                </div>
                <div className="gmt-row">
                  <span className="gmt-val">0–100</span>
                  <div>
                    <strong>{isEn ? "Form Score · Smoothness · Fatigue" : "Điểm Form · Độ mượt · Mỏi cuối set"}</strong>
                    <small>
                      {isEn
                        ? "Form Score ≥ 80 signals stable technique. Fatigue flag warns when trunk lean or depth degrades on final reps."
                        : "Điểm Form ≥ 80 là kỹ thuật ổn định. Cờ Mỏi cuối set cảnh báo khi các rep cuối bắt đầu nông dần hoặc đổ lưng."}
                    </small>
                  </div>
                </div>
              </div>

              <div className="onb-note guide-ai-tip">
                <strong>{isEn ? "Tip · 3D AI Coach (ReAct Agent + RAG):" : "Mẹo dùng HLV AI 3D (ReAct Agent + RAG):"}</strong>{" "}
                {isEn
                  ? "Ask specific questions like 'Why did rep 2 lean forward?' — the agent inspects per-rep JSON, compares past sessions, cites NSCA/Schoenfeld biomechanics references, and gives clickable Rep chips to jump the video straight to the bottom frame."
                  : "Hãy hỏi cụ thể như “Tại sao Rep 2 bị đổ thân?” — AI Agent sẽ tự gọi công cụ đọc số đo từng rep, đối chiếu lịch sử các buổi trước, trích dẫn tài liệu NSCA/Schoenfeld và gắn chip Rep để bạn bấm tua video đúng khung hình đáy."}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="guide-section-stack">
              <div className="onb-grid">
                <div className="onb-card">
                  <i>01</i>
                  <strong>{isEn ? "Body Profile & Sidebar" : "Hồ sơ thể chất & Sidebar"}</strong>
                  <span>
                    {isEn
                      ? "Update height, current weight (BMI), and training goal anytime on Overview or from Personal Profile in the left sidebar (Ctrl+B to collapse)."
                      : "Cập nhật nhanh chiều cao, cân nặng (BMI) và mục tiêu ngay trên Tổng quan hoặc mục Hồ sơ cá nhân ở Sidebar (nhấn Ctrl+B để thu gọn thanh bên)."}
                  </span>
                </div>
                <div className="onb-card">
                  <i>02</i>
                  <strong>{isEn ? "Trend & Daily Journal" : "Biểu đồ & Nhật ký theo ngày"}</strong>
                  <span>
                    {isEn
                      ? "Switch the chart between Joint Angles and Form Score; click any date in Workout History to inspect uploaded videos & Live sessions."
                      : "Chuyển biểu đồ giữa Góc khớp và Điểm Form; bấm vào từng ngày trong Lịch sử luyện tập để mở chi tiết video tải lên và phiên Live."}
                  </span>
                </div>
                <div className="onb-card">
                  <i>03</i>
                  <strong>{isEn ? "Local Privacy (Zero PII)" : "Bảo mật cục bộ (Zero PII)"}</strong>
                  <span>
                    {isEn
                      ? "Videos stay local on your machine. Admin dashboards only view anonymized HV-codes and aggregate metrics — never names, emails, or videos."
                      : "Video được lưu và xử lý cục bộ. Trang Quản trị chỉ xem mã ẩn danh (HV-...) và chỉ số tổng hợp, tuyệt đối ẩn tên thật & video gốc."}
                  </span>
                </div>
              </div>

              <div className="onb-note">
                <strong>{isEn ? "Technical Limitations:" : "Giới hạn kỹ thuật minh bạch:"}</strong>{" "}
                {isEn
                  ? "Thresholds are experimental references optimized for side-90° Squat views. Individual femur/torso ratios and squat styles (High-bar, Low-bar, Goblet) naturally vary. This tool supports technique training and is not a medical diagnosis."
                  : "Các ngưỡng góc hiện là ngưỡng tham khảo thử nghiệm tối ưu cho góc ngang 90°. Tỷ lệ xương đùi/lưng và kiểu Squat (High-bar, Low-bar, Goblet) khác nhau ở mỗi người. Công cụ hỗ trợ luyện tập kỹ thuật, không thay thế chẩn đoán y khoa."}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="onb-footer">
          <button type="button" className="app-btn-ghost" onClick={handleDismiss}>
            {isEn ? "Close" : "Đóng"}
          </button>

          <div className="onb-nav-right">
            {step > 0 && (
              <button type="button" className="app-btn-ghost" onClick={() => setStep((s) => s - 1)}>
                {isEn ? "← Previous" : "← Quay lại"}
              </button>
            )}
            {!isLast ? (
              <button type="button" className="app-btn-primary" onClick={() => setStep((s) => s + 1)}>
                {isEn ? "Next →" : "Tiếp theo →"}
              </button>
            ) : (
              <>
                <Link href="/live" className="app-btn-ghost" onClick={handleDismiss}>
                  {isEn ? "Try Live Mirror" : "Thử Gương Live"}
                </Link>
                <Link href="/studio" className="app-btn-primary" onClick={handleDismiss}>
                  {isEn ? "Analyze Video Now →" : "Phân tích video ngay →"}
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
