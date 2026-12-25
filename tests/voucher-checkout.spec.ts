import { test, expect, APIRequestContext, Page } from "@playwright/test";
import { registerViaApi } from "./helpers/register";

const API_URL = process.env.E2E_API_URL || "http://localhost:8000/api/v1";
const FALLBACK_PASSWORD = process.env.E2E_PASSWORD || process.env.SEED_PASSWORD;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD || FALLBACK_PASSWORD;
const PASSWORD = "KhachThu@123456";

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const digits = (text: string) => Number(text.replace(/\D/g, ""));

async function apiLogin(request: APIRequestContext, email: string, password?: string) {
  const res = await request.post(`${API_URL}/auth/login`, { data: { email, password } });
  expect(res.ok(), `Đăng nhập ${email} thất bại: ${res.status()}`).toBeTruthy();
  return (await res.json()).accessToken as string;
}

async function uiLogin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("input[type='email']", email);
  await page.fill("input[type='password']", password);
  await page.click("button[type='submit']");
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

async function createVoucher(request: APIRequestContext, token: string, data: object) {
  const res = await request.post(`${API_URL}/vouchers`, {
    headers: bearer(token),
    data: {
      code: `V${Date.now().toString().slice(-8)}${Math.floor(Math.random() * 90 + 10)}`,
      min_order_value: 0,
      usage_limit: 100,
      max_usage_per_user: 1,
      // Lùi 30 giây: cột DATETIME làm tròn lên giây kế tiếp nên mã vừa tạo có thể chưa tới giờ
      start_date: new Date(Date.now() - 30_000).toISOString(),
      end_date: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      ...data,
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return res.json();
}

/** Đăng nhập khách mới, bỏ sẵn 2 phần của một món dưới mốc freeship vào giỏ và mở trang thanh toán */
async function openCheckout(page: Page, request: APIRequestContext) {
  const email = `voucher.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`;
  const registered = await registerViaApi(request, API_URL, { email, password: PASSWORD, fullName: "Trần Thử Mã" });
  expect(registered.ok(), await registered.text()).toBeTruthy();

  const settings = await (await request.get(`${API_URL}/settings`)).json();
  const threshold = Number(settings.freeShippingThreshold);
  const branch = (await (await request.get(`${API_URL}/branches`)).json())[0];
  const { items } = await (await request.get(`${API_URL}/products?limit=100`)).json();
  const stocks = await (await request.get(`${API_URL}/inventory/branch/${branch.id}`)).json();
  const flash = await (await request.get(`${API_URL}/flash-sales/current`)).text();
  const enough = (id: string) =>
    stocks.some((s: any) => s.product_id === id && s.quantity - s.reserved_quantity >= Math.ceil(threshold / 10_000) + 5);
  const product = items.find(
    (p: any) => Number(p.base_price) >= 10_000 && Number(p.base_price) * 2 < threshold && enough(p.id) && !flash.includes(p.id),
  );
  expect(product, "Cần một món dưới mốc freeship còn nhiều hàng").toBeTruthy();

  await page.addInitScript((b) => {
    localStorage.setItem("csm-branch-storage", JSON.stringify({ state: { selectedBranch: b }, version: 0 }));
  }, branch);
  await uiLogin(page, email, PASSWORD);
  await page.evaluate(
    (p) => {
      const item = { product: { ...p, price: Number(p.base_price), images: [p.image_url] }, quantity: 2, itemType: "PRODUCT" };
      const key = Object.keys(localStorage).find((k) => k.startsWith("csm-cart-storage")) || "csm-cart-storage";
      localStorage.setItem(key, JSON.stringify({ state: { items: [item] }, version: 0 }));
    },
    product,
  );
  await page.goto("/checkout");
  await expect(page.locator("#checkout-name")).toBeVisible();
  return { product, price: Number(product.base_price), threshold };
}

const total = (page: Page) => page.getByText("Tổng thanh toán:").locator("xpath=following-sibling::span");
const applyByInput = async (page: Page, code: string) => {
  await page.getByPlaceholder("Hoặc nhập mã (CSM20K)...").fill(code);
  await page.getByRole("button", { name: "Áp dụng", exact: true }).click();
};
const openCart = (page: Page) => page.getByRole("button", { name: /^Mở giỏ hàng/ }).click();
const closeCart = (page: Page) => page.getByRole("button", { name: "Đóng giỏ hàng" }).click();

test.describe("Voucher ở trang thanh toán", () => {
  test("Đổi số lượng sau khi áp mã % thì mức giảm tính lại, tổng tiền bằng đúng đơn được tạo", async ({ page, request }) => {
    const admin = await apiLogin(request, "admin@csm.vn", ADMIN_PASSWORD);
    const { product, price } = await openCheckout(page, request);
    const { code } = await createVoucher(request, admin, { discount_type: "PERCENTAGE", discount_value: 7, max_discount_amount: 500_000 });
    await applyByInput(page, code);
    await expect(page.getByText(`Đã áp dụng mã ${code}`)).toContainText(String(Math.floor(price * 0.14)).slice(-3));

    await openCart(page);
    await page.getByRole("button", { name: `Giảm số lượng ${product.name}` }).click();
    await closeCart(page);
    const discount = page.getByText("Giảm giá voucher:").locator("xpath=following-sibling::span");
    await expect.poll(async () => digits(await discount.innerText())).toBe(Math.floor(price * 0.07));

    // Mã khác không dùng được thì mã đang áp dụng vẫn giữ nguyên
    await page.getByText("Đổi mã").click();
    const dialog = page.getByRole("dialog", { name: "Chọn mã giảm giá CSM" });
    await dialog.getByPlaceholder(/Nhập mã voucher/).fill("KHONGCOMA");
    await dialog.getByRole("button", { name: "Áp dụng", exact: true }).first().click();
    await expect(dialog.getByText("không tồn tại")).toBeVisible();
    await dialog.getByRole("button", { name: "Đóng" }).last().click();
    await expect(page.getByText(`Đã áp dụng mã ${code}`)).toBeVisible();

    await page.fill("#checkout-phone", "0912345678");
    await page.fill("#checkout-address", "1 Võ Văn Ngân, Thủ Đức");
    await page.getByRole("button", { name: "Tiếp tục đến phương thức thanh toán" }).click();
    await page.locator("input[value='COD']").check();
    const shown = digits(await total(page).innerText());
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/orders") && r.request().method() === "POST"),
      page.getByRole("button", { name: "Xác nhận đặt hàng" }).click(),
    ]);
    const { orderId } = await res.json();
    const order = await (await request.get(`${API_URL}/orders/${orderId}`, { headers: bearer(admin) })).json();
    expect(Number(order.total_amount)).toBe(shown);
    expect(order.voucher_code).toBe(code);
  });

  test("Mã freeship tự gỡ khi đơn đủ mốc miễn phí ship; mã thường có chữ SHIP thì không", async ({ page, request }) => {
    const admin = await apiLogin(request, "admin@csm.vn", ADMIN_PASSWORD);
    const { product, price, threshold } = await openCheckout(page, request);
    const suffix = Date.now().toString().slice(-8);
    const freeship = await createVoucher(request, admin, { code: `GIAO${suffix}`, discount_type: "FIXED_AMOUNT", discount_value: 50_000, is_freeship: true });
    const normal = await createVoucher(request, admin, { code: `SHIP${suffix}`, discount_type: "FIXED_AMOUNT", discount_value: 5_000 });

    await applyByInput(page, freeship.code);
    await expect(page.getByText(`Đã áp dụng mã ${freeship.code}`)).toBeVisible();
    await openCart(page);
    const enough = Math.ceil(threshold / price);
    for (let i = 2; i < enough; i++) await page.getByRole("button", { name: `Tăng số lượng ${product.name}` }).click();
    await closeCart(page);
    await expect(page.getByText(`Đã gỡ mã ${freeship.code}`)).toContainText("đã được miễn phí giao hàng");

    await page.getByText("Chọn hoặc nhập Voucher CSM").click();
    const card = page.getByTestId(`voucher-${normal.code}`);
    await expect(card.getByText("Miễn phí ship")).toHaveCount(0);
    await card.getByRole("button", { name: "Áp dụng" }).click();
    await expect.poll(async () => digits(await total(page).innerText())).toBe(price * enough - 5_000);
  });
});

test("Admin xoá mô tả của voucher sắp diễn ra thì mô tả mất thật", async ({ page, request }) => {
  const token = await apiLogin(request, "admin@csm.vn", ADMIN_PASSWORD);
  const { id } = await createVoucher(request, token, {
    description: "Mô tả viết nhầm",
    discount_type: "FIXED_AMOUNT",
    discount_value: 5_000,
    start_date: new Date(Date.now() + 86_400_000).toISOString(),
  });
  await uiLogin(page, "admin@csm.vn", ADMIN_PASSWORD!);
  await page.goto(`/admin/vouchers/${id}/edit`);
  await expect(page.locator("#voucherDesc")).toHaveValue("Mô tả viết nhầm");
  await page.locator("#voucherDesc").fill("");
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await page.getByText("Xem lại thông tin voucher").waitFor();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  // Nút xác nhận trong hộp thoại nằm sau nút cùng tên của form
  await page.getByText("Lưu thay đổi voucher").waitFor();
  await page.getByRole("button", { name: "Xác nhận", exact: true }).last().click();
  await page.waitForURL(/\/admin\/vouchers$/);
  const all = await (await request.get(`${API_URL}/vouchers?all=true`, { headers: bearer(token) })).json();
  expect(all.find((v: any) => v.id === id).description).toBeFalsy();
});
