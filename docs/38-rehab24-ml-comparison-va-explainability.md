# Chặng 2 Mở rộng: Thực nghiệm Đa mô hình ML, Ablation Quỹ đạo Thời gian & Giải thích Sinh cơ học trên REHAB24-6 ( kèm Tổng quan ReAct AI Agent)

Ngày ghi nhận: 2026-12-28. Tài liệu này ghi lại trọn bộ thiết kế và kết quả thực nghiệm của 2 nâng cấp lõi AI cho học phần **Project III (SoICT – HUST)**:
1. **ReAct Function-Calling AI Agent + TF-IDF Sports Biomechanics RAG** (`backend/app/core/biomechanics_rag.py`, `backend/app/services/coach_tools.py`, `backend/app/services/coach_agent.py`).
2. **Mở rộng Đặc trưng Động học Chuỗi thời gian (23 đặc trưng), Đối chứng 6 Phương pháp ML, Ablation Study & Permutation Feature Importance** trên tập phát triển (`train` + `validation`) của **REHAB24-6** (`ai/data/extract_rehab24_temporal_features.py`, `ai/data/benchmark_rehab24_ml_suite.py`).

> **Kỷ luật dữ liệu nghiêm ngặt:** Toàn bộ thực nghiệm so sánh 6 mô hình, nghiên cứu Ablation và đo độ quan trọng đặc trưng chỉ thực hiện trên **`train` (7 người tập, đánh giá bằng Leave-One-Subject-Out CV)** và **`validation` (1 người tập độc lập, Subject `1` / `PM_008`)**. Tập **`test` (`PM_118`, Subject `9`) hoàn toàn không được chạm lại** để tránh rò rỉ quyết định chọn mô hình (selection bias).

---

## Phần A. Kiến trúc ReAct Tool-Calling AI Agent & TF-IDF RAG (Chặng 1)

Thay vì truyền tĩnh một chuỗi văn bản hoặc tra bảng cố định, trợ lý HLV AI được nâng cấp lên vòng lặp suy luận đa bước (**ReAct / Multi-Turn Function Calling**, tối đa `3` bước gọi công cụ) tương thích đồng thời giao thức `functionDeclarations → functionCall → functionResponse` của **Gemini REST API**, `tools → tool_calls → role:"tool"` của **OpenAI API** và **Offline ReAct Fallback**:

| Công cụ thực thi (`coach_tools.py`) | Nguồn dữ liệu thực tế | Tác dụng trong vòng lặp suy luận của Agent |
|---|---|---|
| `get_session_overview()` | Kết quả phiên phân tích & `scoring.py` | Lấy số rep, Điểm Form `0–100`, góc gối/ngả thân TB, CV%, cờ mỏi cuối set và cảnh báo góc quay. |
| `inspect_rep_kinematics(rep_id)` | Mảng `reps` & `advanced_metrics` | Đọc sâu 1 rep cụ thể: góc gối, ngả thân, góc ống chân, lệch thân–ống chân, vận tốc hạ/đẩy, độ mượt và rule vi phạm. |
| `compare_user_history(last_n=5)` | Truy vấn trực tiếp **SQLite** (`analyses`) | Đối chiếu tối đa 5 buổi hoàn tất trước đó của học viên để tính $\Delta\text{Form Score}$, $\Delta\text{Góc gối}$ và $\Delta\text{Ngả thân}$ theo thời gian. |
| `search_biomechanics_kb(query, top_k)` | Chỉ mục vector **TF-IDF + Cosine Similarity** (`biomechanics_rag.py`) | Truy xuất `< 3 ms` trên kho 16 tài liệu sinh cơ học chuẩn hóa từ *Schoenfeld (2010, JSCR)*, *Myer et al. (2014/2015, NSCA)*, *Sánchez-Medina & González-Badillo (2011)* để lấy cơ chế giải phẫu, bài bổ trợ và trích dẫn khoa học. |

Mọi lời gọi công cụ đều được lưu bền vững vào cột `tool_trace` của bảng `chat_messages` trong SQLite và hiển thị minh bạch trên giao diện Studio (`⚡ Agent đã gọi N công cụ`).

---

## Phần B. Thực nghiệm ML Chuỗi thời gian & Giải thích Mô hình trên REHAB24-6 (Chặng 2)

### 1. Thiết kế 23 Đặc trưng: Tĩnh (`Static-11`) + Động học Quỹ đạo Thời gian (`Temporal-12`)

