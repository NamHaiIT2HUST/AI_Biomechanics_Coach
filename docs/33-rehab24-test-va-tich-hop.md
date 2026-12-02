# REHAB24-6: Đánh giá cuối tập Test & Tích hợp Feature Flag

Ngày ghi nhận: 2026-12-02. Đánh giá cuối một lần duy nhất trên tập `test` của REHAB24-6 được thực hiện sau khi đã khóa manual review, tiêu chí Go/No-Go và script đánh giá tại commit `df22d97`. Không chỉnh sửa ngưỡng hay thuật toán sau khi xem kết quả test.

## 1. Kết quả đánh giá cuối trên tập Test (1 subject held-out: `PM_118`, subject 9)

Lệnh chạy:

```bash
./.venv/Scripts/python.exe -u ai/data/evaluate_rehab24_test.py --confirm-final-test
```

Output cục bộ (ngoài Git): `data/outputs/rehab24_benchmark/test_final_evaluation.json`.

| Camera | Khoảng nguồn | Baseline khớp | Conservative supplements khớp | Dự đoán không khớp (cả 2) | Candidate bổ sung | Tỷ lệ rep `no_low_visibility_detected` |
|---|---:|---:|---:|---:|---:|---:|
| 17 | 23 | 12 | 13 | 0 | 1 | 13/13 (100%) |
| 18 | 23 | 22 | 22 | 0 | 0 | 22/22 (100%) |

- **Chi tiết camera 17:** Baseline tự chọn bên `right` (coverage `complete`), khớp 12/23; 11 khoảng bỏ sót đều thuộc `cam17_orientation = front`. `conservative_supplements` giữ nguyên 12 rep baseline và bổ sung 1 rep sạch từ bên `left`, nâng số khớp lên **13/23**, 0 dự đoán không khớp.
- **Chi tiết camera 18:** Baseline tự chọn bên `left` (coverage `complete`), khớp 22/23 (1 khoảng sót thuộc `front`). `conservative_supplements` giữ nguyên 22/23, thêm 0 candidate, 0 dự đoán không khớp.
- **Giới hạn bắt buộc nêu rõ:**
  - Tập `test` chỉ gồm **1 người** (`subject_id = 9`), hai camera ghi cùng 23 rep thật (không phải 46 rep độc lập).
  - Nhãn nguồn chỉ là khoảng đầu/cuối rep, không có nhãn `bottom_frame`; đồng bộ và quy ước frame chưa xác minh độc lập.
  - Kết quả này không chứng minh độ chính xác tổng quát trên người tập hoặc góc quay mới ngoài bộ dữ liệu.

## 2. Quyết định theo tiêu chí đã khóa: `GO_FEATURE_FLAG`

Đối chiếu với tiêu chí trong [tài liệu khóa tiêu chí](32-rehab24-manual-review-va-tieu-chi.md):
- `no_regression_matched`: `true` (Cam 17: 13 >= 12; Cam 18: 22 >= 22).
- `no_extra_unmatched_predictions`: `true` (0 <= 0 trên cả hai camera).
- `improved_any_camera`: `true` (Cam 17 tăng từ 12 lên 13).

## 3. Tích hợp có kiểm soát vào Backend / API / UI

- **Core (`backend/app/core/partial_landmark_analysis.py`, `backend/app/core/pipeline.py`):**
  - Thêm cờ `bilateral_supplement: bool = False` (mặc định `False` để bảo toàn 100% hành vi baseline).
  - Khi bật và cả hai bên đạt coverage `complete`, chỉ nhận các rep từ bên phụ có `quality_status == 'no_low_visibility_detected'` và không chồng thời gian với rep baseline; gắn `supplemented: true`, `source_side` và thêm cảnh báo xác minh trên video gốc.
- **API (`backend/app/api/analyses.py`):**
  - Thêm form field tùy chọn `bilateral_supplement: bool = Form(False)` tại `POST /api/v1/analyses`.
- **UI (`frontend/src/app/page.tsx`):**
  - Thêm tùy chọn **Bổ sung rep hai bên (thử nghiệm)** (mặc định tắt), hiển thị nhãn `Bổ sung (trái/phải)`, cảnh báo `Cần xem lại` và banner nhắc đối chiếu trên video gốc.
