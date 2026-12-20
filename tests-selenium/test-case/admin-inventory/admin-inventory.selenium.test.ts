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

interface AdminInventoryTestCase {
  id: string;
  name: string;
  email: string;
  password: string;
  action: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_AdminInventory.xlsx");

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

async function waitForInventoryLoaded(driver: WebDriver): Promise<void> {
  await waitForVisible(
    driver,
    By.xpath('//h1[contains(normalize-space(.), "Quản Lý Tồn Kho")]')
  );
  await driver.wait(async () => {
    const skeletons = await driver.findElements(By.css('table[aria-label="Bảng tồn kho"] .animate-pulse'));
    return skeletons.length === 0;
  }, SELENIUM_CONFIG.timeoutMs, "Bảng tồn kho tải quá thời gian chờ");
}

async function waitForTxLoaded(driver: WebDriver): Promise<void> {
  await waitForVisible(driver, By.css('table[aria-label="Bảng lịch sử giao dịch kho"]'));
  await driver.wait(async () => {
    const skeletons = await driver.findElements(
      By.css('table[aria-label="Bảng lịch sử giao dịch kho"] .animate-pulse')
    );
    return skeletons.length === 0;
  }, SELENIUM_CONFIG.timeoutMs, "Bảng lịch sử giao dịch kho tải quá thời gian chờ");
}

async function loadTestCases(): Promise<AdminInventoryTestCase[]> {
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

describe("Quản lý tồn kho (/admin/inventory) (Data-Driven từ TestCase_AdminInventory.xlsx)", () => {
  let driver: WebDriver;
  let currentLoggedEmail = "";

  async function ensureOnInventory(
    email: string,
    password: string,
    route = "/admin/inventory"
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
        if (tc.action === "ACCESS_BLOCKED") {
          await ensureOnInventory(tc.email, tc.password, "/admin/inventory");
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return !url.includes("/admin/inventory");
          }, SELENIUM_CONFIG.timeoutMs, "Khách hàng vẫn truy cập được vào /admin/inventory");
          return;
        }

        await ensureOnInventory(tc.email, tc.password, "/admin/inventory");
        await waitForInventoryLoaded(driver);

        switch (tc.action) {
          case "ADMIN_LAYOUT": {
            const bodyText = await driver.findElement(By.tagName("body")).getText();
            for (const label of [
              "Tổng số lượng",
              "Tổng sản phẩm",
              "Sản phẩm còn hàng",
              "Sản phẩm sắp hết",
              "Sản phẩm hết hàng",
              "Mã sản phẩm",
              "Đang giữ chỗ",
              "Khả dụng",
              "Nhập hàng vào kho",
            ]) {
              assert.ok(bodyText.includes(label), `Thiếu thành phần "${label}" trên trang Tồn kho Admin`);
            }
            const branchBtn = await driver.findElements(
              By.css('button[aria-label="Chọn chi nhánh quản lý kho"]')
            );
            assert.ok(branchBtn.length > 0, "Admin phải thấy dropdown chọn chi nhánh quản lý kho");
            break;
          }

          case "MANAGER_LAYOUT": {
            const branchBtn = await driver.findElements(
              By.css('button[aria-label="Chọn chi nhánh quản lý kho"]')
            );
            assert.equal(branchBtn.length, 0, "Quản lý chi nhánh không được thấy dropdown đổi chi nhánh");
            const restockBtn = await driver.findElements(
              By.xpath('//button[contains(normalize-space(.), "Nhập hàng vào kho")]')
            );
            assert.ok(restockBtn.length > 0, "Quản lý chi nhánh phải thấy nút Nhập hàng vào kho");
            break;
          }

          case "STAFF_LAYOUT": {
            const branchBtn = await driver.findElements(
              By.css('button[aria-label="Chọn chi nhánh quản lý kho"]')
            );
            assert.equal(branchBtn.length, 0, "Nhân viên không được thấy dropdown đổi chi nhánh");
            const restockBtn = await driver.findElements(
              By.xpath('//button[contains(normalize-space(.), "Nhập hàng vào kho")]')
            );
            assert.equal(restockBtn.length, 0, "Nhân viên không được thấy nút Nhập hàng vào kho");
            const actionCol = await driver.findElements(
              By.xpath('//table[@aria-label="Bảng tồn kho"]//th[normalize-space(.)="Thao tác"]')
            );
            assert.equal(actionCol.length, 0, "Nhân viên không được thấy cột Thao tác");
            break;
          }

          case "SWITCH_BRANCH": {
            const trigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Chọn chi nhánh quản lý kho"]')
            );
            await trigger.click();
            const options = await driver.findElements(By.css('[role="listbox"] [role="option"]'));
            assert.ok(options.length >= 2, "Cần ít nhất 2 chi nhánh để kiểm tra chuyển chi nhánh");
            const targetIdx = (await options[0].getAttribute("aria-selected")) === "true" ? 1 : 0;
            await options[targetIdx].click();
            await waitForInventoryLoaded(driver);
            const url = await driver.getCurrentUrl();
            assert.ok(url.includes("branchId="), `URL phải cập nhật branchId sau khi đổi chi nhánh: ${url}`);
            break;
          }

          case "STATUS_IN_STOCK":
          case "STATUS_LOW_STOCK":
          case "STATUS_OUT_OF_STOCK":
          case "STATUS_ALL": {
            const map: Record<string, { label: string; param: string | null }> = {
              STATUS_IN_STOCK: { label: "Còn hàng", param: "status=IN_STOCK" },
              STATUS_LOW_STOCK: { label: "Sắp hết", param: "status=LOW_STOCK" },
              STATUS_OUT_OF_STOCK: { label: "Hết hàng", param: "status=OUT_OF_STOCK" },
              STATUS_ALL: { label: "Tất cả", param: null },
            };
            const { label, param } = map[tc.action];
            const chip = await waitForVisible(
              driver,
              By.xpath(`//button[normalize-space(.)="${label}"]`)
            );
            await chip.click();
            const url = await driver.getCurrentUrl();
            if (param) {
              assert.ok(url.includes(param), `URL phải chứa "${param}", thực tế: ${url}`);
            } else {
              assert.ok(!url.includes("status="), `Chọn Tất cả phải xóa status khỏi URL: ${url}`);
            }
            break;
          }

          case "SEARCH_VALID": {
            const firstCells = await driver.findElements(
              By.css('table[aria-label="Bảng tồn kho"] tbody tr td:first-child')
            );
            if (firstCells.length === 0) break;
            const firstProductName = (await firstCells[0].getText()).trim();
            if (firstProductName.includes("Không tìm thấy")) break;

            const keyword = firstProductName.split(/\s+/).slice(0, 2).join(" ");
            const searchInput = await waitForVisible(
              driver,
              By.css('input[placeholder*="Tìm theo tên sản phẩm"]')
            );
            await clearAndType(searchInput, keyword);
            await driver.wait(async () => {
              const text = await driver
                .findElement(By.css('table[aria-label="Bảng tồn kho"]'))
                .getText();
              return text.includes(firstProductName);
            }, SELENIUM_CONFIG.timeoutMs, `Không thấy sản phẩm "${firstProductName}" khi tìm "${keyword}"`);
            break;
          }

          case "SEARCH_NOT_FOUND": {
            const searchInput = await waitForVisible(
              driver,
              By.css('input[placeholder*="Tìm theo tên sản phẩm"]')
            );
            await clearAndType(searchInput, "SPKHONGTONTAI999");
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không tìm thấy sản phẩm nào")]')
            );
            break;
          }

          case "SORT_DROPDOWN": {
            const trigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Sắp xếp danh sách tồn kho"]')
            );
            await trigger.click();
            const opt = await waitForVisible(
              driver,
              By.xpath('//*[@role="option" and contains(normalize-space(.), "Khả dụng Cao")]')
            );
            await opt.click();
            const url = await driver.getCurrentUrl();
            assert.ok(url.includes("sort=available-desc"), `URL phải chứa sort=available-desc: ${url}`);
            break;
          }