Các trường ID, siêu dữ liệu ghi hình và `min_visibility_in_rep` bị loại hoàn toàn khỏi ma trận đặc trưng $X$:
- **Nhóm `Static-11` (11 đặc trưng tĩnh & thời lượng cơ bản):**
  `min_knee_angle`, `knee_rom`, `min_hip_angle`, `hip_rom`, `trunk_lean_at_bottom`, `max_trunk_lean`, `eccentric_duration_s`, `concentric_duration_s`, `pause_duration_s`, `total_duration_s`, `eccentric_ratio`.
- **Nhóm `Temporal-12` (12 đặc trưng động học nâng cao & quỹ đạo chuẩn hóa theo pha):**
  - *Liên kết trục khớp:* `shin_angle_at_bottom` (độ nghiêng ống chân tại đáy), `trunk_shin_diff` (độ lệch song song thân – ống chân).
  - *Vận tốc & Độ mượt đạo hàm bậc 2:* `peak_eccentric_vel`, `peak_concentric_vel`, `concentric_eccentric_vel_ratio`, `smoothness_score` ($\exp(-\text{RMS}(\ddot{\theta})/1200) \times 100$).
  - *Hình dạng quỹ đạo chuẩn hóa theo pha chu kỳ rep ($\tau \in \{25\%, 50\%, 75\%\}$ bằng nội suy tuyến tính):* `knee_phase_25`, `knee_phase_50`, `knee_phase_75`, `trunk_phase_25`, `trunk_phase_50`, `trunk_phase_75`.

Lệnh tái tạo hoàn toàn kết quả (chạy với `SEED = 20261228`):
```bash
./.venv/Scripts/python.exe -u ai/data/extract_rehab24_temporal_features.py --camera 17 --output data/outputs/rehab24_ml_v2/temporal_features_cam17_dev.json
./.venv/Scripts/python.exe -u ai/data/extract_rehab24_temporal_features.py --camera 18 --output data/outputs/rehab24_ml_v2/temporal_features_cam18_dev.json
./.venv/Scripts/python.exe -u ai/data/benchmark_rehab24_ml_suite.py
```

---

### 2. Kết quả Đối chứng 6 Phương pháp trên Bộ 23 Đặc trưng (`Combined-23`)

Tất cả bước tiền xử lý (`SimpleImputer(median)` + `StandardScaler`) và trọng số cân bằng lớp thiểu số (`class_weight='balanced'` / `compute_sample_weight('balanced')`) đều được khớp **nghiêm ngặt bên trong từng fold huấn luyện**.

#### 2.1. Camera 17 (`Train`: 132 rep từ 7 người, nhãn `1`/`0` = `88`/`44`; `Validation`: 27 rep từ 1 người, nhãn `1`/`0` = `21`/`6`)

| Phương pháp | LOSO Acc | LOSO Balanced Acc | LOSO Macro F1 | LOSO CM `[0, 1]` | Val Balanced Acc | Val Macro F1 | Val CM `[0, 1]` |
|---|---:|---:|---:|---|---:|---:|---|
| `Majority` | 0.6667 | 0.5000 | 0.4000 | `[[0, 44], [0, 88]]` | 0.5000 | 0.4375 | `[[0, 6], [0, 21]]` |
| `Rule (knee<=100, trunk<=45)` | 0.5152 | 0.5341 | 0.5079 | `[[26, 18], [46, 42]]` | 0.1310 | 0.1099 | `[[0, 6], [16, 5]]` |
| `Logistic Regression` | 0.6364 | 0.5795 | 0.5810 | `[[18, 26], [22, 66]]` | 0.8690 | 0.8480 | `[[5, 1], [2, 19]]` |
| `Random Forest` | 0.5909 | 0.5511 | 0.5495 | `[[19, 25], [29, 59]]` | **0.9167** | **0.9429** | `[[5, 1], [0, 21]]` |
| **`XGBoost`** | **0.6742** | **0.6250** | **0.6269** | `[[21, 23], [20, 68]]` | 0.8095 | 0.6824 | `[[6, 0], [8, 13]]` |
| `MLP (24, 12)` | 0.6288 | 0.5909 | 0.5892 | `[[21, 23], [26, 62]]` | 0.8690 | 0.8480 | `[[5, 1], [2, 19]]` |

#### 2.2. Camera 18 (`Train`: 125 rep từ 7 người, nhãn `1`/`0` = `76`/`49`; `Validation`: 27 rep từ 1 người, nhãn `1`/`0` = `21`/`6`)

