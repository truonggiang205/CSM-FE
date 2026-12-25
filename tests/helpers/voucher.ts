import { expect, APIRequestContext, Page } from "@playwright/test";
import { registerViaApi } from "./register";

export const API_URL = process.env.E2E_API_URL || "http://localhost:8000/api/v1";
const FALLBACK_PASSWORD = process.env.E2E_PASSWORD || process.env.SEED_PASSWORD;
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD || FALLBACK_PASSWORD;
const PASSWORD = "KhachThu@123456";

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
export const digits = (text: string) => Number(text.replace(/\D/g, ""));

export async function apiLogin(request: APIRequestContext, email: string, password?: string) {
  const res = await request.post(`${API_URL}/auth/login`, { data: { email, password } });
  expect(res.ok(), `Đăng nhập ${email} thất bại: ${res.status()}`).toBeTruthy();
  return (await res.json()).accessToken as string;
}

export async function uiLogin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("input[type='email']", email);
  await page.fill("input[type='password']", password);
  await page.click("button[type='submit']");
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

export async function createVoucher(request: APIRequestContext, token: string, data: object) {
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

/** Các món đang bán lẻ, không trong Giờ Vàng, còn đủ hàng ở chi nhánh `branchId` */
export async function findProducts(request: APIRequestContext, branchId: string, minStock: number) {
  const { items } = await (await request.get(`${API_URL}/products?limit=100`)).json();
  const stocks = await (await request.get(`${API_URL}/inventory/branch/${branchId}`)).json();
  const flash = await (await request.get(`${API_URL}/flash-sales/current`)).text();
  const enough = (id: string) =>
    stocks.some((s: any) => s.product_id === id && s.quantity - s.reserved_quantity >= minStock);
  return items.filter((p: any) => enough(p.id) && !flash.includes(p.id)) as any[];
}

/** Đăng nhập khách mới, bỏ sẵn các món vào giỏ và mở trang thanh toán. Trả về token của khách */
export async function openCheckoutWith(
  page: Page,
  request: APIRequestContext,
  branch: { id: string },
  lines: { product: any; quantity: number }[],
) {
  const email = `voucher.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`;
  const registered = await registerViaApi(request, API_URL, { email, password: PASSWORD, fullName: "Trần Thử Mã" });
  expect(registered.ok(), await registered.text()).toBeTruthy();

  await page.addInitScript((b) => {
    localStorage.setItem("csm-branch-storage", JSON.stringify({ state: { selectedBranch: b }, version: 0 }));
  }, branch);
  await uiLogin(page, email, PASSWORD);
  await page.evaluate((cart) => {
    const items = cart.map(({ product: p, quantity }) => ({
      product: { ...p, price: Number(p.base_price), images: [p.image_url] },
      quantity,
      itemType: "PRODUCT",
    }));
    const key = Object.keys(localStorage).find((k) => k.startsWith("csm-cart-storage")) || "csm-cart-storage";
    localStorage.setItem(key, JSON.stringify({ state: { items }, version: 0 }));
  }, lines);
  await page.goto("/checkout");
  await expect(page.locator("#checkout-name")).toBeVisible();
  return apiLogin(request, email, PASSWORD);
}

export const checkoutTotal = async (page: Page) =>
  digits(await page.getByText("Tổng thanh toán:").locator("xpath=following-sibling::span").innerText());

/** Điền địa chỉ, chọn COD và đặt hàng. Trả về đơn đọc lại từ server */
export async function placeCodOrder(page: Page, request: APIRequestContext, token: string) {
  await page.fill("#checkout-phone", "0912345678");
  await page.fill("#checkout-address", "1 Võ Văn Ngân, Thủ Đức");
  await page.getByRole("button", { name: "Tiếp tục đến phương thức thanh toán" }).click();
  await page.locator("input[value='COD']").check();
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/orders") && r.request().method() === "POST"),
    page.getByRole("button", { name: "Xác nhận đặt hàng" }).click(),
  ]);
  const { orderId } = await res.json();
  return (await request.get(`${API_URL}/orders/${orderId}`, { headers: bearer(token) })).json();
}
