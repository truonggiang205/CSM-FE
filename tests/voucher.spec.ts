import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import type { Page } from "@playwright/test";
import { completeRegisterOtp } from "./helpers/register";

const ARTIFACTS_DIR = path.resolve("e2e-artifacts");
if (!fs.existsSync(ARTIFACTS_DIR)) {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
}

// Mật khẩu: E2E_<ROLE>_PASSWORD > SEED_<ROLE>_PASSWORD > E2E_PASSWORD > SEED_PASSWORD (giống CSM-BE)
const FALLBACK_PASSWORD = process.env.E2E_PASSWORD || process.env.SEED_PASSWORD;
const ADMIN_PASSWORD =
  process.env.E2E_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD || FALLBACK_PASSWORD;
const MANAGER_PASSWORD =
  process.env.E2E_MANAGER_PASSWORD || process.env.SEED_MANAGER_PASSWORD || FALLBACK_PASSWORD;
if (!ADMIN_PASSWORD || !MANAGER_PASSWORD) {
  throw new Error("Thiếu biến môi trường bắt buộc: SEED_PASSWORD (hoặc SEED_*_PASSWORD / E2E_*_PASSWORD)");
}

test.describe("CSM Voucher E2E Suite - Playwright Real Stack", () => {
  const timestamp = Date.now();
  const voucherCode = `E2EVCH${timestamp.toString().slice(-6)}`;
  const uiVoucherCode = `E2EUI${timestamp.toString().slice(-6)}`;
  const discountAmount = 5000;
  const minOrderValue = 0;

  const apiUrl = process.env.E2E_API_URL || "http://localhost:8000/api/v1";

  /** Chọn ngày `day` của tháng sau, giờ `hour`:00 trong DateTimePicker có id `fieldId` */
  async function pickNextMonth(page: Page, fieldId: string, day: string, hour: string, nextMonth = true) {
    await page.click(`#${fieldId}`);
    if (nextMonth) await page.getByRole("button", { name: "Tháng sau" }).click();
    await page.getByRole("button", { name: day, exact: true }).first().click();
    await page.getByRole("button", { name: hour, exact: true }).first().click();
    await page.getByRole("button", { name: "00", exact: true }).nth(1).click();
    await page.getByRole("button", { name: "Xong" }).click();
  }

  test("1. ADMIN đăng nhập, truy cập /admin/vouchers và tạo voucher mới thành công", async ({ page }) => {
    // 1.1 Đăng nhập ADMIN
    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    await page.fill("#login-email", "admin@csm.vn");
    await page.fill("#login-password", ADMIN_PASSWORD);
    await page.click("form button:has-text('Đăng nhập')");

    await page.waitForURL(/\/admin/, { timeout: 10000 });
    await page.waitForLoadState("networkidle");

    // 1.2 Điều hướng tới /admin/vouchers
    await page.goto("/admin/vouchers");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { name: "Quản lý voucher" })).toBeVisible({ timeout: 10000 });

    // 1.3 Mở trang tạo voucher mới
    await page.getByRole("button", { name: "Tạo voucher" }).click();
    await page.waitForURL(/\/admin\/vouchers\/new/);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("#voucherCode")).toBeEditable();
    await page.waitForTimeout(1500);

    // 1.4 Bước 1: điền thông tin voucher (giảm tiền mặt, áp dụng từ tháng sau)
    // Chọn loại giảm giá trước (mở dropdown làm form vẽ lại), sau đó mới điền các ô chữ
    await page.getByRole("button", { name: "Chọn loại giảm giá" }).click();
    await page.getByRole("option").filter({ hasText: /tiền/ }).first().dispatchEvent("mousedown");
    await expect(page.locator("[data-field=discount_type] button").first()).not.toContainText("Chọn loại");
    await page.fill("#voucherCode", uiVoucherCode);
    await page.fill("#voucherDesc", `Mã test tự động E2E giảm ${discountAmount}đ`);
    await page.fill("#discountValue", String(discountAmount));
    await page.fill("#minOrderValue", String(minOrderValue));
    await page.fill("#usageLimit", "100");
    await page.fill("#maxUsagePerUser", "1");
    await pickNextMonth(page, "startDate", "15", "08");
    await pickNextMonth(page, "endDate", "20", "22", false);
    await page.getByRole("button", { name: "Tiếp tục" }).click();

    // 1.5 Bước 2 -> Xác nhận -> hộp thoại xác nhận tạo voucher
    await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Tạo voucher mới" });
    await expect(dialog).toContainText(uiVoucherCode);
    await dialog.getByRole("button", { name: "Xác nhận", exact: true }).click();

    // 1.6 Quay về danh sách, mã voucher mới hiển thị
    await page.waitForURL(/\/admin\/vouchers$/, { timeout: 10000 });
    await expect(page.getByText(uiVoucherCode).first()).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, "scenario_voucher_1_admin_created.png") });
  });

  test("2. CUSTOMER chọn chi nhánh, thêm giỏ, áp dụng voucher tại checkout và đặt đơn COD", async ({ page, request }) => {
    const custEmail = `cust_vch_${timestamp}@csm.vn`;
    const custName = `Khách Voucher ${timestamp}`;

    // 2.0 Admin tạo sẵn voucher đang hiệu lực ngay (qua API) để khách dùng
    const login = await request.post(`${apiUrl}/auth/login`, {
      data: { email: "admin@csm.vn", password: ADMIN_PASSWORD },
    });
    expect(login.ok()).toBeTruthy();
    const { accessToken } = await login.json();
    const created = await request.post(`${apiUrl}/vouchers`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: {
        code: voucherCode,
        description: `Mã test tự động E2E giảm ${discountAmount}đ`,
        discount_type: "FIXED_AMOUNT",
        discount_value: discountAmount,
        min_order_value: minOrderValue,
        usage_limit: 100,
        max_usage_per_user: 1,
        start_date: new Date(Date.now() + 3_000).toISOString(),
        end_date: new Date(Date.now() + 7 * 24 * 3600_000).toISOString(),
      },
    });
    expect(created.ok(), `Tạo voucher thất bại: ${await created.text()}`).toBeTruthy();

    // 2.1 Đăng ký tài khoản khách hàng mới (có bước OTP email)
    await page.goto("/register");
    await page.waitForLoadState("networkidle");
    await page.fill("#register-name", custName);
    await page.fill("#register-email", custEmail);
    await page.fill("#register-password", "Password@123");
    await page.fill("#register-confirm-password", "Password@123");
    await page.click("form button:has-text('Đăng ký tài khoản')");
    await completeRegisterOtp(page);
    await page.waitForTimeout(1500);

    // 2.2 Chọn chi nhánh br-01
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const modal = page.locator("div.fixed.z-\\[999\\]");
    if (!(await modal.isVisible())) {
      const branchBtn = page.locator("button[title='Nhấn để đổi chi nhánh mua hàng']");
      if (await branchBtn.isVisible()) {
        await branchBtn.click();
        await page.waitForTimeout(500);
      }
    }
    if (await modal.isVisible()) {
      const branchCard = modal.locator("div.cursor-pointer:has-text('CSM Bến Nghé - Quận 1')").first();
      await expect(branchCard).toBeVisible({ timeout: 10000 });
      await branchCard.click();
      await page.waitForTimeout(500);
    }

    // 2.3 Thêm sản phẩm vào giỏ hàng từ trang danh sách sản phẩm
    await page.goto("/products");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
    const addToCartBtn = page.locator("button:has-text('Thêm giỏ')").first();
    await expect(addToCartBtn).toBeVisible({ timeout: 10000 });
    await addToCartBtn.click();
    await page.waitForTimeout(1000);

    // Đóng drawer nếu đang mở
    const closeDrawerBtn = page.locator("button[aria-label='Đóng giỏ hàng']");
    if (await closeDrawerBtn.isVisible()) {
      await closeDrawerBtn.click();
      await page.waitForTimeout(500);
    }

    // 2.4 Vào checkout
    await page.goto("/checkout");
    await page.waitForLoadState("networkidle");
    await page.fill("#checkout-name", custName);
    await page.fill("#checkout-phone", "0912345678");
    await page.fill("#checkout-address", "789 Phố Đi Bộ Nguyễn Huệ, Quận 1, TP.HCM");

    // 2.5 Áp dụng voucher qua input mã
    const voucherInput = page.locator("input[placeholder='Hoặc nhập mã (CSM20K)...']");
    await expect(voucherInput).toBeVisible({ timeout: 5000 });
    await voucherInput.fill(voucherCode);

    const applyVoucherBtn = page.locator("button:has-text('Áp dụng')").first();
    await applyVoucherBtn.click();

    // 2.6 Kiểm tra badge đã áp dụng và số tiền giảm hiển thị đúng
    await expect(page.locator(`text=${voucherCode}`).first()).toBeVisible({ timeout: 8000 });
    await expect(page.locator("text=Đã áp dụng").first()).toBeVisible({ timeout: 8000 });

    // Tiếp tục đến phương thức thanh toán
    await page.click("button:has-text('Tiếp tục đến phương thức thanh toán')");
    await page.waitForTimeout(800);

    // 2.7 Xác nhận phương thức COD và đặt hàng
    const codRadio = page.locator("input[value='COD']");
    await expect(codRadio).toBeVisible();
    await codRadio.check();

    // Chụp màn hình checkout trước khi submit
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, "scenario_voucher_2_checkout_applied.png") });

    await page.click("button:has-text('Xác nhận đặt hàng')");

    // Chờ đơn hàng thành công và chuyển hướng về /orders/:id
    await page.waitForURL(/\/orders\//, { timeout: 15000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);

    // 2.8 Xác minh đơn hàng hiển thị giảm giá và thông tin voucher
    const discountDisplay = page.locator("text=5.000").first();
    await expect(discountDisplay).toBeVisible({ timeout: 10000 });

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, "scenario_voucher_3_order_detail_verified.png") });
  });

  test("3. BRANCH_MANAGER truy cập /admin/vouchers bị chặn (403 / unauthorized)", async ({ page }) => {
    // 3.1 Đăng nhập tài khoản Branch Manager
    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    await page.fill("#login-email", "manager.q1@csm.vn");
    await page.fill("#login-password", MANAGER_PASSWORD);
    await page.click("form button:has-text('Đăng nhập')");

    await page.waitForURL(/\/admin/, { timeout: 10000 });
    await page.waitForLoadState("networkidle");

    // 3.2 Cố tình truy cập trang quản trị Voucher (/admin/vouchers)
    await page.goto("/admin/vouchers");
    await page.waitForLoadState("networkidle");

    // Phải bị chuyển hướng tới /unauthorized
    await expect(page).toHaveURL(/\/unauthorized/, { timeout: 10000 });
    await expect(page.locator("text=Không có quyền truy cập")).toBeVisible({ timeout: 8000 });

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, "scenario_voucher_4_manager_forbidden.png") });
  });

  test("4. Voucher theo nhóm, theo sản phẩm và theo khung giờ: chỉ mã đúng điều kiện mới áp dụng được", async ({
    page,
    request,
  }) => {
    // 4.1 Khách chọn chi nhánh và thêm một món vào giỏ
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const modal = page.locator("div.fixed.z-\\[999\\]");
    if (!(await modal.isVisible())) await page.locator("button[title='Nhấn để đổi chi nhánh mua hàng']").click();
    await modal.locator("div.cursor-pointer:has-text('CSM Bến Nghé - Quận 1')").first().click();
    await page.goto("/products");
    await page.locator("button:has-text('Thêm giỏ')").first().click();
    const readCart = () =>
      page.evaluate(() => {
        for (const raw of Object.values({ ...localStorage })) {
          if (!raw.startsWith("{")) continue;
          const items = JSON.parse(raw)?.state?.items;
          if (Array.isArray(items) && items[0]?.product) return items[0].product;
        }
        return null;
      });
    await expect.poll(readCart).not.toBeNull();
    const inCart = await readCart();

    // 4.2 Admin tạo voucher: đúng nhóm, sai sản phẩm, đúng nhóm nhưng ngoài khung giờ
    const login = await request.post(`${apiUrl}/auth/login`, {
      data: { email: "admin@csm.vn", password: ADMIN_PASSWORD },
    });
    const { accessToken } = await login.json();
    const suffix = timestamp.toString().slice(-6);
    const vnTime = (hours: number) => new Date(Date.now() + (7 + hours) * 3600_000).toISOString().slice(11, 16);
    const categoryScope = {
      scope: "CATEGORY",
      scope_targets: [{ id: inCart.category.id, name: inCart.category.name }],
    };
    const conditions: Record<string, object> = {
      [`NHOM${suffix}`]: categoryScope,
      [`SP${suffix}`]: { scope: "PRODUCT", scope_targets: [{ id: "san-pham-khac", name: "Sản phẩm khác" }] },
      [`GIO${suffix}`]: { ...categoryScope, daily_start_time: vnTime(3), daily_end_time: vnTime(5) },
    };
    for (const [code, condition] of Object.entries(conditions)) {
      const created = await request.post(`${apiUrl}/vouchers`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        data: {
          code,
          discount_type: "PERCENTAGE",
          discount_value: 10,
          max_discount_amount: 20000,
          min_order_value: 0,
          usage_limit: 100,
          max_usage_per_user: 1,
          start_date: new Date().toISOString(),
          end_date: new Date(Date.now() + 7 * 24 * 3600_000).toISOString(),
          ...condition,
        },
      });
      expect(created.ok(), `Tạo voucher thất bại: ${await created.text()}`).toBeTruthy();
    }

    // 4.3 Danh sách voucher ở trang thanh toán ghi rõ điều kiện và khoá mã chưa dùng được
    await page.goto("/checkout");
    await page.getByText("Chọn hoặc nhập Voucher CSM").first().click();
    const dialog = page.getByRole("dialog", { name: "Chọn mã giảm giá CSM" });
    const card = (code: string) => dialog.getByTestId(`voucher-${code}`);
    await expect(card(`SP${suffix}`)).toContainText("Giỏ hàng chưa có sản phẩm được áp dụng");
    await expect(card(`SP${suffix}`).getByRole("button")).toBeDisabled();
    await expect(card(`GIO${suffix}`)).toContainText("Chỉ dùng được trong khung giờ");
    await expect(card(`GIO${suffix}`).getByRole("button")).toBeDisabled();
    await expect(card(`NHOM${suffix}`)).toContainText(inCart.category.name);
    await card(`NHOM${suffix}`).scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, "scenario_voucher_5_conditions.png") });

    // 4.4 Mã đúng nhóm áp dụng được; tự nhập mã ngoài khung giờ thì server từ chối
    await dialog.getByPlaceholder(/Nhập mã voucher/).fill(`GIO${suffix}`);
    await dialog.getByRole("button", { name: "Áp dụng" }).first().click();
    await expect(dialog).toContainText("chỉ áp dụng từ");
    await card(`NHOM${suffix}`).getByRole("button", { name: "Áp dụng" }).click();
    await expect(card(`NHOM${suffix}`)).toContainText("Đang giảm");
    await dialog.getByRole("button", { name: "Xong" }).click();
    await expect(page.getByText(`Đã áp dụng mã NHOM${suffix}`).first()).toBeVisible();
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, "scenario_voucher_6_category_applied.png") });
  });
});