| Phương pháp | LOSO Acc | LOSO Balanced Acc | LOSO Macro F1 | LOSO CM `[0, 1]` | Val Balanced Acc | Val Macro F1 | Val CM `[0, 1]` |
|---|---:|---:|---:|---|---:|---:|---|
| `Majority` | 0.6080 | 0.5000 | 0.3781 | `[[0, 49], [0, 76]]` | 0.5000 | 0.4375 | `[[0, 6], [0, 21]]` |
| `Rule (knee<=100, trunk<=45)` | 0.5200 | 0.5038 | 0.5032 | `[[21, 28], [32, 44]]` | 0.3810 | 0.3647 | `[[1, 5], [9, 12]]` |
| **`Logistic Regression`** | **0.7520** | **0.7381** | **0.7389** | `[[33, 16], [15, 61]]` | 0.7143 | 0.6769 | `[[4, 2], [5, 16]]` |
| `Random Forest` | 0.6320 | 0.5886 | 0.5876 | `[[19, 30], [16, 60]]` | **0.8452** | **0.8071** | `[[5, 1], [3, 18]]` |
| `XGBoost` | 0.5920 | 0.5448 | 0.5401 | `[[16, 33], [18, 58]]` | 0.6548 | 0.6454 | `[[3, 3], [4, 17]]` |
| `MLP (24, 12)` | 0.6880 | 0.6709 | 0.6715 | `[[29, 20], [19, 57]]` | 0.8214 | 0.7692 | `[[5, 1], [4, 17]]` |

**Nhận xét khoa học từ bảng đối chứng:**
1. **Hạn chế của ngưỡng cứng 2 biến (`Rule`):** Khi góc quay và cơ địa người tập thay đổi giữa các subject trong REHAB24-6 (đặc biệt trên Camera 17 có nhiều góc `front`/chéo), luật cứng `knee <= 100°, trunk <= 45°` chỉ đạt LOSO Macro F1 `~0.50` và sụt xuống `0.1099` trên Validation Cam 17. Tất cả các mô hình học máy đa đặc trưng đều vượt xa luật cứng.
2. **Đánh đổi Bias–Variance trên tập ít người tập ($N = 7$ người train):**
   - Ở **Camera 18** (góc nghiêng/bên hông có tính tuyến tính hình học rõ ràng), mô hình điều chuẩn L2 mạnh **`Logistic Regression` (`LOSO Macro F1 = 0.7389`)** và mạng nơ-ron nhỏ **`MLP (24, 12)` (`LOSO Macro F1 = 0.6715`, `Val Macro F1 = 0.7692`)** tổng quát hóa qua người tập mới ổn định hơn các mô hình cây phức tạp dễ khớp theo thói quen cá nhân của từng người tập.
   - Ngược lại, ở **Camera 17** (pha trộn nhiều hướng đứng `front` và `side` tạo ranh giới phi tuyến), **`XGBoost` (`LOSO Macro F1 = 0.6269`)** và **`MLP` (`0.5892`)** chiếm ưu thế, trong khi **`Random Forest`** đạt đỉnh trên Validation của cả hai camera (`0.9429` trên Cam 17 và `0.8071` trên Cam 18).

---

### 3. Nghiên cứu Ablation: Đóng góp của Đặc trưng Quỹ đạo Thời gian (`Static-11` vs `Temporal-12` vs `Combined-23`)

Bảng dưới so sánh **LOSO-CV Macro F1** trên 7 người tập `train`:

| Mô hình | Cam 17: `Static-11` | Cam 17: `Temporal-12` | Cam 17: `Combined-23` | $\Delta$ Cam 17 (`Combined - Static`) | Cam 18: `Static-11` | Cam 18: `Temporal-12` | Cam 18: `Combined-23` | $\Delta$ Cam 18 (`Combined - Static`) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `Logistic Regression` | 0.5575 | 0.5785 | **0.5810** | **`+0.0235`** | 0.7125 | **0.7483** | 0.7389 | **`+0.0264`** |
| `Random Forest` | 0.4550 | **0.6143** | 0.5495 | **`+0.0945`** | 0.5567 | 0.5265 | **0.5876** | **`+0.0309`** |
| `XGBoost` | 0.4771 | **0.6525** | 0.6269 | **`+0.1498`** | 0.5331 | 0.5328 | **0.5401** | **`+0.0070`** |
| `MLP (24, 12)` | 0.5171 | 0.5739 | **0.5892** | **`+0.0721`** | 0.5501 | 0.6010 | **0.6715** | **`+0.1214`** |

