import { test, expect } from "@playwright/test";
import {
  ADMIN_PASSWORD,
  API_URL,
  apiLogin,
  bearer,
  checkoutTotal,
  createVoucher,
  findProducts,
  openCheckoutWith,
  placeCodOrder,
  uiLogin,
} from "./helpers/voucher";

test("Dùng 4 mã cho một đơn: chọn theo mặt hàng, mã trùng món bị khoá, huỷ đơn thì hoàn đủ mã", async ({ page, request }) => {
  const admin = await apiLogin(request, "admin@csm.vn", ADMIN_PASSWORD);
  const settings = await (await request.get(`${API_URL}/settings`)).json();
  const branch = (await (await request.get(`${API_URL}/branches`)).json())[0];
  const products = (await findProducts(request, branch.id, 5)).filter(
    (p) => p.category && Number(p.base_price) >= 10_000 && Number(p.base_price) <= 40_000,
  );
  const first = products[0];
  const second = products.find((p) => p.category.id !== first?.category.id);
  expect(second, "Cần hai món thuộc hai loại mặt hàng").toBeTruthy();
  const firstAmount = Number(first.base_price) * 2;
  const secondAmount = Number(second.base_price);
  const goods = firstAmount + secondAmount;
  const shipping = Number(settings.baseShippingFee);
  expect(goods).toBeLessThan(Number(settings.freeShippingThreshold));

  const category = (p: any) => ({ scope: "CATEGORY", scope_targets: [{ id: p.category.id, name: p.category.name }] });
  const fixed = (value: number) => ({ discount_type: "FIXED_AMOUNT", discount_value: value });
  const make = (data: object) => createVoucher(request, admin, data);
  const percent10 = { discount_type: "PERCENTAGE", discount_value: 10, max_discount_amount: 500_000 };
  const firstVoucher = await make({ ...percent10, ...category(first) });
  const secondVoucher = await make({ ...fixed(3_000), ...category(second) });
  const sameItem = await make({ ...fixed(2_000), scope: "PRODUCT", scope_targets: [{ id: first.id, name: first.name }] });
  const orderVoucher = await make(fixed(2_000));
  const betterOrderVoucher = await make(percent10);
  const freeship = await make({ ...fixed(500_000), is_freeship: true });

  const customer = await openCheckoutWith(page, request, branch, [
    { product: first, quantity: 2 },
    { product: second, quantity: 1 },
  ]);
  await page.getByText("Chọn hoặc nhập Voucher CSM").click();
  const dialog = page.getByRole("dialog", { name: "Chọn mã giảm giá CSM" });
  const card = (v: { code: string }) => dialog.getByTestId(`voucher-${v.code}`);
  const apply = async (v: { code: string }) => {
    await card(v).getByRole("button", { name: "Áp dụng" }).click();
    await expect(card(v)).toContainText("Đang giảm");
  };

  // Lọc theo loại mặt hàng chỉ còn mã của loại đó
  const filters = dialog.getByRole("group", { name: "Lọc voucher theo loại mặt hàng" });
  await filters.getByRole("button", { name: second.category.name }).click();
  await expect(card(secondVoucher)).toBeVisible();
  await expect(card(firstVoucher)).toHaveCount(0);
  await expect(card(orderVoucher)).toHaveCount(0);
  await filters.getByRole("button", { name: "Tất cả" }).click();

  await apply(firstVoucher);
  await expect(card(sameItem)).toContainText(`Trùng món với mã ${firstVoucher.code}`);
  await expect(card(sameItem).getByRole("button")).toBeDisabled();
  await apply(orderVoucher);
  await apply(freeship);
  await apply(secondVoucher);
  // Chỉ có một mã toàn đơn: chọn mã khác thì thay mã cũ
  await apply(betterOrderVoucher);
  await expect(card(orderVoucher)).not.toContainText("Đang giảm");
  await expect(dialog).toContainText("Đã chọn 4 mã");
  await dialog.getByRole("button", { name: "Xong" }).click();

  const firstDiscount = Math.floor(firstAmount / 10);
  const orderDiscount = Math.floor((goods - firstDiscount - 3_000) / 10);
  const expectedTotal = goods - firstDiscount - 3_000 - orderDiscount;
  await expect.poll(() => checkoutTotal(page)).toBe(expectedTotal);

  const order = await placeCodOrder(page, request, admin);
  expect(Number(order.total_amount)).toBe(expectedTotal);
  const amounts = Object.fromEntries(order.applied_vouchers.map((v: any) => [v.code, v.discountAmount]));
  expect(amounts).toEqual({
    [firstVoucher.code]: firstDiscount,
    [secondVoucher.code]: 3_000,
    [betterOrderVoucher.code]: orderDiscount,
    [freeship.code]: shipping,
  });
  await page.waitForURL(/\/orders\//);
  for (const code of Object.keys(amounts)) await expect(page.getByText(`Giảm giá voucher (${code})`)).toBeVisible();

  // Mỗi mã chỉ dùng được 1 lần: đặt xong thì mất khỏi danh sách, huỷ đơn thì có lại đủ
  const myCodes = async () => {
    const list = await (await request.get(`${API_URL}/vouchers`, { headers: bearer(customer) })).json();
    return Object.keys(amounts).filter((code) => list.some((v: any) => v.code === code));
  };
  expect(await myCodes()).toEqual([]);
  const cancelled = await request.patch(`${API_URL}/orders/${order.id}/status`, {
    headers: bearer(admin),
    data: { status: "CANCELLED" },
  });
  expect(cancelled.ok(), await cancelled.text()).toBeTruthy();
  await expect.poll(async () => (await myCodes()).length).toBe(4);
});

test("Admin tạo mã freeship và lọc danh sách voucher theo loại mặt hàng", async ({ page, request }) => {
  const admin = await apiLogin(request, "admin@csm.vn", ADMIN_PASSWORD);
  const categories = await (await request.get(`${API_URL}/categories`)).json();
  const byCategory = await createVoucher(request, admin, {
    discount_type: "FIXED_AMOUNT",
    discount_value: 5_000,
    scope: "CATEGORY",
    scope_targets: [{ id: categories[0].id, name: categories[0].name }],
  });
  const code = `SHIP${Date.now().toString().slice(-8)}`;

  await uiLogin(page, "admin@csm.vn", ADMIN_PASSWORD!);
  await page.goto("/admin/vouchers/new");
  await page.getByRole("radio", { name: "Phí giao hàng (freeship)" }).click();
  await expect(page.locator("[data-field=discount_type] button")).toBeDisabled();
  await page.fill("#voucherCode", code);
  await page.fill("#discountValue", "15000");
  await page.fill("#usageLimit", "100");
  await page.fill("#maxUsagePerUser", "1");
  const pick = async (field: string, day: string) => {
    await page.click(`#${field}`);
    if (field === "startDate") await page.getByRole("button", { name: "Tháng sau" }).click();
    await page.getByRole("button", { name: day, exact: true }).first().click();
    await page.getByRole("button", { name: "08", exact: true }).first().click();
    await page.getByRole("button", { name: "Xong" }).click();
  };
  await pick("startDate", "15");
  await pick("endDate", "20");
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.getByRole("row", { name: /Áp dụng cho/ })).toContainText("Phí giao hàng");
  await page.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await page.getByRole("dialog", { name: "Tạo voucher mới" }).getByRole("button", { name: "Xác nhận", exact: true }).click();
  await page.waitForURL(/\/admin\/vouchers$/);

  const all = await (await request.get(`${API_URL}/vouchers?all=true`, { headers: bearer(admin) })).json();
  expect(all.find((v: any) => v.code === code)).toMatchObject({ is_freeship: true, scope: "ALL" });

  const search = page.getByLabel("Tìm voucher");
  const filterBy = async (label: string) => {
    await page.getByRole("button", { name: "Lọc theo mặt hàng áp dụng" }).click();
    await page.getByRole("option", { name: label, exact: true }).click();
  };
  await filterBy("Freeship");
  await search.fill(code);
  await expect(page.getByRole("button", { name: code, exact: true })).toBeVisible();
  await filterBy(categories[0].name);
  await expect(page.getByText("Không có voucher phù hợp bộ lọc")).toBeVisible();
  await search.fill(byCategory.code);
  await expect(page.getByRole("button", { name: byCategory.code, exact: true })).toBeVisible();
});
