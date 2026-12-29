## Tóm tắt thay đổi
- Mô tả ngắn gọn mục tiêu và phạm vi PR này.

## Hạng mục kiểm tra trước khi merge
- [ ] Backend `ruff check backend/app` không có cảnh báo/lỗi.
- [ ] Backend `pytest backend/tests/` pass 100%.
- [ ] Frontend `npm run typecheck && npm run build` pass 100%.
- [ ] Không commit `.env`, API key, video `.mp4/.mov` hay file SQLite `.sqlite3`.
- [ ] Giữ nguyên giới hạn kỹ thuật minh bạch và bảo vệ Zero-PII trên trang Admin.
