# Chuẩn bị đặc trưng video cho baseline ML

Cập nhật 27/11/2026. Đây là bước chuẩn bị dữ liệu, **chưa train model, chưa đánh giá độ chính xác**.

## Phạm vi và quy tắc

[extract_video_features.py](../ai/data/extract_video_features.py) đọc manifest Multi-View và pose đã cache, không chạy MediaPipe lại. Đơn vị đầu ra là **một video side**, giữ `label` good/bad ở cấp video đúng như nguồn; không tạo nhãn form cho từng rep. Công cụ chỉ cho phép `train` hoặc `validation`, từ chối `test`, và kiểm tra subject không xuất hiện ở nhiều split dựa trên manifest. Cần kiểm tra thủ công trùng người giữa các nguồn khác nhau vì mã subject có thể không đồng nhất.

Mỗi hàng đủ điều kiện có các đặc trưng trung bình và độ lệch chuẩn của góc gối tối thiểu, độ ngả thân tại đáy, thời gian hạ, đứng lên và tổng thời gian, lấy từ các rep có chất lượng pose đủ theo quality gate hiện tại. Danh tính video/subject, split và nhãn được giữ ngoài object `features`; bước train sau này **chỉ được chọn những cột đặc trưng tường minh**, không dùng ID/nhãn/split làm X.

Policy thận trọng: video partial bị loại khỏi đặc trưng; video không có rep đủ chất lượng hoặc thiếu số đo cũng bị loại, không thay thế bằng 0. Trạng thái và số lượng vẫn được báo để tính coverage. Chỉ dùng các rep còn lại không chứng minh đặc trưng phản ánh đầy đủ toàn video; selection bias và các nhãn nguồn là hạn chế cần báo cáo.

Công cụ đối chiếu FPS, số frame và kích thước giữa pose và manifest; ghi hash manifest, config, code và từng pose cache. Những kiểm tra này không chứng minh cache được tạo từ đúng video/model. Cache cũ đang được đánh dấu `pose_cache_source_verified: false` và chỉ phục vụ thăm dò; cần provenance model/video đáng tin cậy trước khi dùng làm kết quả chính thức.

## Kết quả thử train cache hiện có

Lệnh thử trên cache `baseline_20261121`, chỉ split train:

| Trạng thái | Video |
| --- | ---: |
| Đủ điều kiện trích đặc trưng | 2 |
| Pose cache chưa có | 28 |
| Coverage partial | 4 |
| Tổng train side | 34 |

Chỉ 2 video đủ điều kiện là **quá ít để đưa ra kết luận đáng tin cậy hoặc train model có ý nghĩa**. Các video thiếu cache không phải nhãn âm hay dự đoán sai. Chưa dùng validation/test để điều chỉnh, chưa train, chưa báo accuracy. Output cục bộ nằm ngoài Git tại `data/external/annotation_work/video_features_train_407806bd-03f3-495d-9085-4c94703ef749.json`.

Chạy lại trong Git Bash, đặt tên output mới để không ghi đè:

```bash
cd /d/Project/AI_Biomechanics_Coach
./.venv/Scripts/python.exe ai/data/extract_video_features.py \
  --pose-dir data/external/annotation_work/baseline_20261121 \
  --split train \
  --output data/external/annotation_work/video_features_train_new.json
```

Tool chỉ xử lý cache hiện có; muốn có pose cho 28 video còn lại cần một bước trích pose mới có ghi model/video provenance. Trước khi chạy hàng loạt, benchmark mẫu nhỏ và báo người dùng lệnh, thời gian dự kiến và nơi lưu theo thỏa thuận. Không sửa/ghi đè cache cũ. Chưa khẳng định trích pose mới sẽ làm video partial trở thành complete.

## Kiểm thử và bước tiếp

121 test backend pass, bao gồm kiểm tra loại partial/thiếu số đo, tách metadata khỏi features và từ chối test/subject leakage. Test chứng minh hành vi kỹ thuật, không xác minh chất lượng nhãn/model.

Tiếp theo: xây công cụ tạo pose cache có provenance và không ghi đè; benchmark vài video train trước khi đề xuất chạy lâu. Sau khi có đủ coverage và xác minh dữ liệu, chuẩn bị training pipeline có group split, fit preprocessing trên train và so sánh baseline; không dùng test để chọn cấu hình. Nhãn rep do người rà độc lập vẫn cần cho bài toán đếm rep và đánh giá thực tế.
