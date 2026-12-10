import { test, expect, Page } from "@playwright/test";

/**
 * Tạo tài khoản nhân sự theo phân quyền:
 * - ADMIN tạo quản lý / nhân viên cho mọi chi nhánh.
 * - Quản lý chi nhánh chỉ tạo nhân viên cho chi nhánh của mình.
 * - Nhân viên không có quyền tạo tài khoản.
 */
const API_URL = process.env.E2E_API_URL || "http://localhost:8000/api/v1";
const FALLBACK_PASSWORD = process.env.E2E_PASSWORD || process.env.SEED_PASSWORD;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD || FALLBACK_PASSWORD;
const MANAGER_PASSWORD =
  process.env.E2E_MANAGER_PASSWORD || process.env.SEED_MANAGER_PASSWORD || FALLBACK_PASSWORD;
const STAFF_PASSWORD = process.env.E2E_STAFF_PASSWORD || process.env.SEED_STAFF_PASSWORD || FALLBACK_PASSWORD;
if (!ADMIN_PASSWORD || !MANAGER_PASSWORD || !STAFF_PASSWORD) {
  throw new Error("Thiếu biến môi trường bắt buộc: SEED_PASSWORD (hoặc SEED_*_PASSWORD / E2E_*_PASSWORD)");
}

async function loginUi(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("#login-email", email);
  await page.fill("#login-password", password);
  await page.click("form button:has-text('Đăng nhập')");
  await page.waitForURL(/\/admin/, { timeout: 10000 });
}

async function openUsersPage(page: Page) {
  await page.goto("/admin/customers");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
}

test.describe("Tạo tài khoản nhân sự theo chi nhánh", () => {
  const stamp = Date.now().toString().slice(-7);

  test("1. ADMIN tạo quản lý chi nhánh br-02 -> đăng nhập được với đúng chi nhánh", async ({ page, request }) => {
    const email = `ql_e2e_${stamp}@csm.vn`;
    await loginUi(page, "admin@csm.vn", ADMIN_PASSWORD!);
    await openUsersPage(page);

    await page.getByRole("button", { name: "Thêm nhân sự" }).click();
    const dialog = page.getByRole("dialog", { name: "Thêm tài khoản nhân sự" });
    await expect(dialog).toBeVisible();

    // Bỏ trống -> báo lỗi ngay dưới ô
    await dialog.getByRole("button", { name: "Tạo tài khoản" }).click();
    await expect(dialog.getByText("Vui lòng nhập email")).toBeVisible();
    await expect(dialog.getByText("Vui lòng chọn chi nhánh")).toBeVisible();

    await dialog.locator("#staff-email").fill(email);
    await dialog.locator("#staff-name").fill("Quản lý E2E");
    await dialog.locator("#staff-password").fill("Manager@E2E1");
    await dialog.locator("#staff-role").selectOption("BRANCH_MANAGER");
    await dialog.locator("#staff-branch").selectOption("br-02");
    await dialog.getByRole("button", { name: "Tạo tài khoản" }).click();

    await expect(dialog).toBeHidden({ timeout: 10000 });
    await page.fill("input[aria-label='Tìm người dùng']", email);
    const row = page.locator("table tbody tr", { hasText: email });
    await expect(row).toContainText("Quản lý chi nhánh");

    // Tài khoản mới đăng nhập được và mang đúng vai trò / chi nhánh
    const login = await request.post(`${API_URL}/auth/login`, { data: { email, password: "Manager@E2E1" } });
    expect(login.ok()).toBeTruthy();
    const body = await login.json();
    expect(body.user).toMatchObject({ role: "BRANCH_MANAGER", branch_id: "br-02" });
  });

  test("2. Quản lý br-01 chỉ thấy nhân sự chi nhánh mình và tạo được nhân viên br-01", async ({ page, request }) => {
    const email = `nv_e2e_${stamp}@csm.vn`;
    await loginUi(page, "manager.q1@csm.vn", MANAGER_PASSWORD!);
    await openUsersPage(page);

    await expect(page.getByRole("heading", { name: "Nhân viên chi nhánh" })).toBeVisible();
    // Không có khách hàng hay nhân sự chi nhánh khác trong danh sách
    const tableText = await page.locator("table").first().innerText();
    expect(tableText).not.toContain("customer@csm.vn");
    expect(tableText).not.toContain("staff.q2@csm.vn");

    await page.getByRole("button", { name: "Thêm nhân viên" }).click();
    const dialog = page.getByRole("dialog", { name: "Thêm tài khoản nhân sự" });
    // Vai trò chỉ có Nhân viên, chi nhánh cố định
    await expect(dialog.locator("#staff-role")).toBeDisabled();
    await expect(dialog.locator("#staff-branch")).toBeDisabled();

    await dialog.locator("#staff-email").fill(email);
    await dialog.locator("#staff-password").fill("Staff@E2E1");
    await dialog.getByRole("button", { name: "Tạo tài khoản" }).click();
    await expect(dialog).toBeHidden({ timeout: 10000 });
    await expect(page.locator("table tbody tr", { hasText: email })).toContainText("Nhân viên");

    const login = await request.post(`${API_URL}/auth/login`, { data: { email, password: "Staff@E2E1" } });
    expect((await login.json()).user).toMatchObject({ role: "STAFF", branch_id: "br-01" });

    // Gọi thẳng API để tạo quản lý / nhân viên chi nhánh khác -> 403
    const mgrLogin = await request.post(`${API_URL}/auth/login`, {
      data: { email: "manager.q1@csm.vn", password: MANAGER_PASSWORD },
    });
    const headers = { Authorization: `Bearer ${(await mgrLogin.json()).accessToken}` };
    const asManager = await request.post(`${API_URL}/auth/users`, {
      headers,
      data: { email: `x_${stamp}@csm.vn`, password: "Test@1234", role: "BRANCH_MANAGER" },
    });
    expect(asManager.status()).toBe(403);
    const otherBranch = await request.post(`${API_URL}/auth/users`, {
      headers,
      data: { email: `y_${stamp}@csm.vn`, password: "Test@1234", role: "STAFF", branch_id: "br-02" },
    });
    expect(otherBranch.status()).toBe(403);
  });

  test("3. Nhân viên không vào được trang người dùng và không tạo được tài khoản", async ({ page, request }) => {
    await loginUi(page, "staff.q1@csm.vn", STAFF_PASSWORD!);
    await page.goto("/admin/customers");
    await expect(page).toHaveURL(/\/unauthorized/, { timeout: 10000 });

    const staffLogin = await request.post(`${API_URL}/auth/login`, {
      data: { email: "staff.q1@csm.vn", password: STAFF_PASSWORD },
    });
    const res = await request.post(`${API_URL}/auth/users`, {
      headers: { Authorization: `Bearer ${(await staffLogin.json()).accessToken}` },
      data: { email: `z_${stamp}@csm.vn`, password: "Test@1234", role: "STAFF" },
    });
    expect(res.status()).toBe(403);
  });
});
