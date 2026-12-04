# Nâng cấp Tính năng Sinh cơ học Chuyên sâu & Giao diện Analysis Studio

Ngày ghi nhận: 2026-12-04. Dựa trên tổng hợp tài liệu sinh cơ học thể thao giai đoạn 2024–2026 (markerless squat kinematics, velocity-based training, trunk-shin alignment và camera-view classification từ MediaPipe 2D/3D landmarks), hệ thống được bổ sung **4 tính năng mới** (module [`backend/app/core/biomechanics_insights.py`](../backend/app/core/biomechanics_insights.py)) tích hợp trực tiếp vào `pipeline.py` và giao diện **Analysis Studio**.

## 1. Ước lượng góc quay Camera tham khảo (Advisory Camera View Estimator)
- **Vấn đề giải quyết:** Các nghiên cứu markerless pose 2024–2026 chỉ rõ sai số lớn nhất khi đo góc chiếu 2D đến từ việc đặt sai mặt phẳng camera (góc chéo hoặc chính diện thay vì bên hông $90^\circ$).
- **Phương pháp:** Kết hợp tỷ lệ bề rộng vai–hông trên chiều cao thân trong không gian 2D (`median_width_ratio`) và tỷ lệ chiều sâu trục Z trên trục X từ `world_landmarks` 3D (`median_depth_ratio`) để ước lượng `side_90deg`, `diagonal_45deg`, `front_0deg`, hoặc `unknown` kèm điểm tin cậy.
- **Kỷ luật khoa học:** Hiển thị dưới dạng **cảnh báo tham khảo (`advisory_only: true`)** khi góc quay ước lượng không khớp góc `side_90deg` người dùng chọn, không tự ý ghi đè lựa chọn của người dùng.

## 2. Chỉ số Song song Thân – Ống chân (Trunk-to-Shin Parallelism)
- **Cơ sở sinh cơ học:** Thay vì chỉ dựa vào một ngưỡng cứng `trunk > 45°`, cơ chế cân bằng lực giữa khớp hông và khớp gối được phản ánh trực tiếp qua độ lệch góc giữa thân trên và ống chân tại điểm đáy:
  $$\Delta_{\text{trunk-shin}} = \theta_{\text{trunk}} - \theta_{\text{shin}}$$
- **Phân loại tham khảo:**
  - $|\Delta| \le 12^\circ$: `balanced` (cân bằng thân–ống chân).
  - $\Delta > +12^\circ$: `trunk_dominant` (xu hướng gập thân kiểu good-morning, tăng tải lưng dưới).
  - $\Delta < -12^\circ$: `shin_dominant` (xu hướng đẩy gối nhiều ra trước, tăng tải cơ tứ đầu/gân bánh chè).

## 3. Vận tốc góc đỉnh & Độ mượt chuyển động (Angular Velocity & Smoothness)
- Tính đạo hàm bậc nhất của chuỗi góc gối đã lọc Savitzky-Golay theo thời gian ($\omega_{\text{knee}} = d\theta/dt$, đơn vị $\text{deg/s}$):
  - `peak_eccentric_vel_deg_s`: vận tốc góc hạ đỉnh (phát hiện dấu hiệu rơi tự do / thiếu kiểm soát pha hạ).
  - `peak_concentric_vel_deg_s`: vận tốc góc đẩy đỉnh khi đứng lên.
  - `smoothness_score` ($0\text{–}100$): chỉ số độ mượt quỹ đạo dựa trên RMS gia tốc góc (phản ánh sự khựng/giật cục ở vùng sticking point).

## 4. Độ ổn định giữa các Rep, Xu hướng Mỏi (Fatigue Drift) & Gợi ý Chỉnh sửa (Coaching Cues)
- **Cấp Set (`session_summary`):** Khi phát hiện $\ge 2$ rep, tự động tính:
  - Hệ số biến thiên (`CV%`) của độ sâu gối (`knee_depth_cv_pct`) và thời gian rep (`tempo_cv_pct`).
  - Mức suy giảm vận tốc đẩy từ rep đầu đến rep cuối (`concentric_vel_drop_pct`) và độ trôi góc ngả thân (`trunk_drift_first_to_last_deg`) để cảnh báo dấu hiệu mỏi cuối set.
- **Gợi ý chỉnh sửa & Bài tập bổ trợ (`coaching_insights`):** Sinh khẩu lệnh thực chiến (*cue*) và bài tập bổ trợ (*drill*, ví dụ: *Tempo Goblet Squat*, *Pause Squat*, *Knee-to-Wall Dorsiflexion*) chỉ khi góc quay `side_90deg` và chất lượng pose sạch (`no_low_visibility_detected`), kèm tuyên bố tham khảo phi y khoa.
