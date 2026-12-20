import { test, expect } from "@playwright/test";

// Mật khẩu: E2E_<ROLE>_PASSWORD > SEED_<ROLE>_PASSWORD > SEED_PASSWORD (giống CSM-BE), không in ra log
const ADMIN_PASSWORD =
  process.env.E2E_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD || process.env.SEED_PASSWORD;
const MANAGER_PASSWORD =
  process.env.E2E_MANAGER_PASSWORD || process.env.SEED_MANAGER_PASSWORD || process.env.SEED_PASSWORD;
if (!ADMIN_PASSWORD || !MANAGER_PASSWORD) {
  throw new Error("Thiếu biến môi trường bắt buộc: SEED_PASSWORD (hoặc SEED_*_PASSWORD / E2E_*_PASSWORD)");
}
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || "admin@csm.vn";
const MANAGER_EMAIL = process.env.E2E_MANAGER_EMAIL || "manager.q1@csm.vn";
const passwordFor = (email: string) => (email === MANAGER_EMAIL ? MANAGER_PASSWORD : ADMIN_PASSWORD);

test.describe("Admin & Manager UX Polish Verification", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  async function login(page: any, email: string) {
    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', passwordFor(email));
    await page.click('button[type="submit"]');
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
  }

  /** Thẻ KPI trên Tổng quan là link; lấy số đang hiển thị theo tên thẻ */
  async function kpiValue(page: any, name: string) {
    const card = page.locator("a", { has: page.locator("p", { hasText: name }) }).first();
    await expect(card).toBeVisible({ timeout: 10000 });
    const value = await card.locator("p.tabular-nums").first().innerText();
    return { card, value: parseInt(value.replace(/\D/g, ""), 10) };
  }

  /** Tổng số dòng theo thanh phân trang "1-10 trong N" */
  async function paginationTotal(page: any) {
    const text = await page.getByText(/^\d+-\d+ trong \d+$/).first().innerText();
    return parseInt(text.split("trong")[1].replace(/\D/g, ""), 10);
  }

  test("1. Dashboard: Số đơn chờ xử lý khớp với số đơn lọc PENDING/CONFIRMED", async ({ page }) => {
    await login(page, ADMIN_EMAIL);
    await page.goto("/admin");
    await page.waitForLoadState("networkidle");

    // Thẻ "Cần xử lý" = đơn chưa thanh toán + COD đã xác nhận chưa thu tiền
    const { card, value } = await kpiValue(page, "Cần xử lý");
    expect(value).toBeGreaterThanOrEqual(0);

    // Bấm thẻ -> sang danh sách đơn đã lọc sẵn tab "Chờ thanh toán"
    await card.click();
    await page.waitForURL(/\/admin\/orders\?status=PENDING/);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("tab", { name: "Chờ thanh toán", exact: true })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    if (value > 0) {
      expect(await paginationTotal(page)).toBe(value);
    } else {
      await expect(page.locator("table tbody tr").first()).toContainText(/Không có|Chưa có|không tìm thấy/i);
    }
  });

  test("2. Manager br-01 bị khóa chi nhánh và không thấy bất kỳ đơn nào của br-02", async ({ page, request }) => {
    const apiUrl = process.env.E2E_API_URL || "http://localhost:8000/api/v1";
    const branches: Array<{ id: string; name: string }> = await (await request.get(`${apiUrl}/branches`)).json();
    const br01 = branches.find((b) => b.id === "br-01")!;
    const others = branches.filter((b) => b.id !== "br-01").map((b) => b.name);

    await login(page, MANAGER_EMAIL);
    await page.goto("/admin");
    await page.waitForLoadState("networkidle");

    // Tổng quan ghi rõ chi nhánh phụ trách (tên chi nhánh br-01)
    await expect(page.getByText(`Quản lý tổng quan ${br01.name}`)).toBeVisible({ timeout: 10000 });

    // Thử cưỡng bức URL sang branchId=br-02
    await page.goto("/admin/orders?branchId=br-02");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);

    // Trang vẫn khoá theo chi nhánh của quản lý, không có bộ lọc chi nhánh
    await expect(page.getByText(`Theo dõi và xử lý đơn hàng tại ${br01.name}`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Tất cả chi nhánh" })).toHaveCount(0);

    // Bảng đơn hàng tuyệt đối không có tên chi nhánh khác
    const tableText = await page.locator("table").first().innerText();
    for (const name of others) {
      expect(tableText).not.toContain(name);
    }
  });

  test("3. Khối cảnh báo tồn kho hiển thị sản phẩm tồn thấp (<= 5) và có nút nhập kho", async ({ page }) => {
    await login(page, ADMIN_EMAIL);
    await page.goto("/admin");
    await page.waitForLoadState("networkidle");

    // Khối "Sắp hết hàng" trên Tổng quan, mỗi dòng có nút "Nhập"
    await expect(page.getByText("Sắp hết hàng", { exact: true }).first()).toBeVisible({ timeout: 10000 });
    const { value: lowCount } = await kpiValue(page, "Sắp hết / hết hàng");
    if (lowCount > 0) {
      await expect(page.getByRole("button", { name: "Nhập", exact: true }).first()).toBeVisible();
    }

    // Vào trang /admin/inventory, bấm chip lọc 'Sắp hết'
    await page.goto("/admin/inventory");
    await page.waitForLoadState("networkidle");
    const lowStockFilterChip = page.getByRole("button", { name: "Sắp hết", exact: true }).first();
    await expect(lowStockFilterChip).toBeVisible();
    await lowStockFilterChip.click();
    await expect(page).toHaveURL(/status=LOW_STOCK/);

    // Mọi dòng còn lại đều là "Sắp hết" (khả dụng 1..5)
    const rows = page.locator("table tbody tr");
    const n = await rows.count();
    for (let i = 0; i < n; i++) {
      const text = await rows.nth(i).innerText();
      if (/Không có|Chưa có/i.test(text)) continue;
      expect(text).toContain("Sắp hết");
    }
  });

  test("4. Chuyển đơn PENDING -> CONFIRMED qua thao tác nhanh và xác nhận hậu quả", async ({ page }) => {
    await login(page, ADMIN_EMAIL);
    // Lọc danh sách đơn PENDING có sẵn trong kho demo
    await page.goto("/admin/orders?status=PENDING");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);

    const confirmBtn = page.locator("table tbody button:has-text('Duyệt')").first();
    if (await confirmBtn.isVisible()) {
      await confirmBtn.click();

      // Kiểm tra hộp thoại xác nhận hậu quả
      const confirmDialog = page.locator("div.fixed.inset-0:has-text('Duyệt đơn')");
      await expect(confirmDialog).toBeVisible({ timeout: 5000 });
      expect(await confirmDialog.innerText()).toContain("trừ tồn kho thực tế");

      // Bấm nút duyệt
      const submitBtn = confirmDialog.locator("button:has-text('Xác nhận thực hiện')");
      await submitBtn.click();

      // Kiểm tra phản hồi toast thành công
      await page.waitForTimeout(1500);
      const toast = page.locator("div[role='status']");
      if (await toast.isVisible()) {
        const toastText = await toast.innerText();
        expect(toastText).toMatch(/(thành công|CONFIRMED|duyệt)/i);
      }
    } else {
      // Nếu các đơn PENDING đã được duyệt trước đó, kiểm tra xem danh sách CONFIRMED có đơn hợp lệ không
      await page.goto("/admin/orders?status=CONFIRMED");
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1000);
      const row = page.locator("table tbody tr").first();
      await expect(row).toBeVisible();
      expect(await row.innerText()).toMatch(/(Đã xác nhận|Đã duyệt|CONFIRMED)/i);
    }
  });

  test("5. Kiểm soát phân quyền: Manager không thể vào /admin/products và menu được ẩn", async ({ page }) => {
    await login(page, MANAGER_EMAIL);

    // 5.1 Menu Quản lý sản phẩm không hiện trên Sidebar của Manager
    await page.goto("/admin");
    await page.waitForLoadState("networkidle");
    const sidebar = page.locator("aside[aria-label='Thanh điều hướng quản trị']");
    await expect(sidebar.locator("a:has-text('Sản phẩm')")).not.toBeVisible();

    // 5.2 Truy cập trực tiếp /admin/products bị chặn (redirect sang /unauthorized hoặc báo giới hạn)
    await page.goto("/admin/products");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);

    const isUnauthorized =
      page.url().includes("/unauthorized") || (await page.locator("text=Truy cập bị giới hạn").isVisible());
    expect(isUnauthorized).toBeTruthy();
  });
});
