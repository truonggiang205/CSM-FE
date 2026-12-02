import { APIRequestContext, Page, expect } from "@playwright/test";

/**
 * Đăng ký qua API, tự xử lý bước OTP xác thực email.
 * Server chạy chế độ demo (chưa cấu hình SMTP) trả devCode; nếu đã cấu hình SMTP thật thì
 * hãy chạy auth-service với REGISTER_REQUIRE_EMAIL_OTP=false khi chạy test.
 */
export async function registerViaApi(
  request: APIRequestContext,
  apiUrl: string,
  data: { email: string; password: string; fullName?: string }
) {
  const sent = await request.post(`${apiUrl}/auth/register/send-otp`, { data: { email: data.email } });
  expect(sent.ok(), `Gửi OTP cho ${data.email} thất bại: ${sent.status()}`).toBeTruthy();
  const otpRes = await sent.json();
  const body: Record<string, unknown> = { ...data };
  if (otpRes.required) {
    expect(otpRes.devCode, "Server bật OTP nhưng không trả devCode (đã cấu hình SMTP?)").toBeTruthy();
    body.otp = otpRes.devCode;
  }
  return request.post(`${apiUrl}/auth/register`, { data: body });
}

/** Ở trang /register sau khi bấm "Đăng ký tài khoản": nhập mã OTP demo hiện trên trang để hoàn tất */
export async function completeRegisterOtp(page: Page) {
  const devBox = page.getByTestId("dev-register-code");
  await expect(devBox).toBeVisible();
  const code = (await devBox.locator("b").innerText()).trim();
  await page.fill("#register-otp", code);
  await page.getByRole("button", { name: "Xác nhận và tạo tài khoản" }).click();
}
