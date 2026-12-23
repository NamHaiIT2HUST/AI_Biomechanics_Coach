"use client";

import Link from "next/link";
import { useState } from "react";
import { BrandLogo } from "./BrandLogo";

type Props = {
  userName: string;
  open: boolean;
  onClose: () => void;
};

const STEPS = [
  {
    badge: "BƯỚC 1 / 3 · CHUẨN BỊ GÓC QUAY",
    title: "Quay đúng góc để AI đo chuẩn ngay lần đầu",
    desc: "Hệ thống phân tích 33 khớp bằng MediaPipe Heavy. Chỉ cần 10 giây đặt điện thoại đúng vị trí, độ chính xác góc gối và độ ngả thân sẽ tăng rất rõ:",
    cards: [
      { num: "90°", head: "Đặt máy ngang hông", body: "Quay từ bên hông (side-view) giúp đo chính xác độ sâu gối và độ nghiêng lưng." },
      { num: "2–3m", head: "Thấy trọn cơ thể", body: "Đảm bảo không cắt mất đỉnh đầu hoặc bàn chân kể cả khi bạn hạ xuống điểm đáy." },
      { num: "30+", head: "Đủ sáng & ≥ 30 FPS", body: "Tránh ngược sáng mạnh, quay 3–8 rep tự nhiên để hệ thống tự tách từng rep." },
    ],
  },
  {
    badge: "BƯỚC 2 / 3 · CHỌN CHẾ ĐỘ TẬP",
    title: "2 cách sử dụng tùy theo nhu cầu của bạn",
    desc: "Bạn có thể phân tích chuyên sâu từ video có sẵn hoặc mở gương tập trực tiếp bằng webcam laptop:",
    cards: [
      {
        num: "▶",
        head: "Studio phân tích video",
        body: "Tải clip MP4/MOV để chấm điểm Form 0–100, vẽ khung xương, đồ thị góc và xem ảnh chụp điểm đáy từng rep.",
      },
      {
        num: "◉",
        head: "Gương tập trực tiếp (Live)",
        body: "Chạy 100% MediaPipe trên trình duyệt — đếm rep và nhắc giọng tiếng Việt tức thì, không gửi hình ảnh ra ngoài.",
      },
      {
        num: "AI",
        head: "HLV AI đối chiếu số đo",
        body: "Tổng hợp điểm làm tốt, 1 lỗi ưu tiên sửa, bài bổ trợ chuẩn NSCA và trả lời câu hỏi 1-1 dựa trên JSON thật.",
      },
    ],
  },
  {
    badge: "BƯỚC 3 / 3 · ĐỌC KẾT QUẢ TRONG 5 GIÂY",
    title: "Hiểu nhanh 2 chỉ số vàng khi tập Squat",
    desc: "Mỗi buổi tập hoàn tất sẽ tự động lưu vào Dashboard để bạn theo dõi xu hướng tiến bộ theo thời gian:",
    cards: [
      {
        num: "≤100°",
        head: "Góc gối tại điểm đáy",
        body: "Góc càng nhỏ nghĩa là Squat càng sâu. ≤ 100° là đạt ngưỡng tham chiếu độ sâu cơ bản.",
      },
      {
        num: "≤45°",
        head: "Độ ngả thân trên",
        body: "Giữ thân người ổn định ≤ 45° giúp phân bổ lực đều và hạn chế đổ lưng về trước.",
      },
      {
        num: "↗",
        head: "Bấm Rep để tua ngay",
        body: "Trong thẻ HLV AI, bấm trực tiếp chip Rep (VD: Rep 2 · 6.3s) để video tự tua đúng khung hình điểm đáy.",
      },
    ],
  },
];

export function OnboardingGuideModal({ userName, open, onClose }: Props) {
  const [step, setStep] = useState(0);

  if (!open) return null;

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  function handleDismiss() {
    setStep(0);
    onClose();
  }

  return (
    <div className="onb-backdrop" role="dialog" aria-modal="true" aria-label="Hướng dẫn bắt đầu nhanh">
      <div className="onb-modal">
        <div className="onb-top">
          <div className="onb-brand">
            <BrandLogo size={34} />
            <div>
              <strong>Chào mừng {userName}!</strong>
              <span>Hướng dẫn nhanh 3 bước cho người mới</span>
            </div>
          </div>
          <button type="button" className="onb-close" onClick={handleDismiss} aria-label="Đóng hướng dẫn">
            ✕
          </button>
        </div>

        <div className="onb-progress" aria-hidden="true">
          {STEPS.map((s, idx) => (
            <button
              key={s.badge}
              type="button"
              className={`onb-prog-seg ${idx <= step ? "active" : ""}`}
              onClick={() => setStep(idx)}
              aria-label={`Bước ${idx + 1}`}
            />
          ))}
        </div>

        <div key={step} className="onb-body onb-step-enter">
          <span className="onb-badge">{current.badge}</span>
          <h2>{current.title}</h2>
          <p>{current.desc}</p>

          <div className="onb-grid">
            {current.cards.map((c) => (
              <div key={c.head} className="onb-card">
                <i>{c.num}</i>
                <strong>{c.head}</strong>
                <span>{c.body}</span>
              </div>
            ))}
          </div>

          {isLast && (
            <div className="onb-note">
              Lưu ý: Kết quả phân tích và khuyến nghị HLV AI mang tính hỗ trợ tham khảo kỹ thuật tập luyện, không phải chẩn đoán y khoa.
            </div>
          )}
        </div>

        <div className="onb-footer">
          <button type="button" className="app-btn-ghost" onClick={handleDismiss}>
            Bỏ qua
          </button>

          <div className="onb-nav-right">
            {step > 0 && (
              <button type="button" className="app-btn-ghost" onClick={() => setStep((s) => s - 1)}>
                ← Quay lại
              </button>
            )}
            {!isLast ? (
              <button type="button" className="app-btn-primary" onClick={() => setStep((s) => s + 1)}>
                Tiếp theo →
              </button>
            ) : (
              <>
                <Link href="/live" className="app-btn-ghost" onClick={handleDismiss}>
                  Thử Gương Live
                </Link>
                <Link href="/studio" className="app-btn-primary" onClick={handleDismiss}>
                  Phân tích video đầu tiên →
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
