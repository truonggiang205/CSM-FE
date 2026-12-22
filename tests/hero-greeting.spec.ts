import { test, expect, Page } from "@playwright/test";

const ADMIN = { email: "admin@csm.vn", password: process.env.SEED_ADMIN_PASSWORD || "Admin@123456" };
const MANAGER = { email: "manager.q1@csm.vn", password: process.env.SEED_MANAGER_PASSWORD || "Manager@123456" };

async function login(page: Page, account: { email: string; password: string }) {
  await page.goto("/login");
  await page.waitForTimeout(600);
  await page.fill('input[type="email"]', account.email);
  await page.fill('input[type="password"]', account.password);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

/** Chọn sẵn chi nhánh để cửa sổ chọn chi nhánh không tự bật. */
async function pickBranch(page: Page, id: string, name: string) {
  await page.addInitScript(
    ([branchId, branchName]) => {
      if (localStorage.getItem("csm-branch-storage")) return;
      localStorage.setItem(
        "csm-branch-storage",
        JSON.stringify({ state: { selectedBranch: { id: branchId, name: branchName, address: "" } }, version: 0 })
      );
    },
    [id, name]
  );
}

test.describe("Banner chào trang chủ", () => {
  test.describe.configure({ mode: "serial" });

  test("Mặc định dùng sản phẩm thật có ảnh, không còn dữ liệu mẫu", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-22T15:00:00"));
    await pickBranch(page, "br-01", "CSM Bến Nghé - Quận 1");
    await page.goto("/");
    const cards = page.getByTestId("hero-greeting").getByTestId("hero-greeting-card");
    await expect(cards).toHaveCount(4);
    await expect(cards.locator("img")).toHaveCount(4);
    for (const href of await cards.evaluateAll((els) => els.map((e) => e.getAttribute("href")))) {
      expect(href).toMatch(/^\/products\/[0-9a-f-]{36}$/);
    }
  });

  test("Admin sửa chữ và chọn sản phẩm, trang chủ đổi theo; khôi phục thì về mặc định", async ({ page }) => {
    await pickBranch(page, "br-01", "CSM Bến Nghé - Quận 1");
    await login(page, ADMIN);
    await page.goto("/admin/storefront");
    await page.getByTestId("greeting-slot-AFTERNOON").click();
    await page.getByTestId("greeting-title").fill("Xế chiều cùng CSM");
    for (const name of ["Milo", "Pocky"]) {
      await page.getByTestId("greeting-product-search").fill(name);
      await page.getByTestId("greeting-product-option").first().click();
    }
    await page.getByTestId("greeting-item-tag").first().fill("Bán chạy");
    await expect(page.getByTestId("greeting-preview")).toContainText("Xế chiều cùng CSM");

    await page.getByTestId("greeting-cta_link").fill("https://vi-du.com");
    await page.getByTestId("greeting-save").click();
    await expect(page.getByRole("alert")).toContainText('bắt đầu bằng "/"');
    await page.getByTestId("greeting-cta_link").fill("/products?q=milo");
    await page.getByTestId("greeting-save").click();
    await expect(page.getByText("Đã lưu banner chào")).toBeVisible();

    await page.clock.setFixedTime(new Date("2026-12-22T15:00:00"));
    await page.goto("/");
    const hero = page.getByTestId("hero-greeting");
    await expect(hero.getByRole("heading", { level: 1 })).toHaveText("Xế chiều cùng CSM");
    await expect(hero.getByTestId("hero-greeting-card")).toHaveCount(2);
    await expect(hero.getByTestId("hero-greeting-card").first()).toContainText("Milo");
    await expect(hero.getByTestId("hero-greeting-card").first()).toContainText("Bán chạy");
    await expect(hero.locator('a[href="/products?q=milo"]')).toBeVisible();

    await page.goto("/admin/storefront");
    await page.getByRole("button", { name: "Khôi phục mặc định" }).click();
    await page.getByRole("button", { name: "Khôi phục", exact: true }).click();
    await expect(page.getByText("Đã khôi phục banner chào")).toBeVisible();
    await page.goto("/");
    await expect(hero.getByRole("heading", { level: 1 })).toHaveText("Giờ Xế Chiều Ngọt Ngào");
  });

  test("Quản lý chỉ đổi banner của chi nhánh mình", async ({ page }) => {
    await pickBranch(page, "br-01", "CSM Bến Nghé - Quận 1");
    await login(page, MANAGER);
    await page.goto("/admin/storefront");
    await page.getByTestId("greeting-slot-NIGHT").click();
    await page.getByTestId("greeting-title").fill("Đêm Quận 1");
    await page.getByTestId("greeting-save").click();
    await expect(page.getByText("Đã lưu banner chào")).toBeVisible();

    const title = async (branchId: string) => {
      const home = await page.evaluate(async (id) => {
        const res = await fetch(`http://localhost:8000/api/v1/storefront/home?branchId=${id}`);
        return res.json();
      }, branchId);
      return home.greeting?.find((s: { key: string }) => s.key === "NIGHT")?.title ?? null;
    };
    expect(await title("br-01")).toBe("Đêm Quận 1");
    expect(await title("br-02")).toBeNull();

    await page.getByRole("button", { name: "Khôi phục mặc định" }).click();
    await page.getByRole("button", { name: "Khôi phục", exact: true }).click();
    await expect(page.getByText("Đã khôi phục banner chào")).toBeVisible();
  });
});

test.describe("Chọn chi nhánh gần tôi", () => {
  const openPicker = async (page: Page) => {
    await pickBranch(page, "br-02", "CSM Phú Mỹ Hưng - Quận 7");
    await page.goto("/");
    await page.getByRole("button", { name: /Chi nhánh đang chọn/ }).click();
  };
  const selected = (page: Page) => page.getByRole("button", { name: /Chi nhánh đang chọn/ });

  test("Chọn đúng chi nhánh gần nhất, hiện khoảng cách và xếp gần trước", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 10.8031, longitude: 106.7144, accuracy: 20 }); // gần Hàng Xanh
    await openPicker(page);
    await page.getByRole("button", { name: "Chọn chi nhánh gần nhất với tôi" }).click();
    await expect(page.getByText(/Đã chọn CSM Hàng Xanh.*cách bạn khoảng 3\d0 m/)).toBeVisible();
    await expect(selected(page)).toHaveAttribute("aria-label", /Hàng Xanh/);
    const distances = page.getByTestId("branch-distance");
    await expect(distances).toHaveCount(3);
    await expect(distances.first()).toContainText(" m");
  });

  test("Chặn quyền vị trí: báo tiếng Việt và giữ nguyên chi nhánh đang chọn", async ({ page }) => {
    await openPicker(page);
    await page.getByRole("button", { name: "Chọn chi nhánh gần nhất với tôi" }).click();
    await expect(page.getByText(/Bạn đang chặn quyền vị trí/)).toBeVisible();
    await expect(selected(page)).toHaveAttribute("aria-label", /Quận 7/);
  });

  test("Máy chủ lỗi: giữ nguyên chi nhánh đang chọn", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 10.8031, longitude: 106.7144 });
    await page.route("**/branches/nearest**", (route) => route.fulfill({ status: 500, body: "{}" }));
    await openPicker(page);
    await page.getByRole("button", { name: "Chọn chi nhánh gần nhất với tôi" }).click();
    await expect(page.getByText(/Chưa kết nối được máy chủ/)).toBeVisible();
    await expect(selected(page)).toHaveAttribute("aria-label", /Quận 7/);
  });
});
