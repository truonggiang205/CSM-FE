import { expect, test } from "@playwright/test";

const categories = Array.from({ length: 9 }, (_, i) => ({ id: `cat-${i + 1}`, name: `Danh mục ${i + 1}` }));
categories[8].name = "Đồ uống lạnh";
const products = categories.map((category, i) => ({
  id: `p-${i + 1}`,
  sku: `SKU-${i + 1}`,
  name: `Sản phẩm ${i + 1}`,
  base_price: "10000.00",
  is_active: true,
  category,
}));

test.describe("Bảng chọn danh mục ở trang sản phẩm", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/api\/v1\/products\/categories/, (route) => route.fulfill({ json: categories }));
    await page.route(/\/api\/v1\/categories/, (route) => route.fulfill({ json: categories }));
    await page.route(/\/api\/v1\/products(\?|$)/, (route) =>
      route.fulfill({ json: { items: products, total: products.length, page: 1, limit: 1000, totalPages: 1 } })
    );
    await page.route(/\/api\/v1\/storefront\/home/, (route) => route.fulfill({ status: 404, json: {} }));
    await page.addInitScript(() => {
      const selectedBranch = { id: "br-01", name: "CSM Bến Nghé - Quận 1", is_active: true };
      localStorage.setItem("csm-branch-storage", JSON.stringify({ state: { selectedBranch }, version: 0 }));
    });
    await page.goto("/products");
  });

  test("Tìm không dấu, chọn danh mục thì lọc đúng và giữ danh mục đó trên thanh bên", async ({ page }) => {
    await page.getByRole("button", { name: /Xem thêm \(3 danh mục\)/ }).click();
    const dialog = page.getByRole("dialog", { name: /Tất cả danh mục/ });
    await expect(dialog.getByLabel("Tìm danh mục")).toBeFocused();

    await dialog.getByLabel("Tìm danh mục").fill("do uong");
    await expect(dialog.getByRole("button", { name: /Danh mục 1/ })).toHaveCount(0);
    await dialog.getByRole("button", { name: /Đồ uống lạnh/ }).click();

    await expect(dialog).toBeHidden();
    await expect(page.locator("aside").getByRole("button", { name: /Đồ uống lạnh/ })).toBeVisible();
    await expect(page.locator("main").getByText("Sản phẩm 9", { exact: true }).first()).toBeVisible();
    await expect(page.locator("main").getByText("Sản phẩm 1", { exact: true })).toHaveCount(0);
  });

  test("Dùng được bằng bàn phím: Tab không ra khỏi bảng, Esc đóng và trả về nút đã mở", async ({ page }) => {
    const opener = page.getByRole("button", { name: /Xem thêm/ });
    await opener.click();
    const dialog = page.getByRole("dialog", { name: /Tất cả danh mục/ });
    await dialog.getByRole("button", { name: "Đóng bảng chọn danh mục" }).focus();
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByRole("button", { name: /Đồ uống lạnh/ })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(dialog.getByRole("button", { name: "Đóng bảng chọn danh mục" })).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });
});
