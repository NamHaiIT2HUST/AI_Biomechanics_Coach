# REHAB24-6: chuẩn bị metadata squat

Nguồn: [REHAB24-6 trên Zenodo](https://zenodo.org/records/13305826). Bộ dữ liệu giới hạn mục đích nghiên cứu phi thương mại: kiểm tra điều kiện nguồn và trích dẫn tác giả trước khi sử dụng hoặc phân phối. Không đưa video hoặc dữ liệu dẫn xuất vào Git.

## Đã thực hiện

- `Segmentation.csv` đã được kiểm tra MD5 `90b8fbd7445dd050bf27b17126c78fbe` và lọc bài tập 6. Có 195 rep, 9 bản ghi, 9 người; nhãn gốc gồm 134 `1` và 61 `0`.
- Chia theo người với seed 20261120: 7 train, 1 validation, 1 test. Hai camera của một rep luôn ở cùng tập. Đây là chia tách trong REHAB24-6, không chứng minh danh tính độc lập với các bộ khác.
- Manifest có 390 dòng camera-rep, giữ nguyên dữ liệu nguồn; 36 dòng có `extra_person >= 2` cần xem video, 8 dòng camera-rep có lỗi mocap được nguồn đánh dấu (tương ứng 4 rep). Các cờ này không tự xóa dữ liệu hoặc thay đổi nhãn.
- Mốc đầu/cuối giữ nguyên từ nguồn. Quy ước đánh số frame và việc khớp với video thực tế chưa được xác minh; chưa dùng làm nhãn frame cho training. Nguồn không cung cấp nhãn đáy rep.

Chạy lại sau khi đã có metadata (PowerShell hoặc Git Bash):

```bash
./.venv/Scripts/python.exe ai/data/prepare_rehab24_metadata.py
```

Kết quả ở `data/external/prepared_squat/rehab24_6_metadata/`. Chương trình không ghi đè nội dung khác đã tồn tại.

## Tải các archive

Trên Git Bash tại thư mục dự án:

```bash
bash ai/data/download_rehab24.sh
```

Lệnh thử nối tiếp các tệp `.part` nếu máy chủ hỗ trợ HTTP range và kiểm tra MD5 từng archive trước khi đổi tên. Mất mạng có thể chạy lại; nếu máy chủ không hỗ trợ nối tiếp hoặc checksum không khớp, giữ nguyên tệp và kiểm tra nguyên nhân trước khi tải lại. Tổng kích thước gần 4 GB. Script không giải nén hoặc khẳng định video đã kiểm tra.

## Việc còn lại trước training

1. Kiểm tra bố cục archive, giải nén có chọn lọc squat theo đường dẫn an toàn và đối chiếu hai camera với metadata.
2. Kiểm tra khả năng đọc video, số frame, FPS, quy ước frame; rà các cờ người phụ và mocap. Ghi rõ các bản ghi không đủ điều kiện, không tự sửa nhãn.
3. Xác định nhãn phù hợp mục tiêu, tách người trước khi tạo đặc trưng, đánh giá trên tập test chưa dùng để chọn mô hình. Không xem tọa độ mocap là nhãn MediaPipe tương đương.
