# REHAB24-6: Baseline ML nhẹ (LOSO + Validation) & Tiêu chí khóa trước Test

Ngày ghi nhận: 2026-12-02. Tài liệu này ghi nhận kết quả trích đặc trưng, huấn luyện LOSO CV trên tập `train` (7 subject) và đối chiếu trên `validation` (1 subject `PM_008`), đồng thời khóa cấu hình mô hình và tiêu chí Go/No-Go **trước khi** mở tập `test`.

## 1. Coverage và phân bố nhãn đầu vào

Công cụ: `ai/data/extract_rehab24_rep_features.py` (sử dụng pose cache có SHA-256 provenance, `bilateral_supplement=True`, tách riêng Camera 17 và Camera 18, không điền 0 cho rep bị bỏ sót).

| Camera | Split | Rep nguồn | Rep khớp (Coverage) | Lớp `1` / Lớp `0` | Rep bổ sung (`supplemented`) | Rep `needs_review` |
|---|---|---:|---:|---|---:|---:|
| 17 | Train (7 người) | 145 | 132 (91.0%) | 88 / 44 | 15 | 0 |
| 17 | Validation (1 người) | 27 | 27 (100.0%) | 21 / 6 | 14 | 0 |
| 18 | Train (7 người) | 145 | 125 (86.2%) | 76 / 49 | 3 | 3 |
| 18 | Validation (1 người) | 27 | 27 (100.0%) | 21 / 6 | 8 | 0 |

Vector đặc trưng đưa vào mô hình (`MODEL_FEATURES`, 11 đặc trưng động học/nhịp độ, loại bỏ hoàn toàn ID, split, nhãn, cờ môi trường và `visibility`):
`min_knee_angle`, `knee_rom`, `min_hip_angle`, `hip_rom`, `trunk_lean_at_bottom`, `max_trunk_lean`, `eccentric_duration_s`, `concentric_duration_s`, `pause_duration_s`, `total_duration_s`, `eccentric_ratio`.

## 2. Kết quả Train LOSO CV (7 người) & Validation (`PM_008`)

Công cụ: `ai/data/train_rehab24_baseline.py` (tiền xử lý `SimpleImputer(median)` + `StandardScaler` fit hoàn toàn bên trong từng fold).

### Camera 17
| Phương án | Train LOSO Bal. Acc | Train LOSO Macro F1 | Train LOSO CM `[0, 1]` | Val Bal. Acc | Val Macro F1 | Val CM `[0, 1]` |
|---|---:|---:|---|---:|---:|---|
| Majority (`most_frequent`) | 0.5000 | 0.4000 | `[[0, 44], [0, 88]]` | 0.5000 | 0.4375 | `[[0, 6], [0, 21]]` |
| Rule (`knee<=100, trunk<=45`) | 0.5341 | 0.5079 | `[[26, 18], [46, 42]]` | 0.1310 | 0.1099 | `[[1, 5], [19, 2]]` |
| **Logistic Regression** | **0.5568** | **0.5575** | `[[17, 27], [24, 64]]` | **0.9524** | **0.9036** | `[[6, 0], [2, 19]]` |
| Random Forest (`depth=3`) | 0.4716 | 0.4718 | `[[14, 30], [33, 55]]` | 0.8333 | 0.8773 | `[[4, 2], [0, 21]]` |

### Camera 18
| Phương án | Train LOSO Bal. Acc | Train LOSO Macro F1 | Train LOSO CM `[0, 1]` | Val Bal. Acc | Val Macro F1 | Val CM `[0, 1]` |
|---|---:|---:|---|---:|---:|---|
| Majority (`most_frequent`) | 0.5000 | 0.3781 | `[[0, 49], [0, 76]]` | 0.5000 | 0.4375 | `[[0, 6], [0, 21]]` |
| Rule (`knee<=100, trunk<=45`) | 0.5038 | 0.5032 | `[[21, 28], [32, 44]]` | 0.3810 | 0.3647 | `[[2, 4], [12, 9]]` |
| **Logistic Regression** | **0.7213** | **0.7221** | `[[32, 17], [16, 60]]` | **0.7619** | **0.7467** | `[[4, 2], [3, 18]]` |
| Random Forest (`depth=3`) | 0.6199 | 0.6216 | `[[24, 25], [19, 57]]` | 0.7024 | 0.7146 | `[[3, 3], [2, 19]]` |

**Nhận xét khả năng giải thích:**
- Quy tắc chiếu 2D cứng (`knee <= 100°`) suy giảm mạnh khi người tập quay góc `front`/`half-profile` (như Cam 17 Val chỉ đạt Bal. Acc `0.1310`).
- **Logistic Regression** dẫn đầu trên cả LOSO Train lẫn Validation ở cả 2 camera, với các đặc trưng đóng góp lớn nhất là `hip_rom`, `min_hip_angle`, `max_trunk_lean`, `knee_rom` và `min_knee_angle`.

## 3. Khóa mô hình & Tiêu chí đánh giá cuối trên Test (Pre-registered)

- **Mô hình được chọn & đóng băng trước khi mở test:** `logreg` (`logreg_cam17.joblib` và `logreg_cam18.joblib`, huấn luyện thuần túy trên `train`).
- **Tiêu chí đạt trên từng camera tập Test (`PM_118`, subject 9):**
  1. `balanced_accuracy(logreg) > max(balanced_accuracy(majority), balanced_accuracy(rule))`
  2. `macro_f1(logreg) > max(macro_f1(majority), macro_f1(rule))`
  3. `recall_class_0(logreg) > 0` (không sụp đổ dự đoán trên lớp thiểu số `0`).
- **Nguyên tắc tích hợp:** Do tập test chỉ có 1 subject (`PM_118`) trong môi trường lab phục hồi chức năng và nhãn `correctness_source` không phải chẩn đoán lỗi giải phẫu chi tiết, mô hình ML sẽ được báo cáo như thực nghiệm định lượng Chặng 2 và **không** thay thế bộ rule/quality gate hiện tại trong sản phẩm MVP.
