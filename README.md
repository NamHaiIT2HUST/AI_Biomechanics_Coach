# AI Biomechanics Coach

[![CI/CD](https://github.com/NamHaiIT2HUST/AI_Biomechanics_Coach/actions/workflows/ci.yml/badge.svg)](https://github.com/NamHaiIT2HUST/AI_Biomechanics_Coach/actions/workflows/ci.yml)

**Đồ án Project III — Trường Công nghệ Thông tin và Truyền thông (SoICT), ĐHBK Hà Nội**

Hệ thống phân tích kỹ thuật động tác **Squat** kết hợp **Computer Vision (MediaPipe Pose Landmarker Heavy)**, **Động học & Chuỗi thời gian (Kinematics, Savitzky–Golay, FSM)**, **Machine Learning có đối chứng trên bộ dữ liệu REHAB24-6**, **ReAct Function-Calling AI Agent + TF-IDF RAG**, và **Ứng dụng Web Full-Stack (FastAPI + Next.js 16 + WebAssembly Live Mirror)**.

> **Tuyên bố giới hạn khoa học:** Các ngưỡng đánh giá và điểm Form đang ở mức thử nghiệm nghiên cứu, chỉ phục vụ hỗ trợ tham khảo kỹ thuật tập luyện và **không phải chẩn đoán y khoa hay cam kết an toàn tập luyện**.

---

## 1. Kiến trúc 3 Tầng Cốt lõi (AI / CV / AI Agent)

1. **Tầng 1 — Computer Vision & Xử lý Tín hiệu (`backend/app/core/`):**
   - Trích xuất 33 khớp 2D + world landmarks 3D bằng **MediaPipe Pose Landmarker Heavy** (`pose.py`, đảm bảo `timestamp_ms` tăng ngặt).
   - Tách các đoạn khung xương liên tục (`partial_landmark_analysis.py`), **không nội suy mù** qua đoạn khuyết pose, gắn cờ `needs_review` khi rep nằm trong bán kính lọc Savitzky–Golay (`±5` frame) quanh điểm mất khung.
   - Đếm rep bằng máy trạng thái **FSM** (`phases.py`) + cờ thử nghiệm **`bilateral_supplement`** đã kiểm chứng trên **REHAB24-6**.
   - Động học nâng cao (`biomechanics_insights.py`): ước lượng góc quay 2D+3D (`side_90deg / diagonal_45deg / front_0deg`), góc nghiêng ống chân, độ song song thân–ống chân, vận tốc góc eccentric/concentric, độ mượt từ RMS đạo hàm bậc 2 và phát hiện mỏi cuối set.

2. **Tầng 2 — Thực nghiệm Machine Learning trên REHAB24-6 (`ai/data/`, `docs/29..38`):**
   - Kỷ luật dữ liệu **subject-disjoint** nghiêm ngặt (`7 train / 1 validation / 1 held-out test`), đánh giá riêng Camera 17 và Camera 18, không gộp 2 camera cùng rep thành 2 mẫu độc lập.
   - Bộ **23 đặc trưng Tĩnh + Quỹ đạo Chuỗi thời gian** (`extract_rehab24_temporal_features.py`) đối chứng 6 phương pháp (`Majority`, `Rule`, `Logistic Regression`, `Random Forest`, `XGBoost`, `MLP`) kèm **Ablation Study** và **Permutation Feature Importance** (`benchmark_rehab24_ml_suite.py`).

3. **Tầng 3 — ReAct Function-Calling AI Agent & TF-IDF RAG (`backend/app/services/`, `backend/app/core/biomechanics_rag.py`):**
   - Vòng lặp suy luận đa bước (`max_steps = 3`) tương thích nguyên bản **Gemini REST Function Calling**, **OpenAI Tool Calls** và **Offline ReAct Agent**.
   - 4 công cụ thực thi thật: `get_session_overview`, `inspect_rep_kinematics(rep_id)`, `compare_user_history(last_n)` (truy vấn SQLite lịch sử cá nhân), và `search_biomechanics_kb(query)` (**TF-IDF Cosine RAG** trên kho tri thức *Schoenfeld 2010*, *Myer et al. 2014/2015 NSCA*, *Sánchez-Medina & González-Badillo 2011*).
   - Lưu vết gọi công cụ (`tool_trace`) vào SQLite và hiển thị minh bạch ngay trên Studio kèm chip tua video tới đúng điểm đáy từng Rep.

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

- **Ablation (`Static-11` $\rightarrow$ `Combined-23`):** **8/8 cặp (4 mô hình × 2 camera)** đều tăng `LOSO Macro F1` khi thêm đặc trưng động học chuỗi thời gian (lên tới **`+14.98%`** với XGBoost Cam 17 và **`+12.14%`** với MLP Cam 18).
- **Permutation Feature Importance:** Top đặc trưng quyết định nhất trên cả 2 camera là `shin_angle_at_bottom`, `trunk_shin_diff` (*Myer et al. 2014*), `trunk_phase_75` (bắt lỗi *Good-Morning Squat* ở 75% chu kỳ rep), và `peak_eccentric_vel` / `smoothness_score` (*Schoenfeld 2010*).

---

## 3. Hướng dẫn Cài đặt & Chạy Dự án (Windows Git Bash)

1. Tạo file `.env` từ [`.env.example`](.env.example) (đã được `.gitignore` bảo vệ):
   - Dùng **Gemini**: điền `GEMINI_API_KEY=...` và `AI_COACH_PROVIDER=auto`.
   - Dùng **OpenAI**: điền `OPENAI_API_KEY=...` (`auto` tự ưu tiên OpenAI khi có key).
   - Không có key / mất mạng: tự dùng **Offline ReAct Agent**.
2. Khởi chạy 2 Terminal song song:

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

- Web App: `http://localhost:3000` · Swagger API: `http://127.0.0.1:8000/docs`

### Tài khoản Demo (tự khởi tạo qua `seed.py`)
| Vai trò | Email | Mật khẩu | Chức năng chính |
|---|---|---|---|
| **User mẫu** | `user@biomechanics.local` | `User123!` | `/dashboard`, `/studio` (HLV AI Agent + Chibi 3D), `/live` (Webcam WASM) |
| **Admin** | `admin@biomechanics.local` | `Admin123!` | `/admin` (Quản trị ẩn danh Zero-PII `HV-XXXXXX`, xem cấu hình ngưỡng không lộ API key) |

---

## 4. Kiểm thử Tự động & Tái tạo Thực nghiệm ML

```bash
# Chạy toàn bộ 181 bài kiểm thử tự động (Unit + Integration + Security + ReAct Agent + ML)
./.venv/Scripts/python.exe -m pytest backend/tests/ -v

# Tái tạo bộ đặc trưng thời gian & benchmark 6 mô hình ML trên REHAB24-6 (dev splits)
./.venv/Scripts/python.exe -u ai/data/extract_rehab24_temporal_features.py --camera 17 --output data/outputs/rehab24_ml_v2/temporal_features_cam17_dev.json --overwrite
./.venv/Scripts/python.exe -u ai/data/extract_rehab24_temporal_features.py --camera 18 --output data/outputs/rehab24_ml_v2/temporal_features_cam18_dev.json --overwrite
./.venv/Scripts/python.exe -u ai/data/benchmark_rehab24_ml_suite.py --overwrite
```
