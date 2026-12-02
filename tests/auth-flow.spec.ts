import { test, expect, Page } from "@playwright/test";
import { registerViaApi as registerWithOtp, completeRegisterOtp } from "./helpers/register";

const API = process.env.E2E_API_URL || "http://localhost:8000/api/v1";

async function registerViaApi(page: Page, email: string, password: string, fullName: string) {
  const res = await registerWithOtp(page.request, API, { email, password, fullName });
  expect(res.ok()).toBeTruthy();
}

/** Layout chuyển trang có hiệu ứng (AnimatePresence mode="wait"): chờ trang mới gắn hẳn rồi mới nhập liệu */
async function settle(page: Page) {
  await page.waitForTimeout(600);
}

async function loginViaForm(page: Page, email: string, password: string) {
  await page.fill("#login-email", email);
  await page.fill("#login-password", password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
}

test.describe("Luồng xác thực (auth)", () => {
  test("Quên mật khẩu bằng OTP -> đăng nhập được bằng mật khẩu mới", async ({ page }) => {
    const email = `forgot.${Date.now()}@mail.com`;
    await registerViaApi(page, email, "OldPass@1", "Khách Quên Mật Khẩu");

    await page.goto("/login");
    await page.getByRole("link", { name: "Quên mật khẩu?" }).click();
    await expect(page).toHaveURL(/\/forgot-password/);
    await settle(page);
    await page.fill("#forgot-email", email);
    await page.getByRole("button", { name: "Gửi mã xác nhận" }).click();

    // Server demo chưa cấu hình SMTP nên hiện mã ngay trên trang
    const devBox = page.getByTestId("dev-reset-code");
    await expect(devBox).toBeVisible();
    const code = (await devBox.locator("b").innerText()).trim();
    expect(code).toMatch(/^\d{6}$/);

    // Sai mã -> báo lỗi
    await page.fill("#reset-code", code === "000000" ? "111111" : "000000");
    await page.fill("#reset-password", "NewPass@2");
    await page.fill("#reset-confirm-password", "NewPass@2");
    await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
    await expect(page.getByRole("alert")).toContainText("Mã xác nhận không đúng");

    await page.fill("#reset-code", code);
    await page.getByRole("button", { name: "Đặt lại mật khẩu" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Đặt lại mật khẩu thành công")).toBeVisible();
    await settle(page);

    await loginViaForm(page, email, "OldPass@1");
    await expect(page.getByText("Email hoặc mật khẩu không chính xác")).toBeVisible();
    await loginViaForm(page, email, "NewPass@2");
    await expect(page).toHaveURL(/\/$/);
  });

  test("Mở trang cần đăng nhập -> đăng nhập xong quay lại đúng trang", async ({ page }) => {
    const email = `redirect.${Date.now()}@mail.com`;
    await registerViaApi(page, email, "Pass@1234", "Khách Quay Lại");
    await page.goto("/orders");
    await expect(page).toHaveURL(/\/login/);
    await settle(page);
    await loginViaForm(page, email, "Pass@1234");
    await expect(page).toHaveURL(/\/orders$/);

    // Đã đăng nhập mà vào /login hay /register thì không hiện form nữa
    await page.goto("/login");
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto("/register");
    await expect(page).not.toHaveURL(/\/register/);
  });

  test("Đăng xuất -> đăng nhập tài khoản khác không thấy dữ liệu tài khoản cũ; refresh token cũ bị thu hồi", async ({ page }) => {
    const stamp = Date.now();
    const a = { email: `a.${stamp}@mail.com`, name: "Người Dùng An" };
    const b = { email: `b.${stamp}@mail.com`, name: "Người Dùng Bình" };
    await registerViaApi(page, a.email, "Pass@1234", a.name);
    await registerViaApi(page, b.email, "Pass@1234", b.name);

    await page.goto("/login");
    await loginViaForm(page, a.email, "Pass@1234");
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto("/profile");
    await expect(page.locator("main")).toContainText(a.name);
    const oldRefresh = await page.evaluate(() => localStorage.getItem("csm_refresh_token"));

    // Đăng xuất trong SPA (không tải lại trang) rồi đăng nhập B
    await page.getByRole("button", { name: /Đăng xuất/ }).first().click();
    await expect(page).toHaveURL(/\/login/);
    await settle(page);
    await loginViaForm(page, b.email, "Pass@1234");
    await expect(page).not.toHaveURL(/\/login/);
    // Điều hướng trong SPA (không tải lại trang) để chắc chắn cache React Query cũ đã bị xoá
    await page.evaluate(() => {
      window.history.pushState({}, "", "/profile");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await expect(page.locator("main")).toContainText(b.name);
    await expect(page.locator("main")).not.toContainText(a.name);

    const refreshRes = await page.request.post(`${API}/auth/refresh`, { data: { refreshToken: oldRefresh } });
    expect(refreshRes.status()).toBe(401);
  });

  test("Sai mật khẩu 5 lần -> tài khoản tạm khoá", async ({ page }) => {
    const email = `lock.${Date.now()}@mail.com`;
    await registerViaApi(page, email, "Pass@1234", "Khách Bị Khoá");
    await page.goto("/login");
    for (let i = 0; i < 5; i++) {
      await loginViaForm(page, email, `Wrong@${i}`);
      await page.waitForTimeout(300);
    }
    await expect(page.getByText(/Tài khoản tạm khoá/)).toBeVisible();
    await loginViaForm(page, email, "Pass@1234");
    await expect(page.getByText(/Tài khoản tạm khoá/)).toBeVisible();
  });

  test("Đăng ký có bước xác thực email bằng OTP", async ({ page }) => {
    const email = `otp.${Date.now()}@mail.com`;
    await page.goto("/register");
    await settle(page);
    await page.fill("#register-name", "Khách Xác Thực");
    await page.fill("#register-email", email);
    await page.fill("#register-password", "Pass@1234");
    await page.fill("#register-confirm-password", "Pass@1234");
    await page.getByRole("button", { name: "Đăng ký tài khoản" }).click();

    // Chuyển sang bước 2: nhập OTP; sai mã thì báo lỗi, chưa tạo tài khoản
    await expect(page.locator("#register-otp")).toBeVisible();
    await expect(page.getByRole("button", { name: /Gửi lại mã sau/ })).toBeDisabled();
    const devCode = (await page.getByTestId("dev-register-code").locator("b").innerText()).trim();
    await page.fill("#register-otp", devCode === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Xác nhận và tạo tài khoản" }).click();
    await expect(page.getByRole("alert")).toContainText("Mã xác thực không đúng");

    await page.fill("#register-otp", "");
    await completeRegisterOtp(page);
    // Tạo tài khoản xong thì đăng nhập luôn và về trang chủ
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Khách Xác Thực").first()).toBeVisible();
  });
});