**Kết quả nổi bật:** **8/8 cặp (4 mô hình × 2 camera) đều tăng `LOSO Macro F1`** khi bổ sung đặc trưng động học chuỗi thời gian (`Combined-23` so với `Static-11`), với mức tăng lớn nhất lên tới **`+14.98%` (XGBoost Cam 17)** và **`+12.14%` (MLP Cam 18)**. Ngay cả khi chỉ dùng riêng 12 đặc trưng thời gian (`Temporal-12`), hiệu năng trên Camera 17 đã đạt **`0.6525`** (XGBoost) và trên Camera 18 đạt **`0.7483`** (Logistic Regression).

---

### 4. Giải thích Sinh cơ học (Permutation Feature Importance)

Đo mức suy giảm `Macro F1` ($\Delta \text{F1}$, trung bình qua `10` lần xáo trộn ngẫu nhiên) cho thấy sự thống nhất rất cao với y văn sinh cơ học thể thao:

#### Top đặc trưng quan trọng nhất (Validation & Train Permutation Importance)
1. **`shin_angle_at_bottom` & `trunk_shin_diff`** *(Nhóm Liên kết Trục Thân – Ống chân)*:
   - Đứng **#1 tuyệt đối** trên cả Camera 17 và Camera 18 ở hầu hết các mô hình (Validation RF: $\Delta \text{F1} = +0.1772$ trên Cam 17 và $+0.1255$ trên Cam 18; Train LogReg Cam 18: $+0.2484$ cho `shin_angle_at_bottom` và $+0.0946$ cho `trunk_shin_diff`).
   - **Ý nghĩa sinh cơ học:** Khớp hoàn toàn với khung đánh giá *Back Squat Assessment* của **Myer et al. (2014, NSCA)**: góc tiến ống chân (phụ thuộc biên độ gập cổ chân *ankle dorsiflexion*) và độ song song giữa thân trên với ống chân quyết định việc người tập giữ được trọng tâm hay bị đổ gập người bù trừ.
2. **`trunk_phase_75` & `knee_phase_75`** *(Nhóm Hình dạng Quỹ đạo tại 75% chu kỳ rep — giữa pha đứng lên)*:
   - Đứng **#1 trên Train LogReg Cam 17** ($\Delta \text{F1} = +0.2034$), **#2 trên Validation LogReg Cam 17** ($+0.1999$), và nằm trong **Top 3–5** của Random Forest & XGBoost trên cả hai camera.
   - **Ý nghĩa sinh cơ học:** Tại thời điểm 75% chu kỳ (giữa pha đẩy lên *concentric*), nếu hông bắn lên nhanh hơn vai (*Good-Morning Squat*), `trunk_phase_75` vẫn giữ giá trị cao bất thường dù ở điểm đáy (50%) người tập chưa đổ người quá nhiều. Đặc trưng tĩnh chỉ đo tại 1 frame đáy không thể bắt được lỗi động lực học này.
3. **`peak_eccentric_vel` & `smoothness_score`** *(Nhóm Vận tốc góc & Độ mượt chuyển động)*:
   - Đứng **#2 trên Validation Random Forest** ở cả hai camera ($\Delta \text{F1} = +0.0675$ trên Cam 17 và $+0.0716$ trên Cam 18; `smoothness_score` đạt $+0.0535$).
   - **Ý nghĩa sinh cơ học:** Phản ánh khả năng kiểm soát ly tâm (*eccentric control*, **Schoenfeld 2010**) — thả rơi tự do quá nhanh hoặc chuyển động giật cục làm tăng mô-men xoắn đột ngột tại khớp gối ở điểm đảo chiều.

---

### 5. Giới hạn Nghiên cứu & Định hướng Đồ án Tốt nghiệp

1. **Quy mô người tập:** Tập phát triển gồm 7 người `train` và 1 người `validation` (tập `test` 1 người được giữ đóng băng theo đánh giá tại `docs/35`). Cỡ mẫu theo người còn nhỏ nên phương sai giữa từng cá nhân trong LOSO-CV còn đáng kể.
2. **Bản chất nhãn nguồn:** `correctness_source` trong REHAB24-6 là nhãn nhị phân tổng quát cho bài tập phục hồi chức năng, không phải nhãn đa lỗi giải phẫu độc lập; do đó hệ thống sản phẩm vẫn giữ đánh giá theo ngưỡng minh bạch + cờ độ tin cậy + ReAct AI Coach tham khảo phi y khoa.
3. **Hướng mở rộng cho Đồ án Tốt nghiệp:** Thu thập thêm tập dữ liệu đa bài tập (*Squat, Deadlift, Lunge, Push-up*) với $\ge 25$ người tập gắn nhãn đa lỗi cụ thể, và huấn luyện mô hình chuỗi thời gian đầu-cuối (**1D-CNN / TCN / Spatial-Temporal GCN**) trên toàn bộ chuỗi khớp 3D.
