/**
 * Selenium E2E Test Suite — Tổng quan Cảnh báo Sắp hết / Hết hàng (/admin/inventory/alerts)
 *
 * Nguồn Test Case: TestCase_AdminLowStockOverview.xlsx (14 TCs)
 * Kiến trúc: Page Object Model (AdminListPage + AuthPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- admin-low-stock-overview
 *   npm run test:selenium:headless -- admin-low-stock-overview
 */
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { captureFailureScreenshot, createChromeDriver } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { AdminListPage } from "../../pages/AdminListPage";
import { AuthPage } from "../../pages/AuthPage";

interface OverviewTC {
  id: string;
  name: string;
  role: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(__dirname, "TestCase_AdminLowStockOverview.xlsx");

async function loadTestCases(): Promise<OverviewTC[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((r) => String(r["Mã TC"] ?? "").trim().startsWith("TC_"))
    .map((r) => ({
      id: String(r["Mã TC"] ?? "").trim(),
      name: String(r["Tên Test Case"] ?? "").trim(),
      role: String(r["Vai trò"] ?? "ADMIN").trim(),
      action: String(r["Hành động (Action)"] ?? "").trim(),
      input: String(r["Dữ liệu đầu vào"] ?? ""),
      type: String(r["Loại dữ liệu"] ?? "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: String(r["Kết quả mong đợi"] ?? "").trim(),
    }));
}

const TEST_CASES = await loadTestCases();

describe(`Tổng quan Cảnh báo Tồn kho (/admin/inventory/alerts) — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let listPage: AdminListPage;
  let auth: AuthPage;

  async function openAs(role: "ADMIN" | "BRANCH_MANAGER" | "STAFF" = "ADMIN"): Promise<void> {
    await auth.ensureRole(role);
    await listPage.goto("/admin/inventory/alerts");
    await listPage.waitLoaded("Cảnh báo sắp hết");
  }

  before(async () => {
    assert.ok(TEST_CASES.length > 0, `Không đọc được test case từ ${EXCEL_PATH}`);
    driver = await createChromeDriver();
    listPage = new AdminListPage(driver);
    auth = new AuthPage(driver);
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  for (const tc of TEST_CASES) {
    it(`${tc.id} [${tc.type}] - ${tc.name}`, async () => {
      try {
        switch (tc.action) {
          case "RBAC_GUEST": {
            await auth.ensureGuest();
            await listPage.goto("/admin/inventory/alerts");
            await listPage.waitUrlIncludes("/login");
            break;
          }

          case "RBAC_CUSTOMER": {
            await auth.ensureRole("CUSTOMER");
            await listPage.goto("/admin/inventory/alerts");
            await listPage.waitUrlIncludes("/unauthorized");
            break;
          }

          case "LOAD_KPI_CARDS": {
            await openAs("ADMIN");
            const body = await listPage.getBodyText();
            for (const label of ["Tổng mặt hàng cảnh báo", "Đã hết hàng", "Sắp hết hàng"]) {
              assert.ok(body.includes(label), `Thiếu thẻ KPI "${label}" trên trang cảnh báo tồn kho`);
            }
            break;
          }

          case "RBAC_MANAGER_SCOPED": {
            await openAs("BRANCH_MANAGER");
            const branchDropdown = await driver.findElements(
              By.css('button[aria-label="Lọc theo chi nhánh"]')
            );
            assert.equal(
              branchDropdown.length,
              0,
              "Manager bị khóa phạm vi chi nhánh, không được thấy dropdown Lọc theo chi nhánh"
            );
            break;
          }

          case "RBAC_STAFF_NO_RESTOCK": {
            await openAs("STAFF");
            const theadText = await (await listPage.waitVisible(By.css("table thead"))).getText();
            assert.ok(
              !theadText.includes("Thao tác"),
              "Staff không được thấy cột Thao tác nhập kho"
            );
            break;
          }

          case "FILTER_BRANCH": {
            await openAs("ADMIN");
            await listPage.click(By.css('button[aria-label="Lọc theo chi nhánh"]'));
            const options = await driver.findElements(By.css('[role="option"]'));
            assert.ok(options.length >= 2, "Phải có ít nhất tùy chọn Tất cả và 1 chi nhánh");
            await options[1].click();
            await driver.sleep(300);
            await listPage.selectFilterOption("Lọc theo chi nhánh", "Tất cả chi nhánh");
            break;
          }

          case "FILTER_OUT_OF_STOCK": {
            await openAs("ADMIN");
            const btn = await listPage.waitVisible(
              By.xpath('//*[@role="group" and @aria-label="Lọc theo mức tồn kho"]//button[normalize-space(.)="Hết hàng"]')
            );
            await btn.click();
            assert.equal(await btn.getAttribute("aria-pressed"), "true");
            break;
          }

          case "FILTER_LOW_AND_ALL": {
            await openAs("ADMIN");
            for (const label of ["Sắp hết", "Tất cả"]) {
              const btn = await listPage.waitVisible(
                By.xpath(`//*[@role="group" and @aria-label="Lọc theo mức tồn kho"]//button[normalize-space(.)="${label}"]`)
              );
              await btn.click();
              assert.equal(await btn.getAttribute("aria-pressed"), "true");
            }
            break;
          }

          case "SEARCH_EMPTY": {
            await openAs("ADMIN");
            await listPage.search(tc.input);
            await listPage.waitBodyContains("Không có mặt hàng nào cần cảnh báo", 8_000);
            break;
          }

          case "SEARCH_VALID": {
            await openAs("ADMIN");
            const firstCells = await driver.findElements(By.css("table tbody tr td:first-child p"));
            if (firstCells.length > 0) {
              const keyword = (await firstCells[0].getText()).trim().slice(0, 10).trim();
              if (keyword.length >= 2) {
                await listPage.search(keyword);
                assert.ok((await listPage.getRowCount()) > 0);
              }
            }
            await listPage.search("");
            break;
          }

          case "REFRESH_DATA": {
            await openAs("ADMIN");
            const refreshBtns = await driver.findElements(
              By.xpath('//button[contains(normalize-space(.), "Làm mới") or contains(@aria-label, "Làm mới")]')
            );
            assert.ok(refreshBtns.length > 0, "Phải có nút Làm mới");
            await refreshBtns[0].click();
            await listPage.waitNoSkeleton("table .animate-pulse:not(span)");
            break;
          }

          case "NAV_BACK_INVENTORY": {
            await openAs("ADMIN");
            await listPage.click(By.css('button[aria-label="Quay lại quản lý tồn kho"]'));
            await listPage.waitUrlIncludes("/admin/inventory");
            const url = await listPage.getCurrentUrl();
            assert.ok(!url.includes("/alerts"), "Phải quay về /admin/inventory");
            break;
          }

          case "VERIFY_BRANCH_COLUMN": {
            await openAs("ADMIN");
            const theadText = await (await listPage.waitVisible(By.css("table thead"))).getText();
            assert.ok(theadText.includes("Chi nhánh"), "Phải hiển thị cột Chi nhánh khi xem toàn chuỗi");
            break;
          }

          case "VERIFY_TABLE_HEADERS": {
            await openAs("ADMIN");
            const theadText = await (await listPage.waitVisible(By.css("table thead"))).getText();
            for (const col of ["Sản phẩm", "Mã sản phẩm", "Tổng tồn", "Đang giữ chỗ", "Khả dụng", "Trạng thái"]) {
              assert.ok(theadText.includes(col), `Thiếu cột "${col}" trong bảng cảnh báo tồn kho`);
            }
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin-low-stock-overview_${tc.id}`);
        throw err;
      }
    });
  }
});
