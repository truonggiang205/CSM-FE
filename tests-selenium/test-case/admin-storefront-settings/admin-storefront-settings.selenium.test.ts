/**
 * Selenium E2E Test Suite — Giao diện trang chủ (/admin/storefront) & Cài đặt (/admin/settings)
 *
 * Nguồn Test Case: TestCase_AdminStorefrontSettings.xlsx (16 TCs)
 * Kiến trúc: Page Object Model (BasePage + AuthPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium:storefront-settings
 *   npm run test:selenium:storefront-settings:headless
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../../config";
import { createChromeDriver, captureFailureScreenshot, clearAndType } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { BasePage } from "../../pages/BasePage";
import { AuthPage } from "../../pages/AuthPage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.join(__dirname, "TestCase_AdminStorefrontSettings.xlsx");
const SEED_PASS = SELENIUM_CONFIG.adminPassword;

interface StorefrontSettingsTC {
  id: string;
  name: string;
  account: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<StorefrontSettingsTC[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((r) => String(r["Mã TC"] ?? "").trim().startsWith("TC_"))
    .map((r) => ({
      id: String(r["Mã TC"] ?? "").trim(),
      name: String(r["Tên Test Case"] ?? "").trim(),
      account: String(r["Tài khoản"] ?? "").trim(),
      action: String(r["Hành động (Action)"] ?? "").trim(),
      input: String(r["Dữ liệu đầu vào"] ?? ""),
      type: String(r["Loại dữ liệu"] ?? "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: String(r["Kết quả mong đợi"] ?? "").trim(),
    }));
}

const TEST_CASES = await loadTestCases();

async function switchSettingsTab(page: BasePage, label: string): Promise<void> {
  const tab = await page.waitVisible(
    By.xpath(`//*[@role="tab"][contains(normalize-space(), "${label}")]`),
    10_000
  );
  await tab.click();
}

async function submitSettings(page: BasePage): Promise<void> {
  const btn = await page.waitVisible(By.css('form button[type="submit"]'), 8_000);
  await page.scrollIntoView(btn);
  await btn.click();
}

describe(`CSM Admin Storefront & Settings — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;
  let auth: AuthPage;

  before(async () => {
    driver = await createChromeDriver();
    page = new BasePage(driver);
    auth = new AuthPage(driver);
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  for (const tc of TEST_CASES) {
    it(`${tc.id} [${tc.type}] - ${tc.name}`, async () => {
      try {
        switch (tc.action) {
          case "STOREFRONT_ADMIN_LOAD": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/storefront");
            await page.waitVisible(By.css('[data-testid="storefront-scope"]'), 10_000);
            await page.waitVisible(By.css('[data-testid="storefront-overview"]'), 10_000);
            break;
          }

          case "STOREFRONT_SWITCH_TABS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/storefront");
            await page.waitVisible(By.css('[data-testid="storefront-overview"]'), 10_000);
            for (const label of ["Banner", "Khối sản phẩm", "Thanh thông báo", "Bố cục"]) {
              const tab = await page.waitVisible(
                By.xpath(`//*[@data-testid="storefront-overview"]//button[contains(normalize-space(), "${label}")]`),
                8_000
              );
              await tab.click();
              await driver.sleep(300);
            }
            break;
          }

          case "STOREFRONT_SWITCH_SCOPE": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/storefront");
            const selectEl = await page.waitVisible(By.css('[data-testid="storefront-scope"]'), 10_000);
            const opts = await selectEl.findElements(By.css("option"));
            assert.ok(opts.length >= 2, "Cần ít nhất Toàn chuỗi + 1 chi nhánh trong dropdown phạm vi");
            await opts[1].click();
            await driver.sleep(400);
            const body = await page.getBodyText();
            assert.ok(body.includes("Chỉ khách của"), "Tiêu đề phụ phải cập nhật sang phạm vi chi nhánh");
            break;
          }

          case "STOREFRONT_MANAGER_LOCKED": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/storefront");
            await page.waitVisible(By.css('[data-testid="storefront-overview"]'), 10_000);
            const scopeSelects = await driver.findElements(By.css('[data-testid="storefront-scope"]'));
            assert.equal(scopeSelects.length, 0, "BRANCH_MANAGER không được thấy select Toàn chuỗi");
            break;
          }

          case "STOREFRONT_STAFF_DENY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/storefront");
            await page.waitUrlIncludes("/unauthorized", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/unauthorized"));
            break;
          }

          case "SETTINGS_LOAD": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/settings");
            await page.waitVisible(By.id("storeName"), 10_000);
            await switchSettingsTab(page, "Giao hàng");
            await page.waitVisible(By.id("baseShippingFee"), 8_000);
            await switchSettingsTab(page, "Thanh toán");
            await page.waitVisible(By.id("paymentTimeoutMinutes"), 8_000);
            break;
          }

          case "SETTINGS_RBAC_MANAGER": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/settings");
            await page.waitUrlIncludes("/unauthorized", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/unauthorized"));
            break;
          }

          case "SETTINGS_EMPTY_NAME": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/settings");
            await page.waitVisible(By.id("storeName"), 10_000);
            await page.replaceInput(By.id("storeName"), "");
            await submitSettings(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="storeName"]'))).getText();
            assert.ok(text.includes("Vui lòng nhập tên chuỗi cửa hàng"), `Nhận được: ${text}`);
            break;
          }

          case "SETTINGS_INVALID_EMAIL": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/settings");
            await clearAndType(await page.waitVisible(By.id("supportEmail"), 10_000), tc.input);
            await submitSettings(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="supportEmail"]'))).getText();
            assert.ok(text.includes("Email không hợp lệ"), `Nhận được: ${text}`);
            break;
          }

          case "SETTINGS_INVALID_HOTLINE": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/settings");
            await clearAndType(await page.waitVisible(By.id("hotline"), 10_000), tc.input);
            await submitSettings(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="hotline"]'))).getText();
            assert.ok(text.includes("từ 6 đến 30 ký tự"), `Nhận được: ${text}`);
            break;
          }

          case "SETTINGS_SHIPPING_OVER_MAX": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/settings");
            await page.waitVisible(By.id("storeName"), 10_000);
            await switchSettingsTab(page, "Giao hàng");
            await clearAndType(await page.waitVisible(By.id("baseShippingFee"), 8_000), tc.input);
            await submitSettings(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="baseShippingFee"]'))).getText();
            assert.ok(text.includes("tối đa 1.000.000đ"), `Nhận được: ${text}`);
            break;
          }

          case "SETTINGS_TIMEOUT_TOO_LOW":
          case "SETTINGS_TIMEOUT_TOO_HIGH": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/settings");
            await page.waitVisible(By.id("storeName"), 10_000);
            await switchSettingsTab(page, "Thanh toán");
            await page.waitVisible(By.id("paymentTimeoutMinutes"), 8_000);
            await page.replaceInput(By.id("paymentTimeoutMinutes"), tc.input);
            await submitSettings(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="paymentTimeoutMinutes"]'))).getText();
            assert.ok(text.includes("Từ 5 đến 1440 phút"), `Nhận được: ${text}`);
            break;
          }

          case "SETTINGS_NO_PAYMENT_METHOD": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/settings");
            await page.waitVisible(By.id("storeName"), 10_000);
            await switchSettingsTab(page, "Thanh toán");
            const checkboxes = await driver.findElements(By.css('[data-field="paymentMethods"] input[type="checkbox"]'));
            for (const cb of checkboxes) {
              if (await cb.isSelected()) await cb.click();
            }
            await submitSettings(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="paymentMethods"]'))).getText();
            assert.ok(text.includes("Phải bật ít nhất một phương thức thanh toán"), `Nhận được: ${text}`);
            break;
          }

          case "SETTINGS_SAVE_AND_RESTORE": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/settings");
            const nameInput = await page.waitVisible(By.id("storeName"), 10_000);
            const origName = (await nameInput.getAttribute("value")) ?? "";
            try {
              await clearAndType(nameInput, `${origName} QA`);
              await submitSettings(page);
              await driver.wait(async () => (await page.getBodyText()).includes("Đã lưu"), 10_000);
            } finally {
              await clearAndType(await page.waitVisible(By.id("storeName"), 10_000), origName);
              await submitSettings(page);
              await driver.wait(async () => (await page.getBodyText()).includes("Đã lưu"), 10_000);
            }
            break;
          }

          case "STOREFRONT_VIEW_PUBLIC_LINK": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/storefront");
            const link = await page.waitVisible(
              By.xpath('//a[contains(normalize-space(), "Xem trang khách")]'),
              10_000
            );
            const href = (await link.getAttribute("href")) ?? "";
            assert.ok(href.endsWith("/") || href.includes(SELENIUM_CONFIG.baseUrl), `Href không hợp lệ: ${href}`);
            break;
          }

          default:
            assert.fail(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_storefront_settings_${tc.id}`);
        throw err;
      }
    });
  }
});
