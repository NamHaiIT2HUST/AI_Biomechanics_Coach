# Mục lục Tài liệu Kỹ thuật & Nghiên cứu (`docs/`)

Toàn bộ tài liệu thiết kế, thực nghiệm và kiểm chứng của dự án **AI Biomechanics Coach (Project III — SoICT, HUST)** được tổ chức theo tiến trình thời gian (`01` → `38`):

## 1. Kiến trúc, Lõi Cơ sinh học & Thiết kế MVP (`01` – `19`)
- **Nền tảng & Pipeline:** `01` → `14` (góc khớp 2D, lọc Savitzky–Golay, máy trạng thái FSM, gán nhãn & đánh giá rep).
- **API & Web MVP:** `15-api-contract-mvp.md`, `16-lo-trinh-sau-backend.md`, `17-kiem-thu-mvp-va-training.md`, `18-ke-hoach-sau-smoke-test-mvp.md`, `19-ra-soat-logic-va-giao-dien.md`.

## 2. Nghiên cứu Cải thiện Đếm Rep & Dữ liệu REHAB24-6 (`20` – `35`)
- **Khảo sát & Chuẩn bị dữ liệu:** `20-khao-sat-thoi-luong-rep.md` → `30-rehab24-dong-bo-va-doi-chieu.md`.
- **Thực nghiệm & Kiểm chứng tách người (Subject-Disjoint):** `31-rehab24-thu-nghiem-dem-rep.md`, `32-rehab24-manual-review-va-tieu-chi.md`, `33-rehab24-test-va-tich-hop.md`.
- **ML Baseline & Test:** `34-rehab24-ml-baseline-va-tieu-chi.md`, `35-rehab24-ml-test-results.md`.

## 3. Nâng cấp Chuyên sâu: E2E, Động học, ML 6 Mô hình & Explainability (`36` – `38`)
- `36-kiem-thu-e2e-va-benchmark-mvp.md` — Kiểm thử E2E & đo benchmark tốc độ xử lý.
- `37-nang-cap-tinh-nang-sinh-co-hoc.md` — Bổ sung phân tích độ mượt (Smoothness), độ ổn định thân–ống chân và dấu hiệu mỏi cuối set.
- `38-rehab24-ml-comparison-va-explainability.md` — So sánh 6 mô hình ML (23 đặc trưng Static + Temporal), nghiên cứu Ablation và Permutation Feature Importance.
