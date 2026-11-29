# REHAB24-6: chuẩn bị metadata squat

Nguồn: [REHAB24-6 trên Zenodo](https://zenodo.org/records/13305826). Bộ dữ liệu giới hạn mục đích nghiên cứu phi thương mại: kiểm tra điều kiện nguồn và trích dẫn tác giả trước khi sử dụng hoặc phân phối. Không đưa video hoặc dữ liệu dẫn xuất vào Git.

## Đã thực hiện

- `Segmentation.csv` đã được kiểm tra MD5 `90b8fbd7445dd050bf27b17126c78fbe` và lọc bài tập 6. Có 195 rep, 9 bản ghi, 9 người; nhãn gốc gồm 134 `1` và 61 `0`.
- Chia theo người với seed 20261120: 7 train, 1 validation, 1 test. Hai camera của một rep luôn ở cùng tập. Đây là chia tách trong REHAB24-6, không chứng minh danh tính độc lập với các bộ khác.
- Manifest có 390 dòng camera-rep, giữ nguyên dữ liệu nguồn; 36 dòng có `extra_person >= 2` cần xem video, 8 dòng camera-rep có lỗi mocap được nguồn đánh dấu (tương ứng 4 rep). Các cờ này không tự xóa dữ liệu hoặc thay đổi nhãn.
- Mốc đầu/cuối giữ nguyên từ nguồn. Quy ước đánh số frame và việc khớp với video thực tế chưa được xác minh; chưa dùng làm nhãn frame cho training. Nguồn không cung cấp nhãn đáy rep.
- Sau khi archive video đã khớp MD5, đã trích xuất 18 video squat (hai camera cho mỗi bản ghi). Kiểm tra frame đầu, FPS và số frame: 18/18 đọc được; các mốc cuối đều nhỏ hơn số frame nếu giả định chỉ số từ 0. Kiểm tra này chưa chứng minh quy ước chỉ số hay khả năng giải mã toàn bộ video. Chạy lại bằng `./.venv/Scripts/python.exe ai/data/prepare_rehab24_videos.py`.
- Hai archive tọa độ đã khớp MD5, trích xuất 54 tệp squat: 36 tệp 2D (hai camera, hai tần số) và 18 tệp 3D (hai tần số). Các mảng có 26 khớp, không có NaN/vô cực; 2D có 2 kênh và 3D có 4 kênh, ý nghĩa kênh thứ tư chưa được xác minh. Dữ liệu 30 FPS khớp các mẫu mỗi bốn bước của 120 FPS trong mọi so sánh. Kiểm tra không chứng minh tọa độ chính xác về mặt sinh học.
- Đối chiếu 36 cặp tọa độ/video 30 FPS: 24 cặp có thêm một mẫu tọa độ, 12 cặp có số mẫu bằng số frame. 390 dòng rep-camera đều có mốc cuối nằm trong phạm vi nếu giả định chỉ số từ 0, nhưng chưa xác nhận độ lệch thời gian hay quy ước đầu/cuối. Manifest gắn `frame_alignment_verified=false` và `ready_for_frame_aligned_training=false` cho tất cả dòng.
- Nguồn mô tả annotation dựa trên dữ liệu 30 FPS và khớp 2D là tọa độ 3D được chiếu lên ảnh, không phải nhãn MediaPipe. Không đồng nhất bộ khớp 26 điểm với 33 điểm MediaPipe hoặc coi hai camera là các rep độc lập. [Thông tin bộ dữ liệu](https://zenodo.org/records/13305826).

Chạy lại sau khi đã có metadata (PowerShell hoặc Git Bash):

```bash
./.venv/Scripts/python.exe ai/data/prepare_rehab24_metadata.py
```

Kết quả ở `data/external/prepared_squat/rehab24_6_metadata/`. Chương trình không ghi đè nội dung khác đã tồn tại.

Sau khi tải các archive, chạy tiếp:

```bash
./.venv/Scripts/python.exe ai/data/prepare_rehab24_videos.py
./.venv/Scripts/python.exe ai/data/prepare_rehab24_joints.py
```

Video, mảng gốc và các báo cáo `joints_manifest.jsonl`, `alignment_audit.jsonl`, `paired_reps_manifest.jsonl`, `joints_summary.json` nằm trong `data/external/prepared_squat/rehab24_6/`. Các đường dẫn trong manifest tính từ `data/external/prepared_squat/`. Chạy lại an toàn nếu dữ liệu và báo cáo không thay đổi; nếu khác, chương trình dừng thay vì ghi đè.

## Tải các archive

Trên Git Bash tại thư mục dự án:

```bash
bash ai/data/download_rehab24.sh
```

Lệnh thử nối tiếp các tệp `.part` nếu máy chủ hỗ trợ HTTP range, tự thử lại các lỗi kết nối và kiểm tra MD5 từng archive trước khi đổi tên. Mất mạng có thể chạy lại; nếu máy chủ không hỗ trợ nối tiếp hoặc checksum không khớp, giữ nguyên tệp và kiểm tra nguyên nhân trước khi tải lại. Tổng kích thước gần 4 GB. Script tải không tự giải nén.

## Việc còn lại trước training

1. Xác minh trực quan đồng bộ tọa độ/video ở nhiều frame và cả hai camera, quy ước frame và điểm đầu/cuối; tìm nguyên nhân lệch một mẫu trước khi tạo nhãn đồng bộ.
2. Kiểm tra giải mã toàn bộ video; rà các cờ người phụ và mocap. Ghi rõ các bản ghi không đủ điều kiện, không tự sửa nhãn.
3. Xác định nhãn phù hợp mục tiêu, tách người trước khi tạo đặc trưng, đánh giá trên tập test chưa dùng để chọn mô hình. Không xem tọa độ mocap là nhãn MediaPipe tương đương.
