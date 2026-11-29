# REHAB24-6: rà soát và đối chiếu

## Kiểm tra trực quan bước đầu

`review_rehab24_alignment.py` tạo 14 bảng ảnh từ 7 video train × 2 camera; mỗi bảng gồm đầu rep và giữa rep cho 3 rep đầu/giữa/cuối. Sử dụng cùng chỉ số 0-based để vẽ tạm tọa độ 2D lên video; đây là giả thuyết kiểm tra, không phải xác nhận ground truth. Các ảnh nằm trong dữ liệu cục bộ bị Git bỏ qua và có thể chứa người thật, không tự công khai.

Đã xem 4 bảng `PM_022` camera 17/18, `PM_105` camera 17 và `PM_126` camera 18: các điểm nhìn chung nằm gần vị trí cơ thể ở những ảnh được lấy mẫu. Đây chỉ là đánh giá trực quan thô: không thể loại trừ lệch một vài frame, lỗi khớp cụ thể, bất đồng ở các đoạn khác, hoặc xác nhận nhãn rep. Các bảng còn lại chưa được đánh giá thủ công. Chưa mở cờ xác nhận đồng bộ.

Chạy để tạo bảng ở thư mục khác nếu mặc định đã tồn tại:

```bash
./.venv/Scripts/python.exe ai/data/review_rehab24_alignment.py --output data/outputs/rehab24_alignment_review
```

## Rà cờ dữ liệu

`audit_rehab24_quality.py` tạo manifest giữ nguyên tất cả các dòng, cộng cờ chất lượng; không đổi nhãn. Có 36 rep có người phụ đáng kể trong ít nhất một góc và 4 rep có cờ lỗi mocap. Mọi dòng vẫn bị đánh dấu chưa xác minh đồng bộ. `--decode-all` đọc tuần tự từng frame và so sánh số frame giải mã với metadata; kết quả từng video có SHA-256 và có thể tiếp tục nếu dừng giữa chừng. Số frame đọc được bằng metadata không chứng minh không có lỗi hình ảnh hay mốc frame đúng.

Ngày 2026-11-29 đã giải mã tuần tự đủ 18/18 video; số frame đọc được khớp metadata ở cả 18. Điều này không xác minh đồng bộ hay chất lượng mọi frame.

```bash
./.venv/Scripts/python.exe ai/data/audit_rehab24_quality.py
./.venv/Scripts/python.exe -u ai/data/audit_rehab24_quality.py --decode-all
```

## So sánh đếm rep thăm dò

`benchmark_rehab24_rep_count.py` chạy pipeline hiện tại trên một video train, so khớp tối đa một điểm đáy dự đoán với mỗi khoảng rep nguồn. Source chỉ có khoảng đầu/cuối, không có nhãn đáy; mốc cũng chưa xác minh đồng bộ, nên thống kê là thăm dò, không phải kết quả benchmark chính thức. Camera view để `unknown` vì hướng người tập có thể thay đổi trong một bản ghi. Kiểm tra trạng thái coverage trước khi diễn giải số đếm. Không dùng tập test để chỉnh tham số.

```bash
./.venv/Scripts/python.exe -u ai/data/benchmark_rehab24_rep_count.py --video-id PM_022 --camera 17 --output data/outputs/rehab24_benchmark/PM_022_c17.json
```

Lệnh xử lý video có thể mất lâu; output đã tồn tại sẽ không bị ghi đè. Cần thêm kiểm tra đồng bộ, rà nhãn, nhiều người và nhiều video trước khi rút kết luận về độ chính xác.

Lần chạy thăm dò ngày 2026-11-29 trên `PM_022` camera 17: pipeline đọc 2.757 frame, phát hiện pose 2.757/2.757 và báo coverage `complete`; 21 rep dự đoán đều nằm trong 21/22 khoảng rep nguồn. Khoảng chưa khớp là rep 10, frame nguồn 1160–1230, có cờ người phụ ở camera này. Đã xem 6 ảnh lấy mẫu trong khoảng này: có chuyển động squat và người phụ xuất hiện ở mép hình; điều đó không chứng minh nguyên nhân bỏ sót. Ảnh cục bộ: `data/outputs/rehab24_rep10_review.jpg`. Một video và giả thuyết so khớp tạm thời không đại diện cho độ chính xác chung. Kết quả chi tiết cục bộ: `data/outputs/rehab24_benchmark/PM_022_c17.json`.

Camera 18 của cùng bản ghi: pipeline đọc 2.757 frame, phát hiện pose 2.757/2.757, coverage `complete`; 12 dự đoán khớp 12/22 khoảng nguồn, không có dự đoán ngoài khoảng. 10 khoảng chưa khớp đều thuộc các đoạn mà nguồn ghi camera 17 là `half-profile` (camera 18 cũng nửa nghiêng); hai khoảng `half-profile` khác vẫn khớp. Hướng thay đổi theo rep nên không thể gắn một góc cố định cho cả video. Đây là dấu hiệu cần nghiên cứu, không đủ chứng minh góc quay là nguyên nhân hoặc cho phép thay đổi ngưỡng theo tập này. Kết quả cục bộ: `data/outputs/rehab24_benchmark/PM_022_c18.json`.

Hai báo cáo trên được tạo trước khi bổ sung SHA-256 của video và model vào script, nên không chứa hai mã đó; các lần chạy sau sẽ ghi chúng để hỗ trợ tái lập.

