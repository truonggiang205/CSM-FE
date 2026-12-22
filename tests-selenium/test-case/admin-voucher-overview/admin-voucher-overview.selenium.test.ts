/**
 * Selenium E2E Test Suite — Tổng quan Quản lý Voucher (/admin/vouchers)
 *
 * Nguồn Test Case: TestCase_AdminVoucherOverview.xlsx (16 TCs)
 * Kiến trúc: Page Object Model (AdminListPage + AuthPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- admin-voucher-overview
 *   npm run test:selenium:headless -- admin-voucher-overview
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
const EXCEL_PATH = path.resolve(__dirname, "TestCase_AdminVoucherOverview.xlsx");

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

describe(`Tổng quan Quản lý Voucher (/admin/vouchers) — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let listPage: AdminListPage;
  let auth: AuthPage;

  async function openAsAdmin(): Promise<void> {
    await auth.ensureRole("ADMIN");
    await listPage.goto("/admin/vouchers");
    await listPage.waitLoaded("Quản lý voucher");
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
            await listPage.goto("/admin/vouchers");
            await listPage.waitUrlIncludes("/login", "Guest phải bị chuyển hướng về /login");
            break;
          }

          case "RBAC_CUSTOMER": {
            await auth.ensureRole("CUSTOMER");
            await listPage.goto("/admin/vouchers");
            await listPage.waitUrlIncludes("/unauthorized", "Customer phải bị chặn quyền");
            break;
          }

          case "RBAC_STAFF": {
            await auth.ensureRole("STAFF");
            await listPage.goto("/admin/vouchers");
            await listPage.waitUrlIncludes("/unauthorized", "Staff phải bị chặn quyền");
            break;
          }

          case "RBAC_MANAGER": {
            await auth.ensureRole("BRANCH_MANAGER");
            await listPage.goto("/admin/vouchers");
            await listPage.waitUrlIncludes("/unauthorized", "Manager phải bị chặn quyền");
            break;
          }

          case "LOAD_KPI_CARDS": {
            await openAsAdmin();
            await listPage.waitVisible(By.xpath('//button[contains(normalize-space(.), "Tạo voucher")]'));
            const body = await listPage.getBodyText();
            for (const label of ["Tổng voucher", "Đang diễn ra", "Sắp diễn ra", "Tạm ngưng", "Hết lượt", "Đã kết thúc"]) {
              assert.ok(body.includes(label), `Thiếu thẻ KPI "${label}" trên trang tổng quan voucher`);
            }
            break;
          }

          case "FILTER_TABS_ACTIVE_UPCOMING": {
            await openAsAdmin();
            await listPage.selectTab("Lọc voucher theo trạng thái", "Đang diễn ra");
            await listPage.selectTab("Lọc voucher theo trạng thái", "Sắp diễn ra");
            break;
          }

          case "FILTER_TABS_OTHER_AND_ALL": {
            await openAsAdmin();
            for (const tab of ["Tạm ngưng", "Hết lượt", "Đã kết thúc", "Tất cả"]) {
              await listPage.selectTab("Lọc voucher theo trạng thái", tab);
            }
            break;
          }

          case "FILTER_DISCOUNT_TYPE": {
            await openAsAdmin();
            await listPage.selectFilterOption("Lọc theo loại giảm", "Giảm tiền");
            await listPage.selectFilterOption("Lọc theo loại giảm", "Giảm %");
            await listPage.selectFilterOption("Lọc theo loại giảm", "Mọi loại giảm");
            break;
          }

          case "SORT_VOUCHERS": {
            await openAsAdmin();
            await listPage.selectFilterOption("Sắp xếp voucher", "Lượt dùng nhiều nhất");
            await listPage.selectFilterOption("Sắp xếp voucher", "Sắp hết hạn");
            break;
          }

          case "SEARCH_VALID": {
            await openAsAdmin();
            const codeCells = await driver.findElements(By.css("table tbody tr td:first-child"));
            if (codeCells.length > 0) {
              const firstText = (await codeCells[0].getText()).trim().split(/\s+/)[0] || "";
              if (firstText.length >= 2) {
                await listPage.search(firstText);
                const rows = await listPage.getRowCount();
                assert.ok(rows > 0, `Tìm kiếm mã "${firstText}" phải trả về ít nhất 1 dòng`);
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
            await listPage.search("TEST_RESET_VOUCHER");
            await listPage.selectTab("Lọc voucher theo trạng thái", "Đang diễn ra");
            await listPage.click(By.css('button[aria-label="Đặt lại bộ lọc"]'));
            const allTab = await listPage.waitVisible(
              By.xpath('//*[@role="tablist" and @aria-label="Lọc voucher theo trạng thái"]//button[@role="tab" and normalize-space(.)="Tất cả"]')
            );
            assert.equal(await allTab.getAttribute("aria-selected"), "true", "Tab phải đặt lại về Tất cả");
            break;
          }

          case "ROW_ACTIONS_MENU": {
            await openAsAdmin();
            const opened = await listPage.openFirstRowMenu();
            if (opened) {
              const menu = await listPage.waitVisible(By.css('[role="menu"]'));
              const text = await menu.getText();
              assert.ok(text.includes("Xem chi tiết") || text.includes("Chỉnh sửa"), "Menu dòng phải có mục thao tác");
            }
            break;
          }

          case "NAV_CREATE_NEW": {
            await openAsAdmin();
            await listPage.click(By.xpath('//button[contains(normalize-space(.), "Tạo voucher")]'));
            await listPage.waitUrlIncludes("/admin/vouchers/new");
            break;
          }

          case "NAV_VIEW_DETAIL": {
            await openAsAdmin();
            const opened = await listPage.openFirstRowMenu();
            if (opened) {
              await listPage.clickMenuItem("Xem chi tiết");
              await listPage.waitUrlIncludes("/admin/vouchers/");
              const url = await listPage.getCurrentUrl();
              assert.ok(/\/admin\/vouchers\/[^/?]+/.test(url), `URL chi tiết không hợp lệ: ${url}`);
            }
            break;
          }

          case "VERIFY_TABLE_HEADERS": {
            await openAsAdmin();
            const theadText = await (await listPage.waitVisible(By.css("table thead"))).getText();
            assert.ok(theadText.length > 10, "Bảng voucher phải hiển thị đầy đủ tiêu đề cột");
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin-voucher-overview_${tc.id}`);
        throw err;
      }
    });
  }
});