          case "SORT_COLUMN_HEADER": {
            const qtyHeader = await waitForVisible(
              driver,
              By.xpath('//table[@aria-label="Bảng tồn kho"]//th[contains(normalize-space(.), "Tổng tồn")]')
            );
            await qtyHeader.click();
            const url = await driver.getCurrentUrl();
            assert.ok(url.includes("sort=quantity-"), `URL phải chứa sort=quantity- sau khi bấm tiêu đề cột: ${url}`);
            break;
          }

          case "RESET_FILTERS": {
            await openPath(driver, "/admin/inventory?status=LOW_STOCK&sort=name-asc");
            await waitForInventoryLoaded(driver);
            const resetBtn = await waitForVisible(
              driver,
              By.css('button[aria-label="Đặt lại bộ lọc"]')
            );
            assert.equal(await resetBtn.isEnabled(), true, "Nút Đặt lại phải bật khi có bộ lọc");
            await resetBtn.click();
            const url = await driver.getCurrentUrl();
            assert.ok(
              !url.includes("status=") && !url.includes("sort="),
              `URL vẫn còn bộ lọc sau khi Đặt lại: ${url}`
            );
            assert.equal(await resetBtn.isEnabled(), false, "Nút Đặt lại phải disabled sau khi xóa bộ lọc");
            break;
          }

