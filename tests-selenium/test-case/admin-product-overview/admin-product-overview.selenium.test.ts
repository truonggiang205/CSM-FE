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

interface ProductOverviewTestCase {
  id: string;
  name: string;
  email: string;
  password: string;
  action: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_AdminProductOverview.xlsx");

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

async function waitForProductsLoaded(driver: WebDriver): Promise<void> {
  await waitForVisible(
    driver,
    By.xpath('//h1[contains(normalize-space(.), "Quản lý sản phẩm")]')
  );
  await driver.wait(async () => {
    const skeletons = await driver.findElements(By.css("table .animate-pulse"));
    return skeletons.length === 0;
  }, SELENIUM_CONFIG.timeoutMs, "Danh sách sản phẩm tải quá thời gian chờ");
}

async function loadTestCases(): Promise<ProductOverviewTestCase[]> {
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

describe("Tổng quan quản lý sản phẩm (/admin/products) (Data-Driven từ TestCase_AdminProductOverview.xlsx)", () => {
  let driver: WebDriver;
  let currentLoggedEmail = "";

  async function ensureOnProducts(
    email: string,
    password: string,
    route = "/admin/products"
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
          await ensureOnProducts(tc.email, tc.password);
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return !url.includes("/admin/products");
          }, SELENIUM_CONFIG.timeoutMs, "Khách hàng vẫn truy cập được vào /admin/products");
          return;
        }

        if (
          tc.action === "ACCESS_RESTRICTED_MANAGER" ||
          tc.action === "ACCESS_RESTRICTED_STAFF"
        ) {
          await ensureOnProducts(tc.email, tc.password);
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Truy cập bị giới hạn")]')
          );
          return;
        }

