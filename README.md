# AI Biomechanics Coach

Đồ án Project III (SoICT, ĐHBK Hà Nội) — Hệ thống phân tích kỹ thuật động tác **Squat** bằng **Computer Vision (MediaPipe Pose Heavy)**, **Động học (Kinematics & FSM)**, **AI Coach Agent (Gemini / OpenAI)**, **Gương tập Webcam thời gian thực (`/live`)** và **Dashboard theo dõi tiến độ cá nhân**.

> **Lưu ý khoa học:** Các ngưỡng đánh giá đang ở mức thử nghiệm nghiên cứu, chỉ phục vụ tham khảo kỹ thuật tập luyện và **không thay thế chẩn đoán y khoa**.

---

## 1. Chuẩn bị môi trường & API Key (`.env`)

1. Đảm bảo đã có môi trường `.venv` (Python 3.11) và model `ai/models/pretrained/pose_landmarker_heavy.task`.
2. Tạo file `.env` từ mẫu [`.env.example`](.env.example) (file `.env` đã nằm trong `.gitignore`, không bao giờ commit key lên Git):
   - Thử nghiệm với **Gemini**: điền `GEMINI_API_KEY=...` và `AI_COACH_PROVIDER=auto`.
   - Demo với **OpenAI**: điền `OPENAI_API_KEY=...` và đặt `AI_COACH_PROVIDER=openai` (hoặc giữ `auto` — ưu tiên OpenAI khi có key).
   - Không có key / mất mạng: hệ thống tự chuyển về **Coach Offline** bám sát số đo JSON thật.

---

## 2. Chạy dự án trên Windows với Git Bash

### Terminal 1 — Backend (FastAPI)
```bash
./.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```
- Swagger UI: `http://127.0.0.1:8000/docs`

### Terminal 2 — Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```
- Giao diện web: `http://localhost:3000`

---

## 3. Các tuyến giao diện chính
- **`/`**: Trang giới thiệu (Landing Page).
- **`/register` & `/login`**: Đăng ký, đăng nhập tài khoản lưu cục bộ (SQLite).
- **`/dashboard`**: Theo dõi KPI tổng hợp, hồ sơ thể trạng, biểu đồ xu hướng độ sâu gối / độ ngả thân và lịch sử buổi tập.
- **`/studio`**: Tải video Squat → chế độ **Dễ hiểu** (tóm tắt 5 giây + thanh đo trực quan + khung xương trực tiếp trên video + chat **HLV AI Agent**) và chế độ **Chuyên sâu** (đồ thị đồng bộ, tua `±1f`, ảnh chụp đáy rep, tải JSON).
- **`/live`**: Gương tập trực tiếp qua Webcam bằng MediaPipe WebAssembly (đếm rep & nhắc giọng nói tiếng Việt theo thời gian thực ngay trên trình duyệt).

---

## 4. Chạy bộ kiểm thử tự động (Git Bash)
```bash
./.venv/Scripts/python.exe -m pytest backend/tests/ -v
```
