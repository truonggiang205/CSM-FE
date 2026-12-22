# Test giao diện bằng Selenium

28 bộ test đọc dữ liệu từ file Excel đặt cạnh file test (`tests-selenium/test-case/<bộ>/`). Mỗi dòng Excel là một ca test.

## Chuẩn bị

1. Chạy BE đủ các service và nạp dữ liệu demo (`npm run seed` ở CSM-BE). Để trống `SMTP_HOST` để nhận mã OTP demo.
2. Chạy FE ở `http://localhost:3000`.
3. Cài Google Chrome.
4. Đặt mật khẩu tài khoản demo qua biến môi trường, giống `.env` của CSM-BE: `SEED_PASSWORD`, hoặc riêng từng vai trò `SEED_ADMIN_PASSWORD`, `SEED_MANAGER_PASSWORD`, `SEED_STAFF_PASSWORD`, `SEED_CUSTOMER_PASSWORD`.

**Chỉ chạy trên database thử.** Bộ test tạo thật đơn hàng, sản phẩm, tài khoản, banner, và không dọn hết sau khi chạy. Không trỏ vào máy chủ đang dùng.

## Chạy

```bash
npm run test:selenium                          # tất cả, có mở cửa sổ Chrome
npm run test:selenium:headless                 # tất cả, chạy ngầm
npm run test:selenium:headless -- login        # một hoặc nhiều bộ theo tên thư mục
npm run test:selenium:report                   # chạy và xuất báo cáo HTML vào logs/selenium-report/
npm run test:selenium:typecheck
```

Ca trượt có ảnh chụp màn hình trong `logs/selenium-screenshots/`.

| Biến môi trường | Mặc định |
| --- | --- |
| `SELENIUM_BASE_URL` | `http://localhost:3000` |
| `SELENIUM_API_URL` | `http://localhost:8000/api/v1` |
| `SELENIUM_HEADLESS` | `false` |
| `SELENIUM_TIMEOUT_MS` | `15000` |

## Thêm ca test

- Không ghi mật khẩu demo vào Excel hay code. Trong Excel dùng `{{MAT_KHAU_DEMO}}`, lúc chạy sẽ thay bằng mật khẩu trong biến môi trường theo email của dòng đó.
- Sửa quy tắc trên giao diện thì sửa luôn cột "Kết quả mong đợi" của ca liên quan.