          case "PAGINATION_STOCKS": {
            const nextBtns = await driver.findElements(
              By.css('button[aria-label="Trang tiếp theo"]')
            );
            if (nextBtns.length === 0 || !(await nextBtns[0].isEnabled())) break;

            const firstRowPage1 = await driver
              .findElement(By.css('table[aria-label="Bảng tồn kho"] tbody tr'))
              .getText();
            await nextBtns[0].click();
            await driver.wait(async () => {
              const firstRowPage2 = await driver
                .findElement(By.css('table[aria-label="Bảng tồn kho"] tbody tr'))
                .getText();
              return firstRowPage2 !== firstRowPage1;
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Trang tiếp theo (>) nhưng danh sách tồn kho không đổi");

            const prevBtn = await waitForVisible(driver, By.css('button[aria-label="Trang trước"]'));
            await prevBtn.click();
            await driver.wait(async () => {
              const backRow = await driver
                .findElement(By.css('table[aria-label="Bảng tồn kho"] tbody tr'))
                .getText();
              return backRow === firstRowPage1;
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Trang trước (<) không quay lại trang 1");
            break;
          }

          case "TX_TAB_OPEN": {
            const txBtn = await waitForVisible(
              driver,
              By.xpath('//button[contains(normalize-space(.), "Lịch sử")]')
            );
            await txBtn.click();
            await waitForTxLoaded(driver);
            const headerText = await driver
              .findElement(By.css('table[aria-label="Bảng lịch sử giao dịch kho"] thead'))
              .getText();
            for (const col of ["Thời gian", "Loại giao dịch", "Số lượng", "Chi nhánh", "Mã đơn hàng"]) {
              assert.ok(headerText.includes(col), `Thiếu cột "${col}" trong bảng Lịch sử giao dịch kho`);
            }
            break;
          }

          case "TX_FILTER_IN": {
            const txBtn = await waitForVisible(
              driver,
              By.xpath('//button[contains(normalize-space(.), "Lịch sử")]')
            );
            await txBtn.click();
            await waitForTxLoaded(driver);
            const trigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo loại giao dịch"]')
            );
            await trigger.click();
            const inOpt = await waitForVisible(
              driver,
              By.xpath('//*[@role="option" and normalize-space(.)="Nhập kho"]')
            );
            await inOpt.click();
            assert.ok((await trigger.getText()).includes("Nhập kho"), "Bộ lọc loại giao dịch phải hiển thị Nhập kho");
            break;
          }

          case "TX_SEARCH_NOT_FOUND": {
            const txBtn = await waitForVisible(
              driver,
              By.xpath('//button[contains(normalize-space(.), "Lịch sử")]')
            );
            await txBtn.click();
            await waitForTxLoaded(driver);
            const searchInput = await waitForVisible(
              driver,
              By.css('input[placeholder*="Tìm theo chi nhánh"]')
            );
            await clearAndType(searchInput, "TXKHONGTONTAI999");
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không tìm thấy giao dịch kho nào")]')
            );
            break;
          }

          case "TX_DATE_PICKER_OPEN": {
            const txBtn = await waitForVisible(
              driver,
              By.xpath('//button[contains(normalize-space(.), "Lịch sử")]')
            );
            await txBtn.click();
            await waitForTxLoaded(driver);
            const dateBtn = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo khoảng ngày"]')
            );
            await dateBtn.click();
            assert.equal(await dateBtn.getAttribute("aria-expanded"), "true", "Lịch khoảng ngày phải mở");
            await waitForVisible(driver, By.css('button[aria-label="Tháng trước"]'));
            break;
          }

          case "TX_RESET_FILTERS": {
            const txBtn = await waitForVisible(
              driver,
              By.xpath('//button[contains(normalize-space(.), "Lịch sử")]')
            );
            await txBtn.click();
            await waitForTxLoaded(driver);
            const searchInput = await waitForVisible(
              driver,
              By.css('input[placeholder*="Tìm theo chi nhánh"]')
            );
            await clearAndType(searchInput, "test");
            const resetBtn = await waitForVisible(
              driver,
              By.css('button[aria-label="Đặt lại bộ lọc lịch sử"]')
            );
            assert.equal(await resetBtn.isEnabled(), true, "Nút Đặt lại bộ lọc lịch sử phải bật");
            await resetBtn.click();
            assert.equal(await searchInput.getAttribute("value"), "", "Ô tìm kiếm lịch sử phải rỗng");
            assert.equal(await resetBtn.isEnabled(), false, "Nút Đặt lại lịch sử phải disabled");
            break;
          }

          case "TX_BACK_TO_STOCKS": {
            const txBtn = await waitForVisible(
              driver,
              By.xpath('//button[contains(normalize-space(.), "Lịch sử")]')
            );
            await txBtn.click();
            await waitForTxLoaded(driver);
            const allChip = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Tất cả"]')
            );
            await allChip.click();
            await waitForVisible(driver, By.css('table[aria-label="Bảng tồn kho"]'));
            break;
          }

