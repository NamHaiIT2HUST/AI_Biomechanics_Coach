# So sánh đếm rep REHAB24-6

## Thiết kế và giới hạn

Tổng hợp lại từ pose cache có xác minh SHA-256 của video và model, cùng cấu hình hiện hành. Mỗi người được tách theo split; test chưa được mở để phát triển thuật toán. Khoảng rep nguồn được dùng như khoảng chứa đáy dự đoán, với hai đầu khoảng được giả định bao gồm; đồng bộ và quy ước frame chưa được xác minh. Không có nhãn vị trí đáy gốc. Đếm rep-camera không phải số rep độc lập và kết quả không phải đánh giá kỹ thuật luyện tập.

Thí nghiệm bổ sung thận trọng: giữ toàn bộ rep từ bên được pipeline tự chọn. Phân tích bên còn lại; nếu hai bên đều có coverage đầy đủ, chỉ thêm các ứng viên không có cờ visibility thấp và không chồng lấn thời gian với rep đã giữ hoặc đã thêm. Không sử dụng nhãn nguồn để chọn ứng viên. Đây là thử nghiệm ngoại tuyến, chưa tích hợp backend; hai candidate không chồng lấn vẫn có thể là cùng một chuyển động, nên cần đánh giá độc lập.

Trước khi đọc kết quả validation, thuật toán thử nghiệm được cố định tại commit `369ffa2`.

## Kết quả tập train

14 video-camera từ 7 người, tương ứng 290 khoảng rep-camera (145 rep với hai camera):

| Phương án | Khớp khoảng | Bỏ sót khoảng | Dự đoán không khớp |
|---|---:|---:|---:|
| Pipeline hiện tại | 239 | 51 | 0 |
| Ghép ứng viên hai bên, thử nghiệm trước | 249 | 41 | 0 |
| Bổ sung thận trọng | 257 | 33 | 0 |

Ở camera 17, bổ sung thận trọng khớp 132 so với 117 của baseline; camera 18 là 125 so với 122. Tổng 18 ứng viên được bổ sung trong train. Kết quả là so khớp trên tập phát triển, không chứng minh tính tổng quát, không bao gồm video ngoài bộ dữ liệu và không đồng nghĩa mọi kết quả có độ tin cậy cao.

Để tái lập báo cáo trên cache train đã có:

```bash
./.venv/Scripts/python.exe -u ai/data/summarize_rehab24_train.py --output data/outputs/rehab24_benchmark/train_cohort_new.json
```

## Validation và quyết định tích hợp

Validation gồm một người, hai camera. Pose extraction chỉ được chọn qua `--split validation`; test không được hỗ trợ bởi công cụ này. Cần báo cáo riêng khả năng khớp, bỏ sót, phát hiện thừa, cờ chất lượng và thời gian xử lý; một người không đủ kết luận độ tin cậy chung. Nếu validation không ủng hộ, giữ baseline trong sản phẩm và nghiên cứu tiếp trên tập train, không tối ưu theo validation.

```bash
./.venv/Scripts/python.exe -u ai/data/extract_rehab24_pose.py --split validation --video-id PM_008 --camera 17 --output data/outputs/rehab24_pose/PM_008_c17.json
./.venv/Scripts/python.exe -u ai/data/extract_rehab24_pose.py --split validation --video-id PM_008 --camera 18 --output data/outputs/rehab24_pose/PM_008_c18.json
./.venv/Scripts/python.exe -u ai/data/summarize_rehab24_train.py --split validation --output data/outputs/rehab24_benchmark/validation_cohort_summary.json
```

Các lệnh từ chối ghi đè tệp đã tồn tại. Trích xuất pose là suy luận trên model có sẵn, không phải huấn luyện.
