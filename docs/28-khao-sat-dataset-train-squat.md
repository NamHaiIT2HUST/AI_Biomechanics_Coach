# Khảo sát dataset cho đếm rep và đánh giá squat

Cập nhật 27/11/2026. Khảo sát nguồn công khai; chưa tải thêm hoặc kiểm tra nội dung từng file. Số lượng tính toàn bộ dataset nếu không ghi riêng squat. Nhãn trong dataset là quy ước của tác giả, không tự chứng minh tính an toàn hay kỹ thuật đúng cho mọi người.

## 1. REHAB24-6 — ưu tiên khảo sát tiếp

- [Nguồn gốc và thông tin của tác giả](https://zenodo.org/records/13305826): 65 recordings, 10 người, 6 bài có Ex6 squat; 1.072 rep được đánh dấu start/end và đúng/sai trên toàn bộ 6 bài. Có hai camera RGB, marker và joint 2D/3D. Tập squat riêng cần đếm từ `Segmentation.csv`, không gọi 1.072 là số rep squat.
- Mục đích: nghiên cứu nhãn theo rep và mốc bắt đầu/kết thúc; có thể khảo sát đối chiếu pose với motion capture sau khi xem quy ước khớp, đồng bộ, camera và cách đo. Nhãn đúng/sai không tự cho biết loại lỗi riêng theo rep nếu chưa xác minh schema.
- Dung lượng theo trang nguồn: `Segmentation.csv` 53,3 kB, mô tả nhãn 1,7 kB; `videos.zip` khoảng 2,7 GB, `3d_joints.zip` khoảng 551,3 MB; toàn bộ khoảng 5,7 GB. Có checksum MD5 do nguồn công bố.
- Điều kiện trang tác giả: nghiên cứu học thuật/phi thương mại và trích dẫn theo yêu cầu; đọc kỹ điều khoản gốc trước khi dùng, không dựa vào nhãn giấy phép của bản sao bên thứ ba. Khả năng chuyển từ bài phục hồi chức năng trong phòng lab sang video gym cần kiểm chứng.
- Đề xuất: xem schema và nhãn Ex6 trước, rồi mới quyết định tải video/pose. Không dùng nhãn start/end như ground truth frame đáy nếu chưa có mốc đáy riêng.

## 2. Fitness-AQA — đánh giá lỗi squat trong môi trường thực

- [Repository chính thức](https://github.com/ParitoshParmar/Fitness-AQA) và [bài ECCV 2022](https://www.ecva.net/papers/eccv_2022/papers_ECCV/html/5907_ECCV_2022_paper.php): gồm BackSquat, BarbellRow, OverheadPress, tập trung đánh giá chất lượng và lỗi động tác; video thu thập từ nguồn chia sẻ công khai. Bài báo mô tả clip được xử lý để chứa một rep; không giả định tất cả clip còn sẵn hoặc nhãn tương ứng trực tiếp với rule hiện tại.
- Mục đích: khảo sát phân loại lỗi squat theo nhãn do dataset cung cấp, phù hợp hơn dữ liệu tốt/xấu cấp video để nghiên cứu feedback. Cần đọc tài liệu nhãn và đối chiếu từng loại lỗi, mặt phẳng camera, cách định nghĩa và nhóm người trước khi dùng.
- Quyền truy cập: repository yêu cầu gửi form; theo trang chính thức, chỉ dùng phi thương mại và phải tuân thủ điều khoản riêng. Không tự điền form, đăng ký hoặc chấp thuận điều khoản thay người dùng. Dung lượng và thành phần được cấp chưa xác minh.

## 3. RepCount — đếm chu kỳ

- [Trang dataset của nhóm tác giả](https://svip-lab.github.io/dataset/RepCount_dataset): 1.451 video và 19.280 annotation trên nhiều loại hành động, không phải tất cả squat. Part A gồm video YouTube, có squat và các bài khác; nhãn count và khoảng chu kỳ. Part B là tập test, không dùng để train/chọn ngưỡng.
- Mục đích: tìm subset squat có nhãn ranh giới rep để khảo sát segmentation. Cần kiểm tra nội dung, tính sẵn có của video nguồn, điều khoản của dataset và video gốc; trang tóm tắt chưa đủ để kết luận quyền train/phân phối cho tất cả video. Nhãn start/end không tự tương đương nhãn bottom.
- Dùng làm nguồn bổ sung nếu điều kiện quyền cho phép; không trộn test chính thức vào train và tránh coi nhiều clip cùng người là độc lập.

## 4. Qualcomm Exercise Video Dataset (QEVD)

- [Trang chính thức](https://www.qualcomm.com/developer/software/qevd-dataset): tổng hơn 474 giờ, các tập clip ngắn và video bài tập với nhãn hoạt động/thuộc tính hoặc feedback. Phạm vi squat và định nghĩa nhãn phù hợp với project cần đối chiếu danh sách lớp trước.
- Mục đích: nghiên cứu mở rộng cho nhận diện bài và feedback; quy mô lớn, có thể tốn đáng kể lưu trữ và tài nguyên, chưa ưu tiên tải toàn bộ.
- Trang có [thỏa thuận dữ liệu cho nghiên cứu](https://www.qualcomm.com/content/dam/qcomm-martech/dm-assets/documents/Dataset-Research-License-Feb-25-2025.pdf); cần đọc điều khoản, kiểm tra cách truy cập, dung lượng từng phần và phạm vi dùng. Chưa xác minh rằng có thể tải riêng squat hay có mốc rep.

## 5. Dataset đã có trong workspace

- **Multi-View Fitness v3:** [nguồn Mendeley](https://data.mendeley.com/datasets/kgbb3yn47p/3), CC BY 4.0; dự án đã chuẩn bị 150 video squat/25 mã người. Nhãn good/bad cấp video, không phải nhãn lỗi theo rep. Đã kiểm tra split theo người trong manifest. [Báo cáo nội bộ](26-moc-1-kiem-ke-baseline.md).
- **UI-PRMD:** đã có dữ liệu góc/vị trí phục hồi chức năng, không phải video gym MediaPipe; nhiều file là các biểu diễn khác nhau của cùng lần thực hiện. Xem [chi tiết nội bộ](09-chuan-bi-dataset-squat.md) và điều khoản nguồn.
- **CFRep:** đã có 22 video squat và annotation trong workspace; giấy phép và một số mã người chưa rõ, cần xác minh trước train hoặc phân phối. Không nhập tự động vào test/train.

## 6. Đề xuất sử dụng

1. Bắt đầu baseline ML video với Multi-View có sẵn; bổ sung pose cache có provenance và đánh giá theo người.
2. Ưu tiên REHAB24-6 cho nhãn rep: kiểm schema, giấy phép, số lượng squat và góc quay, sau đó mới tải phần cần thiết. Dữ liệu mocap và MediaPipe 2D khác miền, không ghép trực tiếp như cùng một feature space.
3. Xin quyền Fitness-AQA nếu rubric cần phân loại lỗi squat; sau khi được cấp mới kiểm tra nhãn và xây pipeline. RepCount có thể bổ sung bài toán đếm khi quyền dùng nguồn đã rõ.
4. Đóng băng test theo subject; giữ nhãn theo đúng cấp video hoặc rep, báo coverage. Không dùng điểm số từ nhãn AI nháp làm accuracy độc lập. Trước lượt trích pose/train dài, benchmark rồi báo người dùng lệnh và thời gian dự kiến.