          case "ALERTS_PAGE_OPEN": {
            const alertBtns = await driver.findElements(
              By.xpath('//button[contains(normalize-space(.), "Cảnh báo hết hàng")]')
            );
            if (alertBtns.length === 0) break;
            await alertBtns[0].click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.includes("/admin/inventory/alerts");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Cảnh báo hết hàng không chuyển sang /admin/inventory/alerts");
            break;
          }

          case "ALERTS_PAGE_FILTER": {
            await openPath(driver, "/admin/inventory/alerts");
            await waitForVisible(
              driver,
              By.xpath('//h1[contains(normalize-space(.), "Cảnh báo sắp hết") or contains(normalize-space(.), "Cảnh báo hết hàng")]')
            );
            const outTab = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hết hàng"]')
            );
            await outTab.click();
            const lowTab = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Sắp hết"]')
            );
            await lowTab.click();
            const allTab = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Tất cả"]')
            );
            await allTab.click();
            break;
          }

          case "ALERTS_PAGE_BACK": {
            await openPath(driver, "/admin/inventory/alerts");
            const backBtn = await waitForVisible(
              driver,
              By.css('button[aria-label^="Quay lại"]')
            );
            await backBtn.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.endsWith("/admin/inventory") || url.includes("/admin/inventory?");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Quay lại từ trang Cảnh báo không về /admin/inventory");
            break;
          }

          default:
            throw new Error(`Chưa hỗ trợ hành động "${tc.action}" trong admin-inventory.selenium.test.ts`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_inventory_${tc.id}`);
        throw err;
      }
    });
  }
});
