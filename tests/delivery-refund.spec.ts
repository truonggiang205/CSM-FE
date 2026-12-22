import { test, expect, APIRequestContext, Page } from "@playwright/test";

const API_URL = process.env.E2E_API_URL || "http://localhost:8000/api/v1";
const FALLBACK_PASSWORD = process.env.E2E_PASSWORD || process.env.SEED_PASSWORD;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD || FALLBACK_PASSWORD;
const CUSTOMER_PASSWORD = process.env.E2E_CUSTOMER_PASSWORD || process.env.SEED_CUSTOMER_PASSWORD || FALLBACK_PASSWORD;

const ORDER_INFO = {
  recipientName: "Trần Thị Kiểm Thử",
  recipientPhone: "0912345678",
  shippingAddress: "1 Võ Văn Ngân, Thủ Đức",
  note: "Gọi trước khi giao",
};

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

/** Tìm chi nhánh và món còn nhiều hàng để đặt thử */
async function findStock(request: APIRequestContext) {
  const branches = await (await request.get(`${API_URL}/branches`)).json();
  for (const branch of branches) {
    const stocks = await (await request.get(`${API_URL}/inventory/branch/${branch.id}`)).json();
    const stock = stocks.find((s: any) => s.quantity - s.reserved_quantity >= 5);
    if (stock) return { branch, productId: stock.product_id as string };
  }
  throw new Error("Không còn món nào đủ hàng để chạy test");
}

test.describe("Thông tin giao hàng, đặt trùng và hoàn tiền", () => {
  test("Admin thấy thông tin giao hàng và xác nhận hoàn tiền khi huỷ đơn đã trả online", async ({ page, request }) => {
    const adminToken = await apiLogin(request, "admin@csm.vn", ADMIN_PASSWORD);
    const customerToken = await apiLogin(request, "customer@csm.vn", CUSTOMER_PASSWORD);
    const { branch, productId } = await findStock(request);

    const created = await request.post(`${API_URL}/orders`, {
      headers: { Authorization: `Bearer ${customerToken}` },
      data: { branchId: branch.id, items: [{ productId, quantity: 1 }], paymentMethod: "MOMO", ...ORDER_INFO },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    const { orderId, paymentUrl } = await created.json();
    const paid = await request.post(`${API_URL}/payments/simulate-success`, {
      data: { orderId, token: new URL(paymentUrl).searchParams.get("token") },
    });
    expect(paid.ok(), await paid.text()).toBeTruthy();
    const cancelled = await request.patch(`${API_URL}/orders/${orderId}/status`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { status: "CANCELLED" },
    });
    expect(cancelled.ok(), await cancelled.text()).toBeTruthy();

    await uiLogin(page, "admin@csm.vn", ADMIN_PASSWORD!);
    await page.goto(`/admin/orders/${orderId}`);
    const info = page.getByTestId("delivery-info");
    for (const text of Object.values(ORDER_INFO)) await expect(info).toContainText(text);

    const payments = page.getByTestId("payment-transactions");
    await expect(payments).toContainText("Cần hoàn tiền");
    await payments.getByRole("button", { name: "Xác nhận đã hoàn tiền" }).click();
    await payments.getByRole("button", { name: "Đã chuyển" }).click();
    await expect(payments).toContainText("Đã hoàn tiền");
  });

  test("Mất phản hồi rồi bấm đặt hàng lại chỉ tạo một đơn; số điện thoại sai bị chặn", async ({ page, request }) => {
    const customerToken = await apiLogin(request, "customer@csm.vn", CUSTOMER_PASSWORD);
    const headers = { Authorization: `Bearer ${customerToken}` };
    const { branch, productId } = await findStock(request);
    const product = await (await request.get(`${API_URL}/products/${productId}`)).json();
    const countOrders = async () => (await (await request.get(`${API_URL}/orders/my?limit=1`, { headers })).json()).total;

    await uiLogin(page, "customer@csm.vn", CUSTOMER_PASSWORD!);
    await page.evaluate((b) => localStorage.setItem("csm-branch-storage", JSON.stringify({ state: { selectedBranch: b }, version: 0 })), branch);
    await page.goto(`/products?search=${encodeURIComponent(product.name)}`);
    await page.locator("button:has-text('Thêm giỏ')").first().click();
    await page.goto("/checkout");

    await page.fill("#checkout-name", ORDER_INFO.recipientName);
    await page.fill("#checkout-phone", "12345");
    await page.fill("#checkout-address", ORDER_INFO.shippingAddress);
    await page.click("button:has-text('Tiếp tục đến phương thức thanh toán')");
    await expect(page.getByText("Số điện thoại nhận hàng chưa đúng")).toBeVisible();
    await page.fill("#checkout-phone", "0912 345 678");
    await page.click("button:has-text('Tiếp tục đến phương thức thanh toán')");
    await page.locator("input[value='COD']").check();

    const before = await countOrders();
    // Lần đầu: server xử lý xong nhưng trình duyệt không nhận được phản hồi
    let firstAttempt = true;
    await page.route(`${API_URL}/orders`, async (route) => {
      if (route.request().method() !== "POST" || !firstAttempt) return route.continue();
      firstAttempt = false;
      await route.fetch();
      await route.abort("connectionreset");
    });
    const submit = page.locator("button:has-text('Xác nhận đặt hàng')");
    await submit.click();
    await expect(page.getByText("Chưa nhận được phản hồi từ máy chủ")).toBeVisible();
    await submit.click();
    await page.waitForURL(/\/orders\/[0-9a-f-]{36}/);
    expect(await countOrders()).toBe(before + 1);
  });
});
