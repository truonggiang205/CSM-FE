import { test, expect, APIRequestContext, Page } from "@playwright/test";
import {
  ADMIN_PASSWORD,
  API_URL,
  apiLogin,
  bearer,
  checkoutTotal,
  createVoucher,
  digits,
  findProducts,
  openCheckoutWith,
  placeCodOrder,
  uiLogin,
} from "./helpers/voucher";

/** Mở trang thanh toán với 2 phần của một món dưới mốc freeship */
async function openCheckout(page: Page, request: APIRequestContext) {
  const settings = await (await request.get(`${API_URL}/settings`)).json();
  const threshold = Number(settings.freeShippingThreshold);
  const branch = (await (await request.get(`${API_URL}/branches`)).json())[0];
  const products = await findProducts(request, branch.id, Math.ceil(threshold / 10_000) + 5);
  const product = products.find((p) => Number(p.base_price) >= 10_000 && Number(p.base_price) * 2 < threshold);
  expect(product, "Cần một món dưới mốc freeship còn nhiều hàng").toBeTruthy();
  await openCheckoutWith(page, request, branch, [{ product, quantity: 2 }]);
  return { product, price: Number(product.base_price), threshold };
}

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
    await page.getByText("Thêm / đổi mã").click();
    const dialog = page.getByRole("dialog", { name: "Chọn mã giảm giá CSM" });
    await dialog.getByPlaceholder(/Nhập mã voucher/).fill("KHONGCOMA");
    await dialog.getByRole("button", { name: "Áp dụng", exact: true }).first().click();
    await expect(dialog.getByText("không tồn tại")).toBeVisible();
    await dialog.getByRole("button", { name: "Xong" }).click();
    await expect(page.getByText(`Đã áp dụng mã ${code}`)).toBeVisible();

    const shown = await checkoutTotal(page);
    const order = await placeCodOrder(page, request, admin);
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
    await expect(card.getByText("FREESHIP")).toHaveCount(0);
    await card.getByRole("button", { name: "Áp dụng" }).click();
    await expect.poll(() => checkoutTotal(page)).toBe(price * enough - 5_000);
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
