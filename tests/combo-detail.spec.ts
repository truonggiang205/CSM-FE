import { test, expect, Page } from "@playwright/test";

const API_URL = process.env.E2E_API_URL || "http://localhost:8000/api/v1";

interface ApiCombo {
  id: string;
  name: string;
  items: Array<{ product_id: string }>;
  [key: string]: unknown;
}

/** Chọn sẵn chi nhánh và bỏ banner popup để không cửa sổ nào che trang. */
async function preparePage(page: Page) {
  await page.route("**/api/v1/storefront/home*", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, placements: { ...body.placements, POPUP: [] } } });
  });
  await page.addInitScript(() => {
    if (localStorage.getItem("csm-branch-storage")) return;
    localStorage.setItem(
      "csm-branch-storage",
      JSON.stringify({
        state: { selectedBranch: { id: "br-01", name: "CSM Bến Nghé - Quận 1", address: "" } },
        version: 0,
      })
    );
  });
}

test.describe("Xem chi tiết combo", () => {
  let combo: ApiCombo;

  test.beforeEach(async ({ page, request }) => {
    const combos: ApiCombo[] = await (await request.get(`${API_URL}/combos`)).json();
    expect(combos.length, "Cần có ít nhất 1 combo đang chạy (npm run seed:small)").toBeGreaterThan(0);
    combo = combos[0];
    await preparePage(page);
  });

  /** Giả lập đủ hàng và trạng thái combo, để kết quả không phụ thuộc dữ liệu mẫu. */
  async function mockCombo(page: Page, patch: Record<string, unknown>, available = 20) {
    await page.route(`**/api/v1/combos/${combo.id}`, (route) => route.fulfill({ json: { ...combo, ...patch } }));
    await page.route("**/api/v1/inventory/branch/*", (route) =>
      route.fulfill({
        json: combo.items.map((i) => ({ product_id: i.product_id, quantity: available, reserved_quantity: 0 })),
      })
    );
  }

  test("Bấm Xem chi tiết ở trang chủ mở đúng combo, đủ món và bảng chi nhánh", async ({ page }) => {
    await page.goto("/");
    const card = page.locator("section", { hasText: "COMBO SIÊU TIẾT KIỆM" });
    await card.locator(`a[href="/combos/${combo.id}"]`, { hasText: "Xem chi tiết" }).click();

    await expect(page).toHaveURL(new RegExp(`/combos/${combo.id}$`));
    await expect(page.getByRole("heading", { level: 1, name: combo.name })).toBeVisible();
    await expect(page.getByTestId("combo-detail-item")).toHaveCount(combo.items.length);
    await expect(page.getByTestId("combo-detail-branch").first()).toContainText("Đang chọn");

    await page.getByTestId("combo-detail-item").first().getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/products/${combo.items[0].product_id}$`));
  });

  test("Chọn số lượng rồi thêm vào giỏ", async ({ page }) => {
    await mockCombo(page, { max_quantity: null, end_date: null });
    await page.goto(`/combos/${combo.id}`);
    await page.getByRole("button", { name: "Tăng số lượng" }).first().click();
    await page.getByTestId("combo-detail").getByRole("button", { name: "Thêm Combo Vào Giỏ" }).first().click();

    const cart = await page.evaluate(() => {
      const raw = Object.values({ ...localStorage }).find((v) => String(v).includes("comboItems"));
      return JSON.parse(String(raw)).state.items;
    });
    expect(cart).toHaveLength(1);
    expect(cart[0]).toMatchObject({ comboId: combo.id, quantity: 2, itemType: "COMBO" });
  });

  for (const [label, patch, available, text] of [
    ["Hết suất", { max_quantity: 5, sold_count: 5 }, 20, "Đã hết suất"],
    ["Đã kết thúc", { end_date: "2020-01-01T00:00:00Z" }, 20, "Đã kết thúc"],
    ["Tạm ngưng", { is_active: false }, 20, "Tạm ngưng bán"],
    ["Chi nhánh thiếu hàng", {}, 0, "Tạm hết hàng"],
  ] as const) {
    test(`${label}: vẫn xem được nhưng không mua được`, async ({ page }) => {
      await mockCombo(page, patch, available);
      await page.goto(`/combos/${combo.id}`);
      const detail = page.getByTestId("combo-detail");
      await expect(detail.getByRole("button", { name: text }).first()).toBeDisabled();
      await expect(detail.getByRole("button", { name: "Mua ngay" })).toHaveCount(0);
    });
  }

  test("Chi nhánh thiếu hàng: báo ngay cạnh giá, số suất ghi rõ là của toàn chuỗi", async ({ page }) => {
    await mockCombo(page, { max_quantity: 100, sold_count: 6, end_date: null }, 0);
    await page.goto(`/combos/${combo.id}`);
    const detail = page.getByTestId("combo-detail");
    await expect(detail.getByTestId("combo-out-at-branch")).toHaveText("Tạm hết tại CSM Bến Nghé - Quận 1");
    await expect(detail.getByText("Còn 94 suất trên toàn chuỗi")).toBeVisible();
  });

  test("Đủ hàng: ghi rõ số món, tổng sản phẩm và mức so sánh giá; không có ảnh riêng thì ghép ảnh từng món", async ({
    page,
  }) => {
    const items = combo.items.map((i, idx) => ({ ...i, quantity: idx === 0 ? 2 : 1 }));
    await mockCombo(page, {
      items,
      image_url: null,
      max_quantity: 100,
      sold_count: 6,
      end_date: null,
      combo_price: 80000,
      original_price: 100000,
    });
    await page.goto(`/combos/${combo.id}`);
    const detail = page.getByTestId("combo-detail");
    await expect(
      detail.getByRole("heading", { name: `Combo gồm ${items.length} món, tổng ${items.length + 1} sản phẩm` })
    ).toBeVisible();
    await expect(detail.getByText(/Tiết kiệm 20\.000.* so với giá niêm yết/)).toBeVisible();
    await expect(detail.getByText("Còn 94 suất", { exact: true })).toBeVisible();
    await expect(detail.getByTestId("combo-out-at-branch")).toHaveCount(0);
    await expect(detail.getByTestId("combo-collage").locator(":scope > div")).toHaveCount(Math.min(4, items.length));
  });

  test("Đường dẫn combo không tồn tại báo rõ và có lối về danh sách", async ({ page }) => {
    await page.goto("/combos/khong-ton-tai");
    await expect(page.getByRole("heading", { name: "Combo không tồn tại" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Xem các combo khác" })).toBeVisible();
  });
});