### Phân tích riêng hai bên

Trên cùng `PM_022` camera 18, pose cache có SHA-256 của video và model. Phân tích lại cùng tín hiệu theo từng bên: bên trái khớp 12/22 khoảng, bên phải khớp 22/22 khoảng. Kết quả bên phải có 21/22 rep bị gắn `needs_review` do visibility thấp trong vùng ảnh hưởng của bộ lọc; bên trái có 1/12 rep bị gắn cờ này. Do đó, đây là dấu hiệu cho thấy lựa chọn bên xuyên suốt cả video cần nghiên cứu thêm, không phải bằng chứng để tự động chọn bên phải hay khẳng định dự đoán bên phải đủ tin cậy. Camera/hướng thay đổi, video thiếu kiểm định độc lập và chỉ có một người: chưa thay đổi thuật toán chính thức.

Người thứ hai `PM_029` camera 18: mỗi bên khớp 20/20 khoảng; bên trái có 1/20 rep `needs_review`, bên phải 20/20 rep `needs_review`. Mỗi video tương ứng một người: vẫn quá ít để đánh giá tổng quát. Hai lượt so khớp dựa trên quy ước chỉ số tạm thời; không dùng test để chọn bên hay ngưỡng.

Người thứ ba `PM_038` camera 18: bên trái khớp 19/20 khoảng và bên phải 18/20. So sánh vẫn mang tính thăm dò và không cho thấy một bên luôn tốt hơn.

`explore_rehab24_dual_side.py` nhóm các ứng viên hai bên trùng thời gian, không dùng nhãn khi chọn ứng viên và giữ cờ cần rà khi visibility thấp hoặc chồng lấn mơ hồ. Thử trên `PM_022`, `PM_029`, `PM_038`: lần lượt chọn 12/22, 19/20, 15/20 khoảng; số nhóm cần rà lần lượt 21, 20, 9. Nếu chỉ giữ nhóm hoàn toàn không có cờ, chỉ còn lần lượt 1/22, 0/20, 8/20 khoảng. Các cờ trong thí nghiệm này rất thận trọng, không phải số lỗi đã được con người xác nhận. Không tích hợp vào pipeline sản phẩm hoặc xem là cải thiện; cần thiết kế và đánh giá độc lập thêm.

### Khảo sát lệch frame

`audit_rehab24_sync_offsets.py` đối chiếu 6 cặp khớp hông/gối/cổ chân gần tương ứng của MediaPipe và mocap 2D trên cùng tập điểm nhìn thấy, với offset từ −3 đến +3 frame. Trên ba cache train `PM_022`, `PM_029`, `PM_038` camera 18, offset 0 đều có sai số trung vị nhỏ nhất trong dải thử. Đây chưa phải xác nhận ground truth hay quy ước ranh giới: định nghĩa khớp không đồng nhất, hệ thống camera, latency và sai số pose có thể làm sai lệch phép đo. Không tự dịch frame hoặc mở cờ đồng bộ.

Đánh giá toàn bộ 14 camera-video train có thể mất lâu trên CPU. Script sau xử lý tuần tự, lưu từng video và kiểm tra provenance trước khi tiếp tục. Nó không chạy trên validation/test hay train model. Dừng bằng Ctrl+C và chạy lại để tiếp tục; nếu một tệp lưu dở gây lỗi, giữ lại tệp đó và kiểm tra trước khi chạy tiếp.

```bash
./.venv/Scripts/python.exe -u ai/data/run_rehab24_train_cohort.py
```

```bash
./.venv/Scripts/python.exe -u ai/data/extract_rehab24_pose.py --video-id PM_022 --camera 18 --output data/outputs/rehab24_pose/PM_022_c18_new.json
./.venv/Scripts/python.exe ai/data/diagnose_rehab24_rep_gaps.py data/outputs/rehab24_pose/PM_022_c18_new.json --output data/outputs/rehab24_benchmark/PM_022_c18_new_diagnostics.json
```

Lệnh chỉ chấp nhận video train, tạo tệp mới và không cập nhật cấu hình thuật toán. Không chẩn đoán nguyên nhân chỉ dựa trên ngưỡng visibility hay giá trị góc.

## Đối chiếu cấu trúc khớp

REHAB sử dụng 26 vị trí khớp từ skeleton mocap; MediaPipe cung cấp 33 landmark. Các cặp dự kiến chỉ để nghiên cứu, cần xác minh định nghĩa vị trí, bên trái/phải và hệ tọa độ trước khi tính sai số:

| Tên REHAB | Chỉ số REHAB | Landmark MediaPipe dự kiến | Chỉ số MediaPipe |
|---|---:|---|---:|
| LeftUpLeg / RightUpLeg | 16 / 21 | left / right hip | 23 / 24 |
| LeftLeg / RightLeg | 17 / 22 | left / right knee | 25 / 26 |
| LeftFoot / RightFoot | 18 / 23 | left / right ankle | 27 / 28 |
| LeftToeBase / RightToeBase | 19 / 24 | left / right foot index | 31 / 32 |

Tên tương tự không đảm bảo cùng mốc giải phẫu; `Hips` là khớp trung tâm, không nên gán cho một hông riêng lẻ. Các kênh 3D có hệ tọa độ, đơn vị và ý nghĩa kênh thứ tư chưa xác minh. Không tính sai số định lượng hoặc train model pose từ bảng này cho đến khi có phép biến đổi và kiểm định độc lập.
