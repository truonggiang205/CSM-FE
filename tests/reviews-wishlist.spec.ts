import { test, expect, APIRequestContext, Page } from "@playwright/test";
import { registerViaApi } from "./helpers/register";

const API_URL = process.env.E2E_API_URL || "http://localhost:8000/api/v1";
const FALLBACK_PASSWORD = process.env.E2E_PASSWORD || process.env.SEED_PASSWORD;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD || FALLBACK_PASSWORD;
const PASSWORD = "KhachThu@123456";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

async function apiLogin(request: APIRequestContext, email: string, password?: string) {
  const res = await request.post(`${API_URL}/auth/login`, { data: { email, password } });
  expect(res.ok(), `Đăng nhập ${email} thất bại: ${res.status()}`).toBeTruthy();
  return (await res.json()).accessToken as string;
}

async function newCustomer(request: APIRequestContext) {
  const email = `khach.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`;
  const res = await registerViaApi(request, API_URL, { email, password: PASSWORD, fullName: "Lê Thị Kiểm Thử" });
  expect(res.ok(), await res.text()).toBeTruthy();
  return { email, token: await apiLogin(request, email, PASSWORD) };
}

async function uiLogin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("input[type='email']", email);
  await page.fill("input[type='password']", password);
  await page.click("button[type='submit']");
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

/** Hai món khác nhau còn nhiều hàng ở cùng một chi nhánh */
async function findStock(request: APIRequestContext) {
  const { items } = await (await request.get(`${API_URL}/products?limit=100`)).json();
  const onSale = new Map(items.map((p: any) => [p.id, p]));
  for (const branch of await (await request.get(`${API_URL}/branches`)).json()) {
    const stocks = await (await request.get(`${API_URL}/inventory/branch/${branch.id}`)).json();
    const products = stocks
      .filter((s: any) => s.quantity - s.reserved_quantity >= 10 && onSale.has(s.product_id))
      .map((s: any) => onSale.get(s.product_id) as { id: string; name: string });
    if (products.length >= 2) return { branch, products };
  }
  throw new Error("Không còn món nào đủ hàng để chạy test");
}

