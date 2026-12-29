# AI Biomechanics Coach

[![CI/CD](https://github.com/NamHaiIT2HUST/AI_Biomechanics_Coach/actions/workflows/ci.yml/badge.svg)](https://github.com/NamHaiIT2HUST/AI_Biomechanics_Coach/actions/workflows/ci.yml)

**Đồ án Project III — Trường Công nghệ Thông tin và Truyền thông (SoICT), ĐHBK Hà Nội**

Hệ thống phân tích kỹ thuật động tác **Squat** kết hợp **Computer Vision (MediaPipe Pose Landmarker Heavy)**, **Động học & Chuỗi thời gian (Kinematics, Savitzky–Golay, FSM)**, **Machine Learning có đối chứng trên bộ dữ liệu REHAB24-6**, **ReAct Function-Calling AI Agent + TF-IDF RAG**, và **Ứng dụng Web Full-Stack (FastAPI + Next.js 16 + WebAssembly Live Mirror)**.

> **Tuyên bố giới hạn khoa học:** Các ngưỡng đánh giá và điểm Form đang ở mức thử nghiệm nghiên cứu, chỉ phục vụ hỗ trợ tham khảo kỹ thuật tập luyện và **không phải chẩn đoán y khoa hay cam kết an toàn tập luyện**.

---

## 1. Kiến trúc Hệ thống 3 Tầng (AI / CV / AI Agent)

```mermaid
flowchart LR
    UI["Next.js 16 Frontend<br/>(Liquid Glass · EvilCharts · Chibi 3D)"] -->|Bearer / Media Ticket| API["FastAPI Backend<br/>(Auth scrypt · RBAC Zero-PII)"]
    UI -->|WASM 100% Local| LIVE["MediaPipe Lite Webcam (/live)"]
    LIVE -->|POST /live-session| API
    API --> DB[("SQLite Local DB<br/>users · sessions · analyses · chat_messages")]
    API --> WK["Background Worker"]
    WK --> CV["Tầng 1: CV & Kinematics<br/>MediaPipe Heavy -> Savgol -> FSM -> Bilateral Supp -> Snapshots"]
    CV --> DB
    API --> AG["Tầng 3: ReAct AI Agent<br/>4 Real Tools + TF-IDF RAG (NSCA)"]
    AG <--> DB
```

1. **Tầng 1 — Computer Vision & Xử lý Tín hiệu (`backend/app/core/`):**
   - Trích xuất 33 khớp 2D + world landmarks 3D bằng **MediaPipe Pose Landmarker Heavy** (`pose.py`, đảm bảo `timestamp_ms` tăng ngặt).
   - Tách đoạn khung xương liên tục (`partial_landmark_analysis.py`), **không nội suy mù** qua đoạn khuyết pose, gắn cờ `needs_review` khi rep nằm trong bán kính lọc Savitzky–Golay (`±5` frame) quanh điểm mất khung.
   - Đếm rep bằng **FSM** (`phases.py`) + cờ thử nghiệm **`bilateral_supplement`** đã kiểm chứng trên **REHAB24-6**.
   - Động học nâng cao (`biomechanics_insights.py`): ước lượng góc quay 2D+3D (`side_90deg / diagonal_45deg / front_0deg`), góc nghiêng ống chân, độ song song thân–ống chân, vận tốc góc eccentric/concentric, độ mượt từ RMS đạo hàm bậc 2 và phát hiện mỏi cuối set.
2. **Tầng 2 — Thực nghiệm Machine Learning trên REHAB24-6 (`ai/data/`, `docs/29..38`):**
   - Kỷ luật dữ liệu **subject-disjoint** nghiêm ngặt (`7 train / 1 validation / 1 held-out test`), đánh giá riêng Camera 17 và Camera 18.
   - Bộ **23 đặc trưng Tĩnh + Quỹ đạo Chuỗi thời gian** (`extract_rehab24_temporal_features.py`) đối chứng 6 phương pháp (`Majority`, `Rule`, `Logistic Regression`, `Random Forest`, `XGBoost`, `MLP`) kèm **Ablation Study** và **Permutation Feature Importance** (`benchmark_rehab24_ml_suite.py`).
3. **Tầng 3 — ReAct Function-Calling AI Agent & TF-IDF RAG (`backend/app/services/`, `backend/app/core/biomechanics_rag.py`):**
   - Vòng lặp suy luận đa bước (`max_steps = 3`) tương thích nguyên bản **Gemini REST Function Calling**, **OpenAI Tool Calls** và **Offline ReAct Agent**.
   - **4 công cụ thực thi thật:** `get_session_overview`, `inspect_rep_kinematics(rep_id)`, `compare_user_history(last_n)` (truy vấn SQLite lịch sử cá nhân), và `search_biomechanics_kb(query)` (**TF-IDF Cosine RAG** trên kho tri thức *Schoenfeld 2010*, *Myer et al. 2014/2015 NSCA*, *Sánchez-Medina & González-Badillo 2011*).
   - Lưu vết gọi công cụ (`tool_trace`) trong SQLite và hiển thị trực tiếp trên Studio kèm chip tua video tới đúng điểm đáy từng Rep.

---

## 2. Kết quả Thực nghiệm Nổi bật trên REHAB24-6

### A. Cải tiến Đếm Rep (`conservative bilateral_supplement` — [docs/33](docs/33-rehab24-test-va-tich-hop.md))
- **Train (7 người):** `239/290` $\rightarrow$ **`257/290`** khoảng rep-camera khớp nhãn nguồn.
- **Validation (1 người):** `32/54` $\rightarrow$ **`54/54`**.
- **Held-out Test (1 người `PM_118`, chạy 1 lần duy nhất sau khóa tiêu chí):** Cam 17 tăng `12/23` $\rightarrow$ **`13/23`**, Cam 18 giữ **`22/23`**, **0 dự đoán thừa**.

### B. Đối chứng 6 Mô hình ML, Ablation Thời gian & Explainability (Dev: 7-subject LOSO-CV + Validation — [docs/38](docs/38-rehab24-ml-comparison-va-explainability.md))
| Phương pháp (`Combined-23`) | Cam 17 LOSO Macro F1 | Cam 17 Val Macro F1 | Cam 18 LOSO Macro F1 | Cam 18 Val Macro F1 |
|---|---:|---:|---:|---:|
| `Majority` | 0.4000 | 0.4375 | 0.3781 | 0.4375 |
| `Rule (knee<=100°, trunk<=45°)` | 0.5079 | 0.1099 | 0.5032 | 0.3647 |
| `Logistic Regression` | 0.5810 | 0.8480 | **0.7389** | 0.6769 |
| `Random Forest` | 0.5495 | **0.9429** | 0.5876 | **0.8071** |
| `XGBoost` | **0.6269** | 0.6824 | 0.5401 | 0.6454 |
| `MLP (24, 12)` | 0.5892 | 0.8480 | 0.6715 | 0.7692 |

- **Ablation (`Static-11` $\rightarrow$ `Combined-23`):** **8/8 cặp (4 mô hình × 2 camera)** đều tăng `LOSO Macro F1` khi thêm đặc trưng động học chuỗi thời gian (tăng mạnh nhất **`+14.98%`** với XGBoost Cam 17 và **`+12.14%`** với MLP Cam 18).
- **Permutation Feature Importance:** Top đặc trưng quyết định nhất trên cả 2 camera là `shin_angle_at_bottom`, `trunk_shin_diff` (*Myer et al. 2014*), `trunk_phase_75` (bắt lỗi *Good-Morning Squat* ở 75% chu kỳ rep), và `peak_eccentric_vel` / `smoothness_score` (*Schoenfeld 2010*).

---

## 3. Lưu trữ Dữ liệu & Bảo mật

| Thành phần | Công nghệ / Đường dẫn cục bộ | Ghi chú bảo mật |
|---|---|---|
| **Database** | **SQLite** (`data/outputs/analyses/analyses.sqlite3`) | Bật `PRAGMA foreign_keys = ON`, mật khẩu băm `scrypt`, session token lưu hash SHA-256, chống brute-force (`HTTP 429`). |
| **Video tải lên** | `data/outputs/analyses/videos/<id>.mp4/.mov` | Nằm trong `.gitignore`, bảo vệ bằng vé đọc ngắn hạn **HMAC Media Ticket** (`?ticket=`), xóa sạch đồng bộ khi người dùng xóa phiên. |
| **Ảnh bằng chứng đáy Rep** | `data/outputs/analyses/evidence/<id>/rep_XX.jpg` | Tự động render khi phân tích xong và tự xóa kèm phiên. |
| **Gương Live (`/live`)** | Xử lý 100% MediaPipe WebAssembly trên trình duyệt | Không gửi hay lưu hình ảnh webcam lên server; chỉ lưu số đo góc & rep khi bấm *Kết thúc & Lưu*. |

---

## 4. Hướng dẫn Cài đặt & Khởi chạy

### Bước 1: Chuẩn bị `.env`
Tạo file `.env` từ mẫu [`.env.example`](.env.example) (đã nằm trong `.gitignore`):
- Dùng **Gemini:** điền `GEMINI_API_KEY=...` và `AI_COACH_PROVIDER=auto`.
- Dùng **OpenAI (khi demo):** điền `OPENAI_API_KEY=...` (`auto` tự ưu tiên OpenAI khi có key).
- Không có key / mất mạng: hệ thống tự động dùng **Offline ReAct Agent** vẫn gọi đủ 4 tool + TF-IDF RAG.

### Bước 2: Chạy Backend & Frontend (2 Terminal)

**Trên Windows Git Bash:**
```bash
# Terminal 1 — Backend API (FastAPI + SQLite + AI Coach Agent)
./.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```
```bash
# Terminal 2 — Frontend Web (Next.js 16)
cd frontend
npm install
npm run dev
```

*(Nếu dùng Windows PowerShell, thay `./.venv/Scripts/python.exe` bằng `.\.venv\Scripts\python.exe`).*

- Giao diện Web: **http://localhost:3000**
- Tài liệu API (Swagger): **http://127.0.0.1:8000/docs** · Health Check: **http://127.0.0.1:8000/health**

### Tài khoản Demo có sẵn (tự khởi tạo qua `backend/app/services/seed.py`)
| Vai trò | Email | Mật khẩu | Dữ liệu & Chức năng |
|---|---|---|---|
| **User mẫu 1** | `user@biomechanics.local` | `User123!` | Có sẵn 3 buổi tập tiến bộ qua 3 tuần (`/dashboard`, `/studio`, `/live`) |
| **User mẫu 2** | `athlete2@biomechanics.local` | `User123!` | Học viên trung cấp có dấu hiệu đổ thân & mỏi cuối set |
| **Admin** | `admin@biomechanics.local` | `Admin123!` | Bảng quản trị ẩn danh **Zero-PII** (`/admin`, chỉ hiện mã `HV-XXXXXX`) |

---

## 5. Kịch bản Chạy Demo Trực tiếp (5 Phút — 7 Bước)

| Bước | Đường dẫn | Thao tác Demo | Điểm nhấn cần chỉ cho Giảng viên / Người xem |
|---|---|---|---|
| **1. Landing Page 3D** | `/` | Rê chuột xoay mô hình 3D ở Hero, cuộn qua mục *Độ tin cậy & giới hạn*, bấm thử 3 tab *Demo mô phỏng*, đổi Sáng/Tối & VI/EN. | Giao diện chuyên nghiệp, minh bạch phạm vi khoa học (không nổ kết quả y khoa). |
| **2. Onboarding tài khoản mới** | `/register` → `/dashboard` | Đăng ký 1 tài khoản mới bất kỳ. | **Modal Hướng dẫn 3 bước** tự bật cho người mới + thanh Bắt đầu nhanh 3 bước. |
| **3. Phân tích Video Squat** | `/studio` | Tải 1 video chuẩn (VD: `data/raw/squats_good/rehab24_good_PM029_c18_set2_4reps.mp4`) hoặc video sai (`data/raw/squats_bad/rehab24_bad_PM043_c18_set1_4reps.mp4`), góc quay `Bên hông (khuyến nghị)` → bấm **▶ Bắt đầu phân tích**. | Thanh tiến trình 4 bước, vẽ khung xương `<canvas>` đồng bộ video, tua `±1f`, ảnh so sánh 2 Rep toàn thân (bấm phóng to lightbox). |
| **4. Chế độ Chuyên sâu & EvilCharts** | `/studio` (bấm `Chuyên sâu`) | Rê chuột trên **Đồ thị động học đồng bộ** và bấm lên 1 ghim `R1/R2`. | Tooltip kính mờ hiển thị tức thì góc gối – ngả thân theo giây, bấm là tua video đúng điểm đáy; xem CV% độ sâu & dấu hiệu mỏi cuối set. |
| **5. ReAct AI Agent + TF-IDF RAG** | `/studio` (cột phải) | Bấm chip **`▶ Xem Rep X`** trong thẻ đề xuất NSCA; bấm câu gợi ý số 3 (*"So với các buổi trước..."*); bấm mở **`⚡ Agent đã gọi N công cụ`**; bấm **`🔊 Nghe HLV đọc`** & chạm vào bé HLV Chibi 3D. | Video tự tua tới đúng điểm đáy Rep; chứng minh **AI Agent thật** tự gọi `compare_user_history` (SQLite) + `search_biomechanics_kb` (TF-IDF RAG trích dẫn Schoenfeld/Myer). |
| **6. Gương tập Live Webcam** | `/live` | Bấm **▶ Bắt đầu Webcam**, đứng nghiêng 90° thực hiện 2–3 nhịp Squat rồi bấm **`■ Kết thúc & Lưu`**. | Xử lý 100% WebAssembly trên trình duyệt (không gửi video), đếm rep & nhắc giọng tiếng Việt tức thì, lưu kết quả vào Dashboard. |
| **7. Dashboard & Admin Zero-PII** | `/dashboard` → `/admin` | Đăng nhập `user@biomechanics.local` xem biểu đồ xu hướng & cột Điểm Form; sau đó đăng nhập `admin@biomechanics.local` mở `/admin` và bấm **`Cấu hình ngưỡng`**. | Admin xem tiến độ tổng thể qua mã ẩn danh **`HV-XXXXXX`**, lọc trạng thái, xem ngưỡng `≤ 100° / ≤ 45°` mà ẩn hoàn toàn tên/email/video gốc và API key. |

---

## 6. Kiểm thử Tự động, CI/CD & Tái tạo Thực nghiệm ML

Dự án tích hợp sẵn **GitHub Actions CI/CD 4 Job** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)): *Repo Hygiene & Secret Guard* → *181+ Backend Pytest* → *Next.js TypeCheck & Build* → *Live Uvicorn E2E Smoke Test*.

```bash
# 1. Chạy toàn bộ 181 bài kiểm thử tự động (Unit + Integration + Security + ReAct Agent + ML)
./.venv/Scripts/python.exe -m pytest backend/tests/ -v

# 2. Tái tạo bộ 23 đặc trưng Tĩnh + Chuỗi thời gian & benchmark 6 mô hình ML trên REHAB24-6 (dev splits)
./.venv/Scripts/python.exe -u ai/data/extract_rehab24_temporal_features.py --camera 17 --output data/outputs/rehab24_ml_v2/temporal_features_cam17_dev.json --overwrite
./.venv/Scripts/python.exe -u ai/data/extract_rehab24_temporal_features.py --camera 18 --output data/outputs/rehab24_ml_v2/temporal_features_cam18_dev.json --overwrite
./.venv/Scripts/python.exe -u ai/data/benchmark_rehab24_ml_suite.py --overwrite
```
