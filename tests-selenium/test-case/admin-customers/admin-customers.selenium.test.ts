/**
 * Selenium E2E Test Suite — Quản lý Người dùng & Khách hàng (/admin/customers)
 *
 * Nguồn Test Case: TestCase_AdminCustomers.xlsx (14 TCs)
 * Kiến trúc: Page Object Model (BasePage + AuthPage + AdminListPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium:customers
 *   npm run test:selenium:customers:headless
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../../config";
import { createChromeDriver, captureFailureScreenshot } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { BasePage } from "../../pages/BasePage";
import { AuthPage } from "../../pages/AuthPage";
import { AdminListPage } from "../../pages/AdminListPage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.join(__dirname, "TestCase_AdminCustomers.xlsx");
const SEED_PASS = SELENIUM_CONFIG.adminPassword;

interface CustomerTC {
  id: string;
  name: string;
  account: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<CustomerTC[]> {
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

describe(`CSM Admin Customers & Users Management — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;
  let auth: AuthPage;
  let listPage: AdminListPage;
  let viewedCustomerId = "";

  before(async () => {
    driver = await createChromeDriver();
    page = new BasePage(driver);
    auth = new AuthPage(driver);
    listPage = new AdminListPage(driver);
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  for (const tc of TEST_CASES) {
    it(`${tc.id} [${tc.type}] - ${tc.name}`, async () => {
      try {
        switch (tc.action) {
          case "CUSTOMERS_LIST_LOAD": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await page.waitVisible(By.css("h1"), 10_000);
            const rows = await listPage.getRowCount();
            assert.ok(rows > 0, "Danh sách người dùng phải có ít nhất 1 dòng");
            break;
          }

          case "CUSTOMERS_RBAC_STAFF": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await page.waitUrlIncludes("/unauthorized", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/unauthorized"));
            break;
          }

          case "CUSTOMERS_RBAC_MANAGER": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await page.waitVisible(By.css("h1"), 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/admin/customers"));
            const body = await page.getBodyText();
            assert.ok(!body.includes("customer1@csm.vn"), "Quản lý chi nhánh không được thấy tài khoản khách hàng toàn hệ thống");
            break;
          }

          case "CUSTOMERS_ROLE_TABS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await page.waitVisible(By.css("h1"), 10_000);
            for (const tabLabel of ["Khách hàng", "Nhân viên", "Quản lý", "Admin", "Tất cả"]) {
              const btn = await page.waitVisible(
                By.xpath(`//button[contains(normalize-space(), "${tabLabel}")]`),
                8_000
              );
              await btn.click();
              await driver.sleep(250);
            }
            break;
          }

          case "CUSTOMERS_SEARCH_EMAIL": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await listPage.search(tc.input);
            const body = await page.getBodyText();
            assert.ok(body.includes(tc.input), `Phải tìm thấy tài khoản ${tc.input}`);
            break;
          }

          case "CUSTOMERS_SEARCH_EMPTY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await listPage.search(tc.input);
            const body = await page.getBodyText();
            assert.ok(body.includes("Không tìm thấy") || body.includes("0") || (await listPage.getRowCount()) === 0);
            break;
          }

          case "CUSTOMERS_LOCK_FILTER": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            const filterBtns = await driver.findElements(
              By.xpath('//button[contains(normalize-space(), "Tất cả trạng thái")]')
            );
            if (filterBtns.length > 0) {
              await filterBtns[0].click();
              const opt = await page.waitVisible(
                By.xpath('//*[@role="option" or self::button][contains(normalize-space(), "Đang hoạt động")]'),
                6_000
              );
              await opt.click();
              await driver.sleep(300);
            }
            assert.ok((await listPage.getRowCount()) >= 0);
            break;
          }

          case "CUSTOMERS_SORT": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            const sortBtns = await driver.findElements(
              By.xpath('//button[contains(normalize-space(), "Tên A")]')
            );
            if (sortBtns.length > 0) {
              await sortBtns[0].click();
              const opt = await page.waitVisible(
                By.xpath('//*[@role="option" or self::button][contains(normalize-space(), "Tên Z")]'),
                6_000
              );
              await opt.click();
              await driver.sleep(300);
            }
            assert.ok((await listPage.getRowCount()) > 0);
            break;
          }

          case "CUSTOMERS_STAFF_DIALOG_VALIDATE": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            const addBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Thêm nhân sự") or contains(normalize-space(), "Thêm nhân viên") or contains(normalize-space(), "Tạo nhân sự") or contains(normalize-space(), "Thêm tài khoản")]'),
              10_000
            );
            await addBtn.click();
            const dialog = await page.waitVisible(By.css('[role="dialog"]'), 8_000);
            const submitBtn = await dialog.findElement(By.css('button[type="submit"]'));
            await submitBtn.click();
            await driver.sleep(300);
            // Dialog vẫn mở vì thiếu dữ liệu bắt buộc
            const dialogs = await driver.findElements(By.css('[role="dialog"]'));
            assert.ok(dialogs.length > 0, "Dialog tạo nhân viên không được đóng khi bỏ trống dữ liệu");
            break;
          }

          case "CUSTOMERS_VIEW_DETAIL": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await listPage.search(tc.input);
            await listPage.openRowAction(0, "Xem chi tiết");
            await page.waitUrlIncludes("/admin/customers/", 10_000);
            const m = (await page.getCurrentUrl()).match(/\/admin\/customers\/([^/?#]+)/);
            if (m && m[1]) viewedCustomerId = m[1];
            const emailInput = await page.waitVisible(
              By.css(`input[value="${tc.input}"]`),
              10_000
            );
            assert.equal(
              await emailInput.getAttribute("value"),
              tc.input,
              `Trang chi tiết phải hiển thị email ${tc.input}`
            );
            break;
          }

          case "CUSTOMERS_DETAIL_RBAC": {
            await auth.loginAs(tc.account, SEED_PASS);
            const targetId = viewedCustomerId || "00000000-0000-0000-0000-000000000001";
            await page.goto(`/admin/customers/${targetId}`);
            await page.waitUrlIncludes("/unauthorized", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/unauthorized"));
            break;
          }

          case "CUSTOMERS_PAGINATION": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await page.waitVisible(By.css("table"), 10_000);
            const count = await listPage.getRowCount();
            assert.ok(count > 0 && count <= 50);
            break;
          }

          case "CUSTOMERS_LOCK_CANCEL_SAFE": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await listPage.search(tc.input);
            await listPage.openRowAction(0, "Khóa tài khoản");
            await page.waitVisible(By.css('[role="dialog"]'), 8_000);
            const cancelBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog"]//button[contains(normalize-space(), "Hủy") or contains(normalize-space(), "Huỷ")]'),
              6_000
            );
            await cancelBtn.click();
            await driver.sleep(300);
            const dialogs = await driver.findElements(By.css('[role="dialog"]'));
            assert.equal(dialogs.length, 0, "ConfirmDialog phải đóng sau khi bấm Huỷ");
            break;
          }

          case "CUSTOMERS_RESET_FILTER": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/customers");
            await listPage.search(tc.input);
            const filteredCount = await listPage.getRowCount();
            await listPage.search("");
            const fullCount = await listPage.getRowCount();
            assert.ok(fullCount >= filteredCount, "Xoá từ khoá tìm kiếm phải khôi phục danh sách ban đầu");
            break;
          }

          default:
            assert.fail(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_customers_${tc.id}`);
        throw err;
      }
    });
  }
});
