# Kiểm thử E2E, Benchmark Hiệu năng CPU & Kịch bản Demo MVP

Ngày ghi nhận: 2026-12-02. Báo cáo kết quả chạy end-to-end qua FastAPI `TestClient` kết hợp **MediaPipe Pose Landmarker Heavy thật** trên CPU.

## 1. Môi trường & Lệnh benchmark tái lập

- **Hệ điều hành:** Windows (`Windows-10-10.0.26300-SP0`), Python `3.11.9`
- **CPU:** `Intel64 Family 6 Model 165 Stepping 2, GenuineIntel` (`12` logical cores), không dùng GPU rời cho pose.
- **Lệnh chạy lại:**

```bash
./.venv/Scripts/python.exe -u scripts/benchmark_mvp_e2e.py
```

Mỗi ca kiểm thử thực hiện trọn vòng đời: `POST /api/v1/analyses` (202) $\to$ polling `GET /api/v1/analyses/{id}` đến `completed` $\to$ kiểm tra `GET /video` (200 và Range 206) $\to$ kiểm tra `GET /reps/{rep_id}/snapshot` (JPEG hợp lệ) $\to$ `DELETE /api/v1/analyses/{id}` (204, xác nhận xóa sạch file video & thư mục `evidence`).

## 2. Kết quả Benchmark CPU thực tế

| Video | Góc quay (`camera_view`) | Chế độ (`count_mode`) | `bilateral_supplement` | Số frame | Thời gian (s) | Tốc độ hiệu dụng (FPS) | Coverage | Rep phát hiện | Ảnh đáy JPEG | Ứng viên ngắn |
|---|---|---|---|---:|---:|---:|---|---:|---:|---:|
| `test_squat.mp4` | `side_90deg` | `standard` | `false` | 178 | 12.301 | 14.47 | `complete` | 1 | 1/1 OK | 2 |
| `test_squat.mp4` | `side_90deg` | `fast` | `true` | 178 | 13.208 | 13.48 | `complete` | 2 | 2/2 OK | 1 |
| `test_squat.mp4` | `front_0deg` | `standard` | `false` | 178 | 12.839 | 13.86 | `complete` | 1 | 1/1 OK | 2 |
| `sample_squat.mp4` | `side_90deg` | `standard` | `false` | 614 | 39.417 | 15.58 | `complete` | 2 | 2/2 OK | 1 |

- **Kiểm chứng từ chối kết luận khi sai góc quay:** Ở ca `front_0deg`, toàn bộ rule của rep phát hiện đều trả `status = "insufficient_data"` với `reason = "unsupported_camera_view"`, không tự kết luận form.
- **Nhận xét hiệu năng:** Tốc độ xử lý trọn pipeline (decode + MediaPipe Heavy + Savitzky-Golay + FSM + render ảnh điểm đáy) ổn định quanh **13.5 – 15.6 FPS trên CPU**. Video dài 6 giây (~178 frame) xử lý xong trong ~12–13 giây; video dài 20 giây (~614 frame) xử lý xong trong ~39 giây.

## 3. Kiểm thử hệ thống toàn diện trước Demo

- **Backend (`pytest backend/tests/`):** **152/152 PASS**.
- **Frontend (`npm run build`):** Biên dịch Next.js production thành công, 0 lỗi TypeScript/lint.

## 4. Kịch bản Demo 5 phút trước Hội đồng

### Chuẩn bị (30 giây trước giờ trình bày)
- **Terminal 1 (Backend):**
  ```bash
  cd /d/Project/AI_Biomechanics_Coach/backend
  ../.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
  ```
- **Terminal 2 (Frontend):**
  ```bash
  cd /d/Project/AI_Biomechanics_Coach/frontend
  npm run dev
  ```
- Mở sẵn trình duyệt tại `http://localhost:3000` (và tab phụ `http://127.0.0.1:8000/docs` để minh họa Swagger OpenAPI).

### Luồng trình bày 3 tình huống (4 phút)
1. **Ca 1 — Phân tích video Squat chuẩn (`sample_squat.mp4` hoặc `test_squat.mp4`, `side_90deg`, `Mặc định`):**
   - Upload video, nhấn **Phân tích video**, giải thích luồng async queue + polling.
   - Khi hoàn tất: chỉ vào **ảnh khung xương điểm đáy** của từng rep (xác nhận vị trí đặt khớp + số đo góc gối/thân), nhấn vào rep để **tua video đến đúng điểm đáy**, và chỉ phần **Thời gian từng pha** (hạ / đứng lên / gần đáy).
2. **Ca 2 — Thử nghiệm chế độ nhanh / bổ sung hai bên & Cảnh báo minh bạch:**
   - Bật chế độ **Nhanh hơn (0,8s)** + **Bổ sung rep hai bên (thử nghiệm)** trên `test_squat.mp4` để cho thấy rep thứ 2 được phát hiện kèm `short_motion_candidates`, nhấn mạnh cảnh báo thử nghiệm và yêu cầu đối chiếu video gốc.
3. **Ca 3 — Kiểm chứng Quality Gate khi sai góc quay (`front_0deg`) & Quản lý dữ liệu:**
   - Chọn góc quay `Nhìn từ phía trước`, phân tích lại để chứng minh hệ thống trả về `Chưa đủ dữ liệu` (từ chối phán đoán bừa khi góc quay không phù hợp).
   - Nhấn **Tải báo cáo JSON** để minh họa dữ liệu cấu trúc (kèm SHA-256 config), sau đó nhấn **Xóa video và kết quả** (có xác nhận) để minh họa cơ chế dọn sạch dữ liệu cục bộ.
