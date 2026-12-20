import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../../config";
import {
  captureFailureScreenshot,
  clearAndType,
  createChromeDriver,
  openPath,
  waitForVisible,
} from "../../driver";
import { readExcelObjects } from "../../excelReader";

interface FlashSaleOverviewTestCase {
  id: string;
  name: string;
  email: string;
  password: string;
  action: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_AdminFlashSaleOverview.xlsx");

async function resetBrowserSession(driver: WebDriver): Promise<void> {
  await driver.manage().deleteAllCookies();
  await driver.executeScript(`
    try { window.localStorage.clear(); } catch {}
    try { window.sessionStorage.clear(); } catch {}
  `);
}

async function loginAs(
  driver: WebDriver,
  email: string,
  password: string
): Promise<void> {
  await openPath(driver, "/login");
  await resetBrowserSession(driver);
  await openPath(driver, "/login");

  const emailInput = await waitForVisible(driver, By.id("login-email"));
  const passInput = await waitForVisible(driver, By.id("login-password"));
  await clearAndType(emailInput, email);
  await clearAndType(passInput, password);

  const submitBtn = await waitForVisible(
    driver,
    By.css('form:has(#login-email) button[type="submit"]')
  );
  await submitBtn.click();

  await driver.wait(async () => {
    const url = await driver.getCurrentUrl();
    return !url.includes("/login");
  }, SELENIUM_CONFIG.timeoutMs, `Đăng nhập thất bại cho tài khoản ${email}`);
}

async function waitForFlashSalesLoaded(driver: WebDriver): Promise<void> {
  await waitForVisible(
    driver,
    By.xpath('//h1[contains(normalize-space(.), "Quản lý giờ vàng")]')
  );
  await driver.wait(async () => {
    const skeletons = await driver.findElements(By.css("table .animate-pulse"));
    return skeletons.length === 0;
  }, SELENIUM_CONFIG.timeoutMs, "Danh sách Giờ vàng tải quá thời gian chờ");
}

async function loadTestCases(): Promise<FlashSaleOverviewTestCase[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((row) => (row["Mã TC"] || "").trim())
    .map((row) => ({
      id: (row["Mã TC"] || "").trim(),
      name: (row["Tên Test Case"] || row["Mã TC"] || "").trim(),
      email: (row["Tài khoản"] || "").trim(),
      password: row["Mật khẩu"] || "",
      action: (row["Hành động / Đầu vào"] || "").trim(),
      dataType:
        (row["Loại dữ liệu"] || "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: (row["Kết quả mong đợi"] || "").trim(),
    }));
}

const testCases = await loadTestCases();

describe("Tổng quan quản lý Giờ vàng (/admin/flash-sales) (Data-Driven từ TestCase_AdminFlashSaleOverview.xlsx)", () => {
  let driver: WebDriver;
  let currentLoggedEmail = "";

  async function ensureOnFlashSales(
    email: string,
    password: string,
    route = "/admin/flash-sales"
  ): Promise<void> {
    if (currentLoggedEmail !== email) {
      await loginAs(driver, email, password);
      currentLoggedEmail = email;
    }
    await openPath(driver, route);
  }

  before(async () => {
    assert.ok(
      testCases.length > 0,
      `Không đọc được test case nào từ ${EXCEL_PATH}`
    );
    driver = await createChromeDriver();
  });

  after(async () => {
    if (driver) {
      await driver.quit();
    }
  });

  for (const tc of testCases) {
    it(`${tc.id} [${tc.dataType}] - ${tc.name}`, async () => {
      try {
        if (tc.action === "ACCESS_BLOCKED_CUSTOMER") {
          await ensureOnFlashSales(tc.email, tc.password);
          await driver.wait(async () => {
            return !(await driver.getCurrentUrl()).includes("/admin/flash-sales");
          }, SELENIUM_CONFIG.timeoutMs, "Khách hàng vẫn truy cập được vào /admin/flash-sales");
          return;
        }

        if (tc.action === "ACCESS_RESTRICTED_MANAGER") {
          await ensureOnFlashSales(tc.email, tc.password);
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Truy cập bị giới hạn") or contains(normalize-space(.), "Quản trị viên")]')
          );
          return;
        }

        await ensureOnFlashSales(tc.email, tc.password);
        await waitForFlashSalesLoaded(driver);

        switch (tc.action) {
          case "ADMIN_LAYOUT": {
            const bodyText = await driver.findElement(By.tagName("body")).getText();
            for (const label of ["Quản lý giờ vàng", "Đang diễn ra", "Sắp diễn ra", "Tạm ngưng", "Đã kết thúc"]) {
              assert.ok(bodyText.includes(label), `Thiếu thành phần "${label}" trên trang Quản lý giờ vàng`);
            }
            await waitForVisible(driver, By.css('input[aria-label="Tìm ca giờ vàng"]'));
            await waitForVisible(driver, By.css('button[aria-label="Lọc theo khoảng ngày áp dụng"]'));
            break;
          }

          case "TAB_ACTIVE":
          case "TAB_UPCOMING":
          case "TAB_PAUSED":
          case "TAB_ENDED":
          case "TAB_ALL": {
            const map: Record<string, string> = {
              TAB_ACTIVE: "Đang diễn ra",
              TAB_UPCOMING: "Sắp diễn ra",
              TAB_PAUSED: "Tạm ngưng",
              TAB_ENDED: "Đã kết thúc",
              TAB_ALL: "Tất cả",
            };
            const label = map[tc.action];
            const tabBtn = await waitForVisible(
              driver,
              By.xpath(`//*[@role="tablist" and @aria-label="Lọc ca theo trạng thái"]//button[@role="tab" and normalize-space(.)="${label}"]`)
            );
            await tabBtn.click();
            assert.equal(await tabBtn.getAttribute("aria-selected"), "true", `Tab "${label}" phải active`);
            break;
          }

          case "SEARCH_VALID": {
            const nameBtns = await driver.findElements(By.css("table tbody tr td:first-child button"));
            if (nameBtns.length === 0) break;
            const firstName = (await nameBtns[0].getText()).trim();
            const keyword = firstName.split(/\s+/).slice(0, 2).join(" ");
            const searchInput = await waitForVisible(driver, By.css('input[aria-label="Tìm ca giờ vàng"]'));
            await clearAndType(searchInput, keyword);
            await driver.wait(async () => {
              const text = await driver.findElement(By.css("table")).getText();
              return text.includes(firstName);
            }, SELENIUM_CONFIG.timeoutMs, `Không thấy ca "${firstName}" khi tìm "${keyword}"`);
            break;
          }

          case "SEARCH_NOT_FOUND": {
            const searchInput = await waitForVisible(driver, By.css('input[aria-label="Tìm ca giờ vàng"]'));
            await clearAndType(searchInput, "CAKHONGTONTAI999");
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không tìm thấy") or contains(normalize-space(.), "Chưa có ca") or contains(normalize-space(.), "Không có ca")]')
            );
            break;
          }

          case "SEARCH_CLEAR": {
            const searchInput = await waitForVisible(driver, By.css('input[aria-label="Tìm ca giờ vàng"]'));
            await clearAndType(searchInput, "test");
            const clearBtn = await waitForVisible(driver, By.css('button[aria-label="Xóa tìm kiếm"]'));
            await clearBtn.click();
            assert.equal(await searchInput.getAttribute("value"), "", "Ô tìm kiếm phải rỗng sau khi bấm ×");
            break;
          }

          case "DATE_PICKER_OPEN": {
            const pickerBtn = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo khoảng ngày áp dụng"]')
            );
            await pickerBtn.click();
            assert.equal(await pickerBtn.getAttribute("aria-expanded"), "true", "Lịch khoảng ngày phải mở");
            await waitForVisible(driver, By.css('button[aria-label="Tháng trước"]'));
            break;
          }

          case "RESET_FILTERS": {
            const searchInput = await waitForVisible(driver, By.css('input[aria-label="Tìm ca giờ vàng"]'));
            await clearAndType(searchInput, "test");
            const resetBtn = await waitForVisible(driver, By.css('button[aria-label="Đặt lại bộ lọc"]'));
            assert.equal(await resetBtn.isEnabled(), true, "Nút Đặt lại phải bật khi có từ khóa");
            await resetBtn.click();
            assert.equal(await searchInput.getAttribute("value"), "", "Ô tìm kiếm phải rỗng sau khi Đặt lại");
            assert.equal(await resetBtn.isEnabled(), false, "Nút Đặt lại phải disabled sau khi xóa bộ lọc");
            break;
          }

          case "EXPAND_COLLAPSE_ITEMS": {
            const expandBtns = await driver.findElements(
              By.css('button[aria-label="Xem danh sách món"]')
            );
            if (expandBtns.length === 0) break;
            await expandBtns[0].click();
            const collapseBtn = await waitForVisible(
              driver,
              By.css('button[aria-label="Thu gọn danh sách món"]')
            );
            await collapseBtn.click();
            break;
          }

          case "OPEN_CREATE_AND_BACK": {
            const createBtn = await waitForVisible(
              driver,
              By.xpath('//button[contains(normalize-space(.), "Tạo ca") or contains(normalize-space(.), "Thêm ca")]')
            );
            await createBtn.click();
            await driver.wait(async () => {
              return (await driver.getCurrentUrl()).includes("/admin/flash-sales/new");
            }, SELENIUM_CONFIG.timeoutMs, "Không chuyển sang /admin/flash-sales/new");

            const backBtn = await waitForVisible(driver, By.css('button[aria-label^="Quay lại"]'));
            await backBtn.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.includes("/admin/flash-sales") && !url.includes("/new");
            }, SELENIUM_CONFIG.timeoutMs, "Không quay về /admin/flash-sales");
            break;
          }

          case "CLICK_NAME_VIEW_DETAIL": {
            const nameBtns = await driver.findElements(By.css("table tbody tr td:first-child button"));
            if (nameBtns.length === 0) break;
            await nameBtns[0].click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return /\/admin\/flash-sales\/[^/?]+$/.test(url) && !url.endsWith("/new");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm tên ca không mở trang xem chi tiết /admin/flash-sales/:id");
            break;
          }

          case "MENU_VIEW_DETAIL": {
            const menuBtns = await driver.findElements(By.css('table tbody button[aria-haspopup="menu"]'));
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            await (await waitForVisible(driver, By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Xem chi tiết")]'))).click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return /\/admin\/flash-sales\/[^/?]+$/.test(url) && !url.endsWith("/new");
            }, SELENIUM_CONFIG.timeoutMs, "Chọn Xem chi tiết không mở /admin/flash-sales/:id");
            break;
          }

          case "MENU_EDIT": {
            const menuBtns = await driver.findElements(By.css('table tbody button[aria-haspopup="menu"]'));
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            await (await waitForVisible(driver, By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Chỉnh sửa")]'))).click();
            await driver.wait(async () => {
              return /\/admin\/flash-sales\/[^/?]+\/edit/.test(await driver.getCurrentUrl());
            }, SELENIUM_CONFIG.timeoutMs, "Chọn Chỉnh sửa không mở /admin/flash-sales/:id/edit");
            break;
          }

          case "MENU_TOGGLE_PAUSE_CHECK": {
            const menuBtns = await driver.findElements(By.css('table tbody button[aria-haspopup="menu"]'));
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const toggleItem = await waitForVisible(
              driver,
              By.xpath('//*[@role="menuitem" and (contains(normalize-space(.), "Tạm ngưng ca") or contains(normalize-space(.), "Bật lại ca"))]')
            );
            assert.ok(await toggleItem.isDisplayed(), "Menu phải có tùy chọn Tạm ngưng ca / Bật lại ca");
            break;
          }

          case "MENU_DELETE_ABORT": {
            const menuBtns = await driver.findElements(By.css('table tbody button[aria-haspopup="menu"]'));
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const deleteItem = await waitForVisible(
              driver,
              By.xpath('//*[@role="menuitem" and (contains(normalize-space(.), "Xoá") or contains(normalize-space(.), "Xóa"))]')
            );
            await deleteItem.click();
            const cancelBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hủy" or normalize-space(.)="Hủy bỏ" or normalize-space(.)="Quay lại"]')
            );
            await cancelBtn.click();
            break;
          }

          default:
            throw new Error(`Chưa hỗ trợ hành động "${tc.action}" trong admin-flashsale-overview.selenium.test.ts`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_flashsale_overview_${tc.id}`);
        throw err;
      }
    });
  }
});
