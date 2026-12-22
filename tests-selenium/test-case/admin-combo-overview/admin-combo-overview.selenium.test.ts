/**
 * Selenium E2E Test Suite — Tổng quan Quản lý Combo (/admin/combos)
 *
 * Nguồn Test Case: TestCase_AdminComboOverview.xlsx (15 TCs)
 * Kiến trúc: Page Object Model (AdminListPage + AuthPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- admin-combo-overview
 *   npm run test:selenium:headless -- admin-combo-overview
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
const EXCEL_PATH = path.resolve(__dirname, "TestCase_AdminComboOverview.xlsx");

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

describe(`Tổng quan Quản lý Combo (/admin/combos) — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let listPage: AdminListPage;
  let auth: AuthPage;

  async function openAsAdmin(): Promise<void> {
    await auth.ensureRole("ADMIN");
    await listPage.goto("/admin/combos");
    await listPage.waitLoaded("Quản lý combo");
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
            await listPage.goto("/admin/combos");
            await listPage.waitUrlIncludes("/login");
            break;
          }

          case "RBAC_CUSTOMER": {
            await auth.ensureRole("CUSTOMER");
            await listPage.goto("/admin/combos");
            await listPage.waitUrlIncludes("/unauthorized");
            break;
          }

          case "RBAC_STAFF": {
            await auth.ensureRole("STAFF");
            await listPage.goto("/admin/combos");
            await listPage.waitUrlIncludes("/unauthorized");
            break;
          }

          case "RBAC_MANAGER": {
            await auth.ensureRole("BRANCH_MANAGER");
            await listPage.goto("/admin/combos");
            await listPage.waitUrlIncludes("/unauthorized");
            break;
          }

          case "LOAD_KPI_CARDS": {
            await openAsAdmin();
            await listPage.waitVisible(By.xpath('//button[contains(normalize-space(.), "Tạo combo")]'));
            const body = await listPage.getBodyText();
            for (const label of ["Tổng combo", "Đang diễn ra", "Sắp diễn ra", "Tạm ngưng", "Hết lượt", "Đã kết thúc"]) {
              assert.ok(body.includes(label), `Thiếu thẻ KPI "${label}" trên trang tổng quan combo`);
            }
            break;
          }

          case "FILTER_TABS_ACTIVE_UPCOMING": {
            await openAsAdmin();
            await listPage.selectTab("Lọc combo theo trạng thái", "Đang diễn ra");
            await listPage.selectTab("Lọc combo theo trạng thái", "Sắp diễn ra");
            break;
          }

          case "FILTER_TABS_OTHER_AND_ALL": {
            await openAsAdmin();
            for (const tab of ["Tạm ngưng", "Hết lượt", "Đã kết thúc", "Tất cả"]) {
              await listPage.selectTab("Lọc combo theo trạng thái", tab);
            }
            break;
          }

          case "SORT_COMBOS": {
            await openAsAdmin();
            await listPage.selectFilterOption("Sắp xếp combo", "Giá cao");
            await listPage.selectFilterOption("Sắp xếp combo", "Đã bán nhiều nhất");
            await listPage.selectFilterOption("Sắp xếp combo", "Giá thấp");
            break;
          }

          case "SEARCH_VALID": {
            await openAsAdmin();
            const cells = await driver.findElements(By.css("table tbody tr td:first-child"));
            if (cells.length > 0) {
              const keyword = (await cells[0].getText()).trim().split("\n")[0].slice(0, 12).trim();
              if (keyword.length >= 2) {
                await listPage.search(keyword);
                assert.ok((await listPage.getRowCount()) > 0, `Tìm kiếm "${keyword}" phải có kết quả`);
              }
            }
            await listPage.search("");
            break;
          }

          case "SEARCH_EMPTY": {
            await openAsAdmin();
            await listPage.search(tc.input);
            await listPage.waitVisible(By.xpath('//button[contains(normalize-space(.), "Xóa bộ lọc")]'));
            break;
          }

          case "RESET_FILTERS": {
            await openAsAdmin();
            await listPage.search("TEST_RESET_COMBO");
            await listPage.selectTab("Lọc combo theo trạng thái", "Đang diễn ra");
            await listPage.click(By.css('button[aria-label="Đặt lại bộ lọc"]'));
            const allTab = await listPage.waitVisible(
              By.xpath('//*[@role="tablist" and @aria-label="Lọc combo theo trạng thái"]//button[@role="tab" and normalize-space(.)="Tất cả"]')
            );
            assert.equal(await allTab.getAttribute("aria-selected"), "true");
            break;
          }

          case "ROW_ACTIONS_MENU": {
            await openAsAdmin();
            const opened = await listPage.openFirstRowMenu();
            if (opened) {
              const menu = await listPage.waitVisible(By.css('[role="menu"]'));
              const text = await menu.getText();
              assert.ok(text.includes("Xem chi tiết") || text.includes("Chỉnh sửa"));
            }
            break;
          }

          case "NAV_CREATE_NEW": {
            await openAsAdmin();
            await listPage.click(By.xpath('//button[contains(normalize-space(.), "Tạo combo")]'));
            await listPage.waitUrlIncludes("/admin/combos/new");
            break;
          }

          case "NAV_VIEW_DETAIL": {
            await openAsAdmin();
            const opened = await listPage.openFirstRowMenu();
            if (opened) {
              await listPage.clickMenuItem("Xem chi tiết");
              await listPage.waitUrlIncludes("/admin/combos/");
            }
            break;
          }

          case "CLEAR_SEARCH_BTN": {
            await openAsAdmin();
            await listPage.search(tc.input || "combo");
            await listPage.click(By.css('button[title="Xóa tìm kiếm"]'));
            const input = await listPage.waitVisible(By.css('input[aria-label="Tìm combo"]'));
            assert.equal(await input.getAttribute("value"), "", "Ô tìm kiếm phải trống sau khi bấm Xóa tìm kiếm");
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin-combo-overview_${tc.id}`);
        throw err;
      }
    });
  }
});
