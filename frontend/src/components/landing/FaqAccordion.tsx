"use client";

import { useState } from "react";

const FAQS = [
  {
    q: "Hệ thống hiện hỗ trợ những bài tập nào và lộ trình mở rộng ra sao?",
    a: "Phiên bản v1.0 (Project III) tập trung hoàn thiện chiều sâu cho bài tập Squat (Video Studio, Gương Live Webcam, đối chuẩn REHAB24-6). Nhờ kiến trúc động học cấu hình hóa (config-driven), lộ trình Đồ án Tốt nghiệp (v2.0) sẽ mở rộng nhanh sang Deadlift, Lunge, Push-up và phân tích 3D đa góc quay.",
  },
  {
    q: "Hệ thống có gửi video tập luyện của tôi lên đám mây không?",
    a: "Không. Toàn bộ video phân tích trong Studio được xử lý và lưu cục bộ trên máy chủ của bạn (SQLite). Riêng Gương tập trực tiếp (/live) chạy 100% MediaPipe WebAssembly ngay trên trình duyệt, không truyền hình ảnh webcam ra ngoài.",
  },
  {
    q: "Góc quay nào cho kết quả đo góc khớp chính xác nhất?",
    a: "Với bài tập mặt phẳng dọc (như Squat, Deadlift), khuyến nghị đặt điện thoại ngang hông (góc 90° bên hông), cách người tập 2–3 mét, đủ sáng và thấy trọn từ đỉnh đầu tới bàn chân. Nếu video quay góc khác hoặc bị che khớp, hệ thống sẽ tự hiển thị cảnh báo độ tin cậy thay vì kết luận bừa.",
  },
  {
    q: "HLV AI Agent hoạt động thế nào và có tự bịa số liệu không?",
    a: "AI Coach Agent nhận trực tiếp dữ liệu JSON động học đã tính từ MediaPipe Heavy + Savitzky-Golay và bị ràng buộc chỉ trích dẫn đúng số đo thực tế. Hệ thống hỗ trợ linh hoạt Gemini API, OpenAI API và tự động dự phòng Offline Coach khi mất mạng.",
  },
  {
    q: "Kết quả điểm Form 0–100 có phải là chẩn đoán y khoa không?",
    a: "Không. Toàn bộ ngưỡng góc và điểm Form đều ở mức tham khảo kỹ thuật trong khuôn khổ đồ án nghiên cứu tại SoICT — ĐHBK Hà Nội, không thay thế tư vấn của bác sĩ hay huấn luyện viên chuyên môn.",
  },
];

export function FaqAccordion() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <div className="lp-faq-list">
      {FAQS.map((item, idx) => {
        const open = openIdx === idx;
        return (
          <div key={item.q} className={`lp-faq-item ${open ? "open" : ""}`}>
            <button
              type="button"
              className="lp-faq-trigger"
              aria-expanded={open}
              onClick={() => setOpenIdx(open ? null : idx)}
            >
              <span>{item.q}</span>
              <i>{open ? "−" : "+"}</i>
            </button>
            {open && <div className="lp-faq-body">{item.a}</div>}
          </div>
        );
      })}
    </div>
  );
}
