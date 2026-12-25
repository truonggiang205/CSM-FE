import { test, expect, APIRequestContext, Page } from "@playwright/test";

const API_URL = process.env.E2E_API_URL || "http://localhost:8000/api/v1";
const FALLBACK_PASSWORD = process.env.E2E_PASSWORD || process.env.SEED_PASSWORD;
const STAFF_PASSWORD = process.env.E2E_STAFF_PASSWORD || process.env.SEED_STAFF_PASSWORD || FALLBACK_PASSWORD;
const CUSTOMER_PASSWORD = process.env.E2E_CUSTOMER_PASSWORD || process.env.SEED_CUSTOMER_PASSWORD || FALLBACK_PASSWORD;

const PHOTO = {
  name: "anh.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
    "base64",
  ),
};

async function apiLogin(request: APIRequestContext, email: string, password?: string) {
  const res = await request.post(`${API_URL}/auth/login`, { data: { email, password } });
  expect(res.ok(), `Đăng nhập ${email} thất bại: ${res.status()}`).toBeTruthy();
  return (await res.json()).accessToken as string;
}

/** Đặt một đơn tại chi nhánh của nhân viên demo; đơn MOMO được trả tiền qua cổng mô phỏng */
async function placeOrder(request: APIRequestContext, paymentMethod: "COD" | "MOMO" = "COD") {
  const staffToken = await apiLogin(request, "staff.q1@csm.vn", STAFF_PASSWORD);
  const branchId = JSON.parse(Buffer.from(staffToken.split(".")[1], "base64url").toString()).branch_id as string;
  const stocks = await (await request.get(`${API_URL}/inventory/branch/${branchId}`)).json();
  const stock = stocks.find((s: any) => s.quantity - s.reserved_quantity >= 5);
  const customerToken = await apiLogin(request, "customer@csm.vn", CUSTOMER_PASSWORD);
  const res = await request.post(`${API_URL}/orders`, {
    headers: { Authorization: `Bearer ${customerToken}` },
    data: {
      branchId,
      items: [{ productId: stock.product_id, quantity: 1 }],
      recipientName: "Khách Kiểm Thử",
      recipientPhone: "0912345678",
      shippingAddress: "1 Võ Văn Ngân, Thủ Đức",
      paymentMethod,
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  const { orderId, paymentUrl } = await res.json();
  if (paymentMethod === "MOMO") {
    const paid = await request.post(`${API_URL}/payments/simulate-success`, {
      data: { orderId, token: new URL(paymentUrl).searchParams.get("token") },
    });
    expect(paid.ok(), await paid.text()).toBeTruthy();
  }
  return { orderId: orderId as string, staffToken };
}

async function loginAsStaff(page: Page) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.fill("input[type='email']", "staff.q1@csm.vn");
  await page.fill("input[type='password']", STAFF_PASSWORD!);
  await page.click("button[type='submit']");
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

async function confirmWithPhoto(page: Page, openButton: string, confirmButton: string) {
  await page.getByRole("button", { name: openButton, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByTestId("proof-file-input").setInputFiles(PHOTO);
  await dialog.getByRole("button", { name: confirmButton }).click();
  await expect(dialog).toBeHidden();
}

test.describe("Nhân viên giao đơn", () => {
  test("Giao hụt thì đơn về chờ giao, giao lại thành công, lịch sử ghi đủ người làm và lý do", async ({ page, request }) => {
    const { orderId } = await placeOrder(request);
    await loginAsStaff(page);
    await page.goto(`/admin/orders/${orderId}`);

    await confirmWithPhoto(page, "Bắt đầu giao", "Tải ảnh & bắt đầu giao");
    await page.getByRole("button", { name: "Giao không thành công" }).click();
    const dialog = page.getByRole("dialog");
    const confirm = dialog.getByRole("button", { name: "Xác nhận" });
    await dialog.getByLabel("Lý do khác").check();
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Không liên lạc được với khách").check();
    await dialog.getByLabel(/Ghi chú/).fill("gọi 3 lần");
    await confirm.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Giao hụt 1 lần")).toBeVisible();

    await confirmWithPhoto(page, "Bắt đầu giao", "Tải ảnh & bắt đầu giao");
    await confirmWithPhoto(page, "Đã giao, đã thu tiền", "Đã giao, đã thu tiền");

    const history = page.getByTestId("order-history");
    await expect(history).toContainText("Không liên lạc được với khách: gọi 3 lần");
    await expect(history).toContainText("Đã giao, đã thu tiền");
    await expect(history).toContainText("· Nhân viên");
    await expect(history.getByText("Bắt đầu giao")).toHaveCount(2);
  });

  test("Đơn online đã trả tiền: giao hụt quay về Đã thanh toán, rồi giao xong", async ({ page, request }) => {
    const { orderId } = await placeOrder(request, "MOMO");
    await loginAsStaff(page);
    await page.goto(`/admin/orders/${orderId}`);
    await confirmWithPhoto(page, "Bắt đầu giao", "Tải ảnh & bắt đầu giao");
    await page.getByRole("button", { name: "Giao không thành công" }).click();
    await page.getByRole("dialog").getByLabel("Khách hẹn giao lại sau").check();
    await page.getByRole("dialog").getByRole("button", { name: "Xác nhận" }).click();
    await expect(page.getByText("Giao hụt 1 lần")).toBeVisible();
    await expect(page.getByText("Đã thanh toán").first()).toBeVisible();
    await confirmWithPhoto(page, "Bắt đầu giao", "Tải ảnh & bắt đầu giao");
    await confirmWithPhoto(page, "Đã giao", "Tải ảnh & xác nhận đã giao");
    await expect(page.getByTestId("order-history")).toContainText("Hệ thống tự động");
  });

  test("Mất mạng sau khi tải ảnh thì không phải chụp lại, kể cả khi mở lại trang", async ({ page, request }) => {
    const { orderId } = await placeOrder(request);
    await loginAsStaff(page);
    await page.goto(`/admin/orders/${orderId}`);
    await page.route("**/orders/*/status", (route) => route.abort());
    await page.getByRole("button", { name: "Bắt đầu giao", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByTestId("proof-file-input").setInputFiles(PHOTO);
    await dialog.getByRole("button", { name: "Tải ảnh & bắt đầu giao" }).click();
    await expect(dialog.getByText("Mất kết nối tới máy chủ")).toBeVisible();
    await page.unroute("**/orders/*/status");

    await page.reload();
    await page.getByRole("button", { name: "Bắt đầu giao", exact: true }).click();
    await expect(dialog.getByText("Đã tải lên")).toBeVisible();
    await dialog.getByRole("button", { name: "Tải ảnh & bắt đầu giao" }).click();
    await expect(page.getByRole("button", { name: "Đã giao, đã thu tiền" })).toBeVisible();
  });

  test("Người khác vừa xử lý đơn thì báo rõ và trang tự cập nhật", async ({ page, request }) => {
    const { orderId, staffToken } = await placeOrder(request);
    await loginAsStaff(page);
    await page.goto(`/admin/orders/${orderId}`);
    await page.getByRole("button", { name: "Bắt đầu giao", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByTestId("proof-file-input").setInputFiles(PHOTO);

    const headers = { Authorization: `Bearer ${staffToken}` };
    await request.post(`${API_URL}/orders/${orderId}/proof`, { headers, multipart: { stage: "PACKING", images: PHOTO } });
    const moved = await request.patch(`${API_URL}/orders/${orderId}/status`, { headers, data: { status: "DELIVERING" } });
    expect(moved.ok(), await moved.text()).toBeTruthy();

    await dialog.getByRole("button", { name: "Tải ảnh & bắt đầu giao" }).click();
    await expect(page.getByText('vừa được cập nhật ở nơi khác, hiện là "Đang giao"')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Giao không thành công" })).toBeVisible();
  });

  test("Tổng quan: số ở ô Cần xử lý khớp danh sách, nút giao không bị cắt trên điện thoại", async ({ page, request }) => {
    const { orderId } = await placeOrder(request, "MOMO");
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAsStaff(page);
    await page.goto("/admin");
    const row = page.locator("tr", { hasText: `#${orderId.slice(0, 8)}` });
    const button = row.getByRole("button", { name: "Bắt đầu giao" });
    await expect(button).toBeVisible();
    const box = (await button.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(390);

    const listed = await page.locator("#urgent-orders-title + span").innerText();
    await expect(page.locator("a[href='/admin/orders?status=TODO']")).toContainText(listed);
  });
});
