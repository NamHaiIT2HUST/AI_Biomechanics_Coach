# REHAB24-6: Manual Review tập Train & Tiêu chí Tích hợp (Pre-registered)

Ngày ghi nhận: 2026-12-02. Tài liệu này khóa kết quả rà soát thủ công trên tập **train** và chốt tiêu chí Go/No-Go **trước khi** mở tập `test` cho đánh giá cuối một lần duy nhất.

## 1. Kết quả Manual Review 18 candidate bổ sung (tập Train)

Công cụ: `ai/data/review_rehab24_supplements.py` (kiểm tra SHA-256 video/model, xuất bảng ảnh 3 khung `START / BOTTOM / END` + đồ thị góc gối 2 bên, không sửa nhãn nguồn).

- Tổng số candidate được `conservative_supplements` thêm trên 7 subject train (14 video-camera): **18/18** (`review_label` riêng lưu ngoài Git tại `data/outputs/rehab24_supplement_review/manual_review_train.jsonl`).
- Kết quả rà soát trực quan 18/18 bảng ảnh QC:
  - `valid` (hợp lý): **18/18**
  - `duplicate` (đếm trùng): **0/18**
  - `uncertain` (không chắc chắn): **0/18**
- Phân bố theo camera và tư thế (`cam17_orientation`):
  - Camera 17 (`front`): **15/15 `valid`** (`PM_022`: 1, `PM_029`: 1, `PM_038`: 4, `PM_105`: 7, `PM_113`: 1, `PM_126`: 1).
  - Camera 18 (`half-profile`): **3/3 `valid`** (`PM_022`: 1, `PM_105`: 1, `PM_126`: 1).
- Lưu ý giới hạn: Trong 18 ca có một số ca mang cờ `extra_person >= 1` từ nguồn (`PM_022` c17/c18, `PM_105` c17, `PM_113` c17); ở các khung hình kiểm tra, skeleton MediaPipe vẫn bám đúng người tập chính và đáy dự đoán đều nằm trong khoảng nguồn tương ứng. Đây là kết quả rà trên tập train, không thay thế kiểm thử độc lập trên tập test.

## 2. Tiêu chí tích hợp Rep-Counter (Pre-registered Go/No-Go)

Trước khi chạy đánh giá cuối một lần trên tập `test` của REHAB24-6, thuật toán `conservative_supplements` (đóng băng từ commit `369ffa2`) chỉ được cân nhắc tích hợp vào pipeline/API **dưới dạng feature flag tùy chọn (`bilateral_supplement=False` mặc định)** khi thỏa đồng thời toàn bộ các điều kiện sau:

1. **An toàn chống đếm trùng trên tập Train:**
   - Số ca `duplicate` trong manual review phải bằng `0/18` (đã đạt).
   - Số `unmatched_predictions` trên từng video-camera train không tăng so với baseline (0 so với 0).
2. **Đánh giá cuối một lần trên tập Test (1 subject held-out, 2 camera 17 & 18):**
   - Báo cáo tách riêng theo **từng camera** (không cộng gộp thành rep độc lập) và ghi nhận rõ tỷ lệ rep bị gắn cờ `needs_review` / `low_visibility`.
   - **Không suy giảm:** Trên mỗi camera của tập test, `matched_supplement >= matched_baseline`.
   - **Không tăng dự đoán thừa:** Trên mỗi camera của tập test, `unmatched_predictions_supplement <= unmatched_predictions_baseline`.
   - **Lợi ích thực chất hoặc giữ an toàn:** Nếu có camera tăng `matched` mà không phát sinh `unmatched_predictions` mới, đạt **Go** để tích hợp sau feature flag; nếu phát sinh thêm `unmatched_predictions` hoặc làm giảm `matched`, quyết định **No-Go** (giữ nguyên pipeline baseline).
3. **Kỷ luật tích hợp sản phẩm (nếu Go):**
   - Giữ hành vi mặc định `bilateral_supplement=False` để bảo toàn tương thích ngược 100%.
   - Mọi rep bổ sung phải gắn metadata `supplemented: true`, `source_side` và giữ nguyên logic `needs_review` / cảnh báo góc quay khi `camera_view != 'side_90deg'` hoặc visibility thấp.
   - Không tinh chỉnh ngưỡng sau khi đã xem kết quả tập test.