        if (tc.action === "RESTRICTED_BACK_TO_DASHBOARD") {
          await ensureOnProducts(tc.email, tc.password);
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Truy cập bị giới hạn")]')
          );
          const backDashBtn = await waitForVisible(
            driver,
            By.xpath('//button[contains(normalize-space(.), "Về Dashboard")]')
          );
          await backDashBtn.click();
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return url.endsWith("/admin") || url.endsWith("/admin/");
          }, SELENIUM_CONFIG.timeoutMs, "Bấm Về Dashboard không chuyển về /admin");
          return;
        }

        await ensureOnProducts(tc.email, tc.password);
        await waitForProductsLoaded(driver);

        switch (tc.action) {
          case "ADMIN_LAYOUT": {
            const bodyText = await driver.findElement(By.tagName("body")).getText();
            for (const label of ["Tổng sản phẩm", "Đang bán", "Tạm ngưng", "Thêm sản phẩm"]) {
              assert.ok(bodyText.includes(label), `Thiếu thành phần "${label}" trên trang Quản lý sản phẩm`);
            }
            await waitForVisible(driver, By.css('button[aria-label="Thêm sản phẩm mới"]'));
            await waitForVisible(driver, By.css('input[aria-label="Tìm kiếm sản phẩm"]'));
            await waitForVisible(driver, By.css('button[aria-label="Sắp xếp sản phẩm"]'));
            break;
          }

          case "TAB_ACTIVE":
          case "TAB_INACTIVE":
          case "TAB_ALL": {
            const map: Record<string, { label: string; param: string | null }> = {
              TAB_ACTIVE: { label: "Đang bán", param: "status=ACTIVE" },
              TAB_INACTIVE: { label: "Tạm ngưng", param: "status=INACTIVE" },
              TAB_ALL: { label: "Tất cả", param: null },
            };
            const { label, param } = map[tc.action];
            const tabBtn = await waitForVisible(
              driver,
              By.xpath(`//*[@role="tablist" and @aria-label="Lọc sản phẩm theo trạng thái"]//button[@role="tab" and normalize-space(.)="${label}"]`)
            );
            await tabBtn.click();
            assert.equal(await tabBtn.getAttribute("aria-selected"), "true", `Tab "${label}" phải active`);
            const url = await driver.getCurrentUrl();
            if (param) {
              assert.ok(url.includes(param), `URL phải chứa "${param}", thực tế: ${url}`);
            } else {
              assert.ok(!url.includes("status="), `Tab Tất cả phải xóa status khỏi URL: ${url}`);
            }
            break;
          }

          case "SEARCH_VALID": {
            const firstBtns = await driver.findElements(By.css("table tbody tr td:first-child button"));
            if (firstBtns.length === 0) break;
            const fullName = (await firstBtns[0].getText()).trim();
            const keyword = fullName.split(/\s+/).slice(0, 2).join(" ");
            const searchInput = await waitForVisible(
              driver,
              By.css('input[aria-label="Tìm kiếm sản phẩm"]')
            );
            await clearAndType(searchInput, keyword);
            await driver.wait(async () => {
              const tableText = await driver.findElement(By.css("table")).getText();
              return tableText.includes(fullName);
            }, SELENIUM_CONFIG.timeoutMs, `Không tìm thấy sản phẩm "${fullName}" với từ khóa "${keyword}"`);
            break;
          }

          case "SEARCH_NOT_FOUND": {
            const searchInput = await waitForVisible(
              driver,
              By.css('input[aria-label="Tìm kiếm sản phẩm"]')
            );
            await clearAndType(searchInput, "SPKHONGTONTAI999");
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không tìm thấy sản phẩm nào")]')
            );
            await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Xóa bộ lọc"]'));
            break;
          }

          case "SEARCH_CLEAR": {
            const searchInput = await waitForVisible(
              driver,
              By.css('input[aria-label="Tìm kiếm sản phẩm"]')
            );
            await clearAndType(searchInput, "test");
            const clearBtn = await waitForVisible(driver, By.css('button[aria-label="Xóa tìm kiếm"]'));
            await clearBtn.click();
            assert.equal(await searchInput.getAttribute("value"), "", "Ô tìm kiếm phải rỗng sau khi bấm ×");
            assert.ok(!(await driver.getCurrentUrl()).includes("search="), "URL phải xóa param search");
            break;
          }

          case "FILTER_CATEGORY": {
            const catTrigger = await waitForVisible(
              driver,
              By.xpath('//button[@aria-haspopup="listbox" and contains(normalize-space(.), "Tất cả danh mục")]')
            );
            await catTrigger.click();
            const opt = await waitForVisible(
              driver,
              By.xpath('//*[@role="listbox"]//*[@role="option" and contains(normalize-space(.), "Đồ uống")]')
            );
            await opt.click();
            const url = await driver.getCurrentUrl();
            assert.ok(url.includes("category="), `URL phải chứa category sau khi chọn danh mục: ${url}`);
            break;
          }

          case "SORT_PRICE_ASC":
          case "SORT_PRICE_DESC": {
            const cfg =
              tc.action === "SORT_PRICE_ASC"
                ? { label: "Giá thấp → cao", param: "sort=PRICE_ASC" }
                : { label: "Giá cao → thấp", param: "sort=PRICE_DESC" };
            const sortTrigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Sắp xếp sản phẩm"]')
            );
            await sortTrigger.click();
            const opt = await waitForVisible(
              driver,
              By.xpath(`//*[@role="option" and normalize-space(.)="${cfg.label}"]`)
            );
            await opt.click();
            const url = await driver.getCurrentUrl();
            assert.ok(url.includes(cfg.param), `URL phải chứa "${cfg.param}", thực tế: ${url}`);
            break;
          }

          case "FILTER_COMBINED": {
            const activeTab = await waitForVisible(
              driver,
              By.xpath('//*[@role="tablist" and @aria-label="Lọc sản phẩm theo trạng thái"]//button[@role="tab" and normalize-space(.)="Đang bán"]')
            );
            await activeTab.click();

            const catTrigger = await waitForVisible(
              driver,
              By.xpath('//button[@aria-haspopup="listbox" and contains(normalize-space(.), "Tất cả danh mục")]')
            );
            await catTrigger.click();
            const catOpt = await waitForVisible(
              driver,
              By.xpath('//*[@role="listbox"]//*[@role="option" and contains(normalize-space(.), "Đồ uống")]')
            );
            await catOpt.click();

            const sortTrigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Sắp xếp sản phẩm"]')
            );
            await sortTrigger.click();
            const sortOpt = await waitForVisible(
              driver,
              By.xpath('//*[@role="option" and normalize-space(.)="Giá cao → thấp"]')
            );
            await sortOpt.click();

            const url = await driver.getCurrentUrl();
            assert.ok(
              url.includes("status=ACTIVE") && url.includes("category=") && url.includes("sort=PRICE_DESC"),
              `URL phải giữ đủ 3 bộ lọc kết hợp, thực tế: ${url}`
            );
            break;
          }

          case "RESET_FILTERS": {
            await openPath(driver, "/admin/products?status=ACTIVE&sort=PRICE_DESC");
            await waitForProductsLoaded(driver);
            const resetBtn = await waitForVisible(driver, By.css('button[aria-label="Đặt lại bộ lọc"]'));
            assert.equal(await resetBtn.isEnabled(), true, "Nút Đặt lại bộ lọc phải bật khi có bộ lọc");
            await resetBtn.click();
            const url = await driver.getCurrentUrl();
            assert.ok(
              !url.includes("status=") && !url.includes("sort="),
              `URL vẫn còn bộ lọc sau khi Đặt lại: ${url}`
            );
            assert.equal(await resetBtn.isEnabled(), false, "Nút Đặt lại phải disabled sau khi xóa bộ lọc");
            break;
          }

          case "PAGINATION_NEXT_PREV": {
            const nextBtns = await driver.findElements(By.css('button[aria-label="Trang tiếp theo"]'));
            if (nextBtns.length === 0 || !(await nextBtns[0].isEnabled())) break;

            const firstRowPage1 = await driver.findElement(By.css("table tbody tr")).getText();
            await nextBtns[0].click();
            await driver.wait(async () => {
              const firstRowPage2 = await driver.findElement(By.css("table tbody tr")).getText();
              return firstRowPage2 !== firstRowPage1;
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Trang tiếp theo (>) nhưng danh sách không đổi");

            const prevBtn = await waitForVisible(driver, By.css('button[aria-label="Trang trước"]'));
            await prevBtn.click();
            await driver.wait(async () => {
              const backRow = await driver.findElement(By.css("table tbody tr")).getText();
              return backRow === firstRowPage1;
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Trang trước (<) không quay về trang 1");
            break;
          }

          case "PAGINATION_FIRST_LAST": {
            const lastBtns = await driver.findElements(By.css('button[aria-label="Trang cuối cùng"]'));
            if (lastBtns.length === 0 || !(await lastBtns[0].isEnabled())) break;

            await lastBtns[0].click();
            const pageInput = await waitForVisible(driver, By.css('input[aria-label="Số trang hiện tại"]'));
            assert.ok(Number(await pageInput.getAttribute("value")) >= 2, "Bấm >> phải chuyển tới trang cuối");

            const firstBtn = await waitForVisible(driver, By.css('button[aria-label="Trang đầu tiên"]'));
            await firstBtn.click();
            assert.equal(await pageInput.getAttribute("value"), "1", "Bấm << phải quay về trang 1");
            break;
          }

          case "OPEN_CREATE_AND_BACK": {
            const addBtn = await waitForVisible(driver, By.css('button[aria-label="Thêm sản phẩm mới"]'));
            await addBtn.click();
            await driver.wait(async () => {
              return (await driver.getCurrentUrl()).includes("/admin/products/new");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Thêm sản phẩm không chuyển sang /admin/products/new");

            const backBtn = await waitForVisible(driver, By.css('button[aria-label^="Quay lại"]'));
            await backBtn.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.includes("/admin/products") && !url.includes("/new");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Quay lại không về /admin/products");
            break;
          }

          case "CLICK_NAME_VIEW_DETAIL": {
            const nameBtns = await driver.findElements(By.css("table tbody tr td:first-child button"));
            if (nameBtns.length === 0) break;
            await nameBtns[0].click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return /\/admin\/products\/[^/?]+$/.test(url) && !url.endsWith("/new");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm tên sản phẩm không mở trang xem chi tiết /admin/products/:id");
            break;
          }

          case "MENU_VIEW_DETAIL": {
            const menuBtns = await driver.findElements(By.css('table tbody button[aria-haspopup="menu"]'));
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            await (await waitForVisible(driver, By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Xem chi tiết")]'))).click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return /\/admin\/products\/[^/?]+$/.test(url) && !url.endsWith("/new");
            }, SELENIUM_CONFIG.timeoutMs, "Chọn Xem chi tiết không chuyển sang /admin/products/:id");
            break;
          }

          case "MENU_EDIT": {
            const menuBtns = await driver.findElements(By.css('table tbody button[aria-haspopup="menu"]'));
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            await (await waitForVisible(driver, By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Chỉnh sửa")]'))).click();
            await driver.wait(async () => {
              return /\/admin\/products\/[^/?]+\/edit/.test(await driver.getCurrentUrl());
            }, SELENIUM_CONFIG.timeoutMs, "Chọn Chỉnh sửa không chuyển sang /admin/products/:id/edit");
            break;
          }

          case "MENU_TOGGLE_STATUS_ABORT": {
            const menuBtns = await driver.findElements(By.css('table tbody button[aria-haspopup="menu"]'));
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const toggleItem = await waitForVisible(
              driver,
              By.xpath('//*[@role="menuitem" and (contains(normalize-space(.), "Tạm ngưng bán") or contains(normalize-space(.), "Mở bán lại"))]')
            );
            await toggleItem.click();
            const cancelBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hủy" or normalize-space(.)="Hủy bỏ" or normalize-space(.)="Quay lại"]')
            );
            await cancelBtn.click();
            break;
          }

          case "MENU_DELETE_ABORT": {
            const menuBtns = await driver.findElements(By.css('table tbody button[aria-haspopup="menu"]'));
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const deleteItem = await waitForVisible(
              driver,
              By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Xoá sản phẩm")]')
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
            throw new Error(`Chưa hỗ trợ hành động "${tc.action}" trong admin-product-overview.selenium.test.ts`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_product_overview_${tc.id}`);
        throw err;
      }
    });
  }
});