async function placeOrder(request: APIRequestContext, token: string, branchId: string, productId: string) {
  const res = await request.post(`${API_URL}/orders`, {
    headers: bearer(token),
    data: {
      branchId,
      items: [{ productId, quantity: 2 }],
      paymentMethod: "COD",
      recipientName: "Lê Thị Kiểm Thử",
      recipientPhone: "0912345678",
      shippingAddress: "1 Võ Văn Ngân, Thủ Đức",
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return (await res.json()).orderId as string;
}

/** Admin giao đơn COD: ảnh đóng gói, đang giao, ảnh giao xong, đã giao */
async function deliver(request: APIRequestContext, adminToken: string, orderId: string) {
  for (const [stage, status] of [["PACKING", "DELIVERING"], ["DELIVERY", "SHIPPED"]]) {
    const proof = await request.post(`${API_URL}/orders/${orderId}/proof`, {
      headers: bearer(adminToken),
      multipart: { stage, images: { name: "anh.png", mimeType: "image/png", buffer: PNG } },
    });
    expect(proof.ok(), await proof.text()).toBeTruthy();
    const moved = await request.patch(`${API_URL}/orders/${orderId}/status`, { headers: bearer(adminToken), data: { status } });
    expect(moved.ok(), await moved.text()).toBeTruthy();
  }
}

/** Chọn sẵn chi nhánh để cửa sổ chọn chi nhánh lần đầu không che trang */
const useBranch = (page: Page, branch: unknown) =>
  page.addInitScript((b) => {
    if (localStorage.getItem("csm-branch-storage")) return;
    localStorage.setItem("csm-branch-storage", JSON.stringify({ state: { selectedBranch: b }, version: 0 }));
  }, branch);

test.describe("Yêu thích, đánh giá sản phẩm và mua lại", () => {
  test("Bấm tim lúc chưa đăng nhập, đăng nhập xong danh sách theo tài khoản sang máy khác", async ({ page, request, browser }) => {
    const { branch, products } = await findStock(request);
    const [first, second] = products;
    const { email } = await newCustomer(request);

    await useBranch(page, branch);
    await page.goto(`/products/${first.id}`);
    await page.getByRole("button", { name: `Yêu thích ${first.name}`, exact: true }).first().click();
    await page.goto("/wishlist");
    await expect(page.getByRole("heading", { name: first.name })).toBeVisible();
    await expect(page.getByText("Danh sách đang lưu trên máy này")).toBeVisible();

    await uiLogin(page, email, PASSWORD);
    await expect(page.getByRole("link", { name: "Sản phẩm yêu thích (1 món)" })).toBeVisible();
    await page.goto(`/products/${second.id}`);
    await page.getByRole("button", { name: `Yêu thích ${second.name}`, exact: true }).first().click();
    await expect(page.getByRole("link", { name: "Sản phẩm yêu thích (2 món)" })).toBeVisible();

    const other = await (await browser.newContext()).newPage();
    await useBranch(other, branch);
    await uiLogin(other, email, PASSWORD);
    await other.goto("/wishlist");
    await expect(other.getByRole("heading", { name: second.name })).toBeVisible();
    await other.getByRole("button", { name: `Bỏ yêu thích ${first.name}`, exact: true }).click();
    await expect(other.getByRole("heading", { name: first.name })).toHaveCount(0);

    // Bỏ ở máy này thì máy kia mở lại cũng không còn
    await page.goto("/wishlist");
    await expect(page.getByRole("heading", { name: second.name })).toBeVisible();
    await expect(page.getByRole("heading", { name: first.name })).toHaveCount(0);
    await other.context().close();
  });

  test("Khách đánh giá món đã nhận, admin trả lời rồi ẩn, trang sản phẩm đổi theo", async ({ page, request, browser }) => {
    const { branch, products } = await findStock(request);
    const product = products[0];
    const { email, token } = await newCustomer(request);
    const adminToken = await apiLogin(request, "admin@csm.vn", ADMIN_PASSWORD);
    const orderId = await placeOrder(request, token, branch.id, product.id);
    const comment = `Uống ngon, sẽ mua lại ${Date.now()}`;

    // Chưa nhận hàng thì chưa đánh giá được
    const early = await request.put(`${API_URL}/orders/reviews/my/${product.id}`, { headers: bearer(token), data: { rating: 5, comment } });
    expect(early.status()).toBe(403);
    await deliver(request, adminToken, orderId);

    await useBranch(page, branch);
    await uiLogin(page, email, PASSWORD);
    await page.goto("/orders");
    await page.getByRole("link", { name: "Đánh giá", exact: true }).click();
    await page.getByRole("button", { name: `Đánh giá ${product.name}`, exact: true }).click();
    const form = page.getByRole("form", { name: `Đánh giá ${product.name}` });
    await form.getByRole("radio", { name: "4 sao" }).click();
    await form.getByLabel("Nhận xét").fill(comment);
    await form.getByRole("button", { name: "Gửi đánh giá" }).click();
    await expect(page.getByRole("button", { name: `Sửa đánh giá ${product.name}`, exact: true })).toBeVisible();

    const reviews = page.locator("#danh-gia");
    await page.goto(`/products/${product.id}`);
    await expect(reviews.getByText(comment)).toBeVisible();
    await expect(reviews.getByText("Lê Thị Kiểm T.").first()).toBeVisible();

    const admin = await (await browser.newContext()).newPage();
    await uiLogin(admin, "admin@csm.vn", ADMIN_PASSWORD!);
    await admin.goto("/admin/reviews");
    await admin.getByLabel("Tìm đánh giá").fill(comment);
    const row = admin.getByTestId("admin-review");
    await expect(row).toHaveCount(1);
    await row.getByRole("button", { name: "Trả lời" }).click();
    await row.getByRole("textbox").fill("Cảm ơn bạn đã ủng hộ");
    await row.getByRole("button", { name: "Lưu câu trả lời" }).click();
    await expect(row.getByText("CSM Store trả lời")).toBeVisible();
    await page.reload();
    await expect(reviews.getByText("Cảm ơn bạn đã ủng hộ")).toBeVisible();

    await row.getByRole("button", { name: "Ẩn", exact: true }).click();
    await expect(row.getByText("Đã ẩn")).toBeVisible();
    await page.reload();
    await expect(reviews.getByRole("button", { name: "Sửa đánh giá của bạn" })).toBeVisible();
    await expect(reviews.getByText(comment)).toHaveCount(0);
    await admin.context().close();
  });

  test("Mua lại đơn đã huỷ đưa đúng món và số lượng vào giỏ", async ({ page, request }) => {
    const { branch, products } = await findStock(request);
    const product = products[1];
    const { email, token } = await newCustomer(request);
    const orderId = await placeOrder(request, token, branch.id, product.id);

    // Đơn COD được cửa hàng nhận ngay nên khách không tự huỷ được, cửa hàng huỷ giúp
    const cancel = (cancelToken: string) =>
      request.patch(`${API_URL}/orders/${orderId}/status`, { headers: bearer(cancelToken), data: { status: "CANCELLED" } });
    expect((await cancel(token)).status()).toBe(403);
    const cancelled = await cancel(await apiLogin(request, "admin@csm.vn", ADMIN_PASSWORD));
    expect(cancelled.ok(), await cancelled.text()).toBeTruthy();

    await useBranch(page, branch);
    await uiLogin(page, email, PASSWORD);
    await page.goto("/orders");
    await page.getByRole("button", { name: "Mua lại" }).click();
    await expect(page.getByText("Đã thêm 1 món vào giỏ theo giá hiện tại")).toBeVisible();
    await expect(page.getByRole("button", { name: "Mở giỏ hàng (2 món)" })).toBeAttached();
  });
});
