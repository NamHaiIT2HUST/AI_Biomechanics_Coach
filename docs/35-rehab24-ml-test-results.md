# REHAB24-6: Kết quả đánh giá cuối tập Test cho Baseline ML (Chặng 2)

Ngày ghi nhận: 2026-12-02. Đánh giá cuối một lần duy nhất trên tập `test` (`PM_118`, subject 9) bằng mô hình Logistic Regression đã đóng băng tại commit `ae4952a`. Không tinh chỉnh mô hình sau khi xem kết quả test.

## 1. Kết quả định lượng trên tập Test (`PM_118`, subject 9)

Lệnh chạy:

```bash
./.venv/Scripts/python.exe -u ai/data/evaluate_rehab24_ml_test.py --confirm-final-test
```

Output cục bộ (ngoài Git): `data/outputs/rehab24_ml/test_final_ml_evaluation.json`.

### Camera 17 (Coverage: 13/23 rep nguồn khớp, `1` / `0` = `8` / `5`)
| Phương án | Accuracy | Balanced Acc | Macro F1 | Precision / Recall lớp `0` | Precision / Recall lớp `1` | Confusion Matrix `[0, 1]` |
|---|---:|---:|---:|---|---|---|
| Majority (`most_frequent`) | 0.6154 | 0.5000 | 0.3810 | 0.0000 / 0.0000 | 0.6154 / 1.0000 | `[[0, 5], [0, 8]]` |
| Rule (`knee<=100, trunk<=45`) | 0.0000 | 0.0000 | 0.0000 | 0.0000 / 0.0000 | 0.0000 / 0.0000 | `[[0, 5], [8, 0]]` |
| **Logistic Regression (Frozen)** | **0.6154** | **0.6875** | **0.6061** | **0.5000 / 1.0000** | **1.0000 / 0.3750** | `[[5, 0], [5, 3]]` |

### Camera 18 (Coverage: 22/23 rep nguồn khớp, `1` / `0` = `17` / `5`)
| Phương án | Accuracy | Balanced Acc | Macro F1 | Precision / Recall lớp `0` | Precision / Recall lớp `1` | Confusion Matrix `[0, 1]` |
|---|---:|---:|---:|---|---|---|
| Majority (`most_frequent`) | 0.7727 | 0.5000 | 0.4359 | 0.0000 / 0.0000 | 0.7727 / 1.0000 | `[[0, 5], [0, 17]]` |
| Rule (`knee<=100, trunk<=45`) | 0.6364 | 0.7647 | 0.6239 | 0.3846 / 1.0000 | 1.0000 / 0.5294 | `[[5, 0], [8, 9]]` |
| **Logistic Regression (Frozen)** | **0.7727** | **0.8529** | **0.7471** | **0.5000 / 1.0000** | **1.0000 / 0.7059** | `[[5, 0], [5, 12]]` |

## 2. Đối chiếu tiêu chí đã khóa & Quyết định tích hợp

- **Tiêu chí trước Test:** Trên cả hai camera, `logreg` đều đạt `meets_pre_registered_criteria: true` (vượt cả `majority` và `rule` về `Balanced Accuracy` và `Macro F1`, đồng thời đạt Recall `1.0000` trên lớp thiểu số `0`).
- **Quyết định sản phẩm (Bước 2.5):** **Giữ ở mức thực nghiệm nghiên cứu, chưa đưa vào kết luận kỹ thuật trên UI/API MVP**. Lý do:
  1. Tập test chỉ có **1 người** (`subject_id = 9`), hai camera quan sát cùng 23 rep thật (không phải 35 rep độc lập).
  2. Trên Camera 17 có 10/23 rep bị bỏ sót (selection bias ở góc `front`).
  3. Nhãn `correctness_source` của REHAB24-6 phản ánh quy ước bài tập phục hồi chức năng trong phòng lab, không phải chẩn đoán lỗi giải phẫu chi tiết cho video gym thực tế.

## 3. Tổng kết Chặng 2
Toàn bộ pipeline trích đặc trưng (`extract_rehab24_rep_features.py`), huấn luyện LOSO CV (`train_rehab24_baseline.py`) và đánh giá một lần trên test (`evaluate_rehab24_ml_test.py`) đã hoàn tất, có unit test hồi quy đầy đủ và sẵn sàng làm chương thực nghiệm Machine Learning cho báo cáo Project III.
