/**
 * Selenium E2E Test Suite — Tổng quan Quản lý Chi nhánh (/admin/branches)
 *
 * Nguồn Test Case: TestCase_AdminBranchesOverview.xlsx (15 TCs)
 * Kiến trúc: Page Object Model (AdminListPage + AuthPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- admin-branches-overview
 *   npm run test:selenium:headless -- admin-branches-overview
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
const EXCEL_PATH = path.resolve(__dirname, "TestCase_AdminBranchesOverview.xlsx");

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

describe(`Tổng quan Quản lý Chi nhánh (/admin/branches) — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let listPage: AdminListPage;
  let auth: AuthPage;

  async function openAsAdmin(): Promise<void> {
    await auth.ensureRole("ADMIN");
    await listPage.goto("/admin/branches");
    await listPage.waitLoaded("Quản lý chi nhánh");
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
            await listPage.goto("/admin/branches");
            await listPage.waitUrlIncludes("/login");
            break;
          }

          case "RBAC_CUSTOMER": {
            await auth.ensureRole("CUSTOMER");
            await listPage.goto("/admin/branches");
            await listPage.waitUrlIncludes("/unauthorized");
            break;
          }

          case "RBAC_STAFF": {
            await auth.ensureRole("STAFF");
            await listPage.goto("/admin/branches");
            await listPage.waitUrlIncludes("/unauthorized");
            break;
          }

          case "RBAC_MANAGER": {
            await auth.ensureRole("BRANCH_MANAGER");
            await listPage.goto("/admin/branches");
            await listPage.waitUrlIncludes("/unauthorized");
            break;
          }

          case "LOAD_KPI_CARDS": {
            await openAsAdmin();
            await listPage.waitVisible(By.xpath('//button[contains(normalize-space(.), "Thêm chi nhánh")]'));
            const body = await listPage.getBodyText();
            for (const label of ["Tổng chi nhánh", "Đang hoạt động", "Tạm ngưng"]) {
              assert.ok(body.includes(label), `Thiếu thẻ KPI "${label}" trên trang tổng quan chi nhánh`);
            }
            break;
          }

          case "FILTER_STATUS_TABS": {
            await openAsAdmin();
            for (const tab of ["Đang hoạt động", "Tạm ngưng", "Tất cả"]) {
              await listPage.selectTab("Lọc chi nhánh theo trạng thái", tab);
            }
            break;
          }

          case "FILTER_COORDS": {
            await openAsAdmin();
            await listPage.selectFilterOption("Lọc theo tọa độ", "Đã gắn tọa độ");
            await listPage.selectFilterOption("Lọc theo tọa độ", "Chưa có tọa độ");
            await listPage.selectFilterOption("Lọc theo tọa độ", "Mọi tọa độ");
            break;
          }

          case "SORT_BRANCHES": {
            await openAsAdmin();
            await listPage.selectFilterOption("Sắp xếp chi nhánh", "Tên Z");
            await listPage.selectFilterOption("Sắp xếp chi nhánh", "Tên A");
            break;
          }

          case "SEARCH_VALID": {
            await openAsAdmin();
            await listPage.search(tc.input || "CSM");
            assert.ok((await listPage.getRowCount()) > 0, "Tìm kiếm chi nhánh 'CSM' phải có kết quả");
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
            await listPage.search("TEST_RESET_BRANCH");
            await listPage.selectTab("Lọc chi nhánh theo trạng thái", "Tạm ngưng");
            await listPage.click(By.css('button[aria-label="Đặt lại bộ lọc"]'));
            const allTab = await listPage.waitVisible(
              By.xpath('//*[@role="tablist" and @aria-label="Lọc chi nhánh theo trạng thái"]//button[@role="tab" and normalize-space(.)="Tất cả"]')
            );
            assert.equal(await allTab.getAttribute("aria-selected"), "true");
            break;
          }

          case "ROW_ACTIONS_MENU": {
            await openAsAdmin();
            const opened = await listPage.openFirstRowMenu();
            assert.ok(opened, "Phải có ít nhất 1 chi nhánh để mở RowActionsMenu");
            const menu = await listPage.waitVisible(By.css('[role="menu"]'));
            const text = await menu.getText();
            assert.ok(text.includes("Xem chi tiết") && text.includes("Chỉnh sửa") && text.includes("Sao chép ID"));
            break;
          }

          case "COPY_BRANCH_ID": {
            await openAsAdmin();
            await listPage.openRowAction(0, "Sao chép ID");
            await listPage.waitBodyContains("Đã sao chép ID chi nhánh", 8_000);
            break;
          }

          case "NAV_CREATE_NEW": {
            await openAsAdmin();
            await listPage.click(By.xpath('//button[contains(normalize-space(.), "Thêm chi nhánh")]'));
            await listPage.waitUrlIncludes("/admin/branches/new");
            break;
          }

          case "NAV_VIEW_DETAIL": {
            await openAsAdmin();
            await listPage.openRowAction(0, "Xem chi tiết");
            await listPage.waitUrlIncludes("/admin/branches/");
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin-branches-overview_${tc.id}`);
        throw err;
      }
    });
  }
});
