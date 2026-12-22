import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, Key, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../../config";
import {
  captureFailureScreenshot,
  clearAndType,
  createChromeDriver,
  openPath,
  waitForVisible,
} from "../../driver";
import { readExcelObjects } from "../../excelReader";

interface AdminOrderTestCase {
  id: string;
  name: string;
  email: string;
  password: string;
  action: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_AdminOrder.xlsx");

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

async function waitForOrderListLoaded(driver: WebDriver): Promise<void> {
  await waitForVisible(
    driver,
    By.xpath('//h1[contains(normalize-space(.), "Quản lý đơn hàng")]')
  );
  await driver.wait(async () => {
    const skeletons = await driver.findElements(By.css("table .animate-pulse:not(span)"));
    return skeletons.length === 0;
  }, SELENIUM_CONFIG.timeoutMs, "Danh sách đơn hàng tải quá thời gian chờ");
}

async function loadTestCases(): Promise<AdminOrderTestCase[]> {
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

describe("Quản lý đơn hàng (/admin/orders) (Data-Driven từ TestCase_AdminOrder.xlsx)", () => {
  let driver: WebDriver;
  let currentLoggedEmail = "";

  async function ensureOnOrders(
    email: string,
    password: string,
    route = "/admin/orders"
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
          await ensureOnOrders(tc.email, tc.password, "/admin/orders");
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return !url.includes("/admin/orders");
          }, SELENIUM_CONFIG.timeoutMs, "Khách hàng vẫn truy cập được vào /admin/orders");
          return;
        }

        if (tc.action === "FILTER_DATE_INVALID") {
          await ensureOnOrders(
            tc.email,
            tc.password,
            "/admin/orders?fromDate=2026-12-31&toDate=2026-01-01"
          );
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Khoảng ngày không hợp lệ")]')
          );
          return;
        }

        if (tc.action === "DETAIL_PAGE_NOT_FOUND") {
          await ensureOnOrders(
            tc.email,
            tc.password,
            "/admin/orders/khong-ton-tai-999"
          );
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Không tìm thấy đơn hàng")]')
          );
          const backBtn = await waitForVisible(
            driver,
            By.xpath('//button[contains(normalize-space(.), "Quay lại danh sách đơn hàng")]')
          );
          await backBtn.click();
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return url.endsWith("/admin/orders");
          }, SELENIUM_CONFIG.timeoutMs, "Bấm Quay lại không về /admin/orders");
          return;
        }

        await ensureOnOrders(tc.email, tc.password, "/admin/orders");
        await waitForOrderListLoaded(driver);

        switch (tc.action) {
          case "ADMIN_LAYOUT": {
            const bodyText = await driver.findElement(By.tagName("body")).getText();
            for (const label of [
              "Tổng đơn hàng",
              "Chờ thanh toán",
              "Đã xác nhận",
              "Đã thanh toán",
              "Đang giao",
              "Đã giao",
              "Đã hủy",
            ]) {
              assert.ok(bodyText.includes(label), `Thiếu thẻ/nhãn "${label}" trên trang Đơn hàng`);
            }
            const branchFilter = await driver.findElements(
              By.css('button[aria-label="Lọc theo chi nhánh"]')
            );
            assert.ok(branchFilter.length > 0, "Admin phải thấy dropdown Lọc theo chi nhánh");
            const branchHeader = await driver.findElements(
              By.xpath('//table[@aria-label="Danh sách đơn hàng"]//th[normalize-space(.)="Chi nhánh"]')
            );
            assert.ok(branchHeader.length > 0, "Admin xem toàn chuỗi phải thấy cột Chi nhánh");
            break;
          }

          case "MANAGER_LAYOUT": {
            const branchFilter = await driver.findElements(
              By.css('button[aria-label="Lọc theo chi nhánh"]')
            );
            assert.equal(branchFilter.length, 0, "Quản lý chi nhánh không được thấy dropdown Lọc theo chi nhánh");
            const branchHeader = await driver.findElements(
              By.xpath('//table[@aria-label="Danh sách đơn hàng"]//th[normalize-space(.)="Chi nhánh"]')
            );
            assert.equal(branchHeader.length, 0, "Quản lý chi nhánh không hiển thị cột Chi nhánh");
            break;
          }

          case "TAB_PENDING":
          case "TAB_CONFIRMED":
          case "TAB_PAID":
          case "TAB_DELIVERING":
          case "TAB_SHIPPED":
          case "TAB_CANCELLED":
          case "TAB_ALL": {
            const tabMap: Record<string, { label: string; statusParam: string | null }> = {
              TAB_PENDING: { label: "Chờ thanh toán", statusParam: "status=PENDING" },
              TAB_CONFIRMED: { label: "Đã xác nhận", statusParam: "status=CONFIRMED" },
              TAB_PAID: { label: "Đã thanh toán", statusParam: "status=PAID" },
              TAB_DELIVERING: { label: "Đang giao", statusParam: "status=DELIVERING" },
              TAB_SHIPPED: { label: "Đã giao", statusParam: "status=SHIPPED" },
              TAB_CANCELLED: { label: "Đã hủy", statusParam: "status=CANCELLED" },
              TAB_ALL: { label: "Tất cả", statusParam: null },
            };
            const { label, statusParam } = tabMap[tc.action];
            const tabBtn = await waitForVisible(
              driver,
              By.xpath(`//*[@role="tablist" and @aria-label="Lọc đơn theo trạng thái"]//button[@role="tab" and normalize-space(.)="${label}"]`)
            );
            await tabBtn.click();
            await waitForOrderListLoaded(driver);
            assert.equal(await tabBtn.getAttribute("aria-selected"), "true", `Tab "${label}" phải active`);
            const url = await driver.getCurrentUrl();
            if (statusParam) {
              assert.ok(url.includes(statusParam), `URL phải chứa "${statusParam}", thực tế: ${url}`);
            } else {
              assert.ok(!url.includes("status="), `Tab Tất cả phải xóa param status, thực tế: ${url}`);
            }
            break;
          }

          case "SEARCH_VALID_CODE": {
            const orderBtns = await driver.findElements(
              By.css('table[aria-label="Danh sách đơn hàng"] tbody button[aria-label^="Xem chi tiết đơn #"]')
            );
            if (orderBtns.length === 0) break;
            const codeText = (await orderBtns[0].getText()).replace("#", "").trim();
            const searchInput = await waitForVisible(
              driver,
              By.css('input[aria-label="Tìm theo mã đơn"]')
            );
            await clearAndType(searchInput, codeText);
            await searchInput.sendKeys(Key.ENTER);
            await waitForOrderListLoaded(driver);
            const tableText = await driver
              .findElement(By.css('table[aria-label="Danh sách đơn hàng"]'))
              .getText();
            assert.ok(
              tableText.includes(`#${codeText}`),
              `Kết quả tìm kiếm phải chứa mã đơn #${codeText}`
            );
            break;
          }

          case "SEARCH_NOT_FOUND": {
            const searchInput = await waitForVisible(
              driver,
              By.css('input[aria-label="Tìm theo mã đơn"]')
            );
            await clearAndType(searchInput, "KHONGTONTAI9999");
            await searchInput.sendKeys(Key.ENTER);
            await waitForOrderListLoaded(driver);
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không có đơn hàng nào phù hợp bộ lọc")]')
            );
            const clearFilterBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Xóa bộ lọc"]')
            );
            assert.ok(await clearFilterBtn.isDisplayed(), "Phải hiển thị nút Xóa bộ lọc");
            break;
          }

          case "SEARCH_CLEAR": {
            const searchInput = await waitForVisible(
              driver,
              By.css('input[aria-label="Tìm theo mã đơn"]')
            );
            await clearAndType(searchInput, "abc123");
            await searchInput.sendKeys(Key.ENTER);
            await waitForOrderListLoaded(driver);

            const clearBtn = await waitForVisible(
              driver,
              By.css('button[aria-label="Xoá từ khoá"]')
            );
            await clearBtn.click();
            await waitForOrderListLoaded(driver);
            assert.equal(await searchInput.getAttribute("value"), "", "Ô tìm kiếm phải rỗng sau khi bấm ×");
            const url = await driver.getCurrentUrl();
            assert.ok(!url.includes("search="), `URL không được còn param search: ${url}`);
            break;
          }

          case "FILTER_BRANCH": {
            const trigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo chi nhánh"]')
            );
            await trigger.click();
            const options = await driver.findElements(By.css('[role="option"]'));
            assert.ok(options.length >= 2, "Cần ít nhất 1 chi nhánh ngoài 'Tất cả chi nhánh'");
            await options[1].click();
            await waitForOrderListLoaded(driver);
            const url = await driver.getCurrentUrl();
            assert.ok(url.includes("branchId="), `URL phải chứa branchId sau khi chọn chi nhánh: ${url}`);
            const branchHeader = await driver.findElements(
              By.xpath('//table[@aria-label="Danh sách đơn hàng"]//th[normalize-space(.)="Chi nhánh"]')
            );
            assert.equal(branchHeader.length, 0, "Cột Chi nhánh phải ẩn khi đã lọc theo 1 chi nhánh");
            break;
          }

          case "FILTER_PAYMENT_COD": {
            const trigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo phương thức thanh toán"]')
            );
            await trigger.click();
            const codOpt = await waitForVisible(
              driver,
              By.xpath('//*[@role="option" and contains(normalize-space(.), "COD")]')
            );
            await codOpt.click();
            await waitForOrderListLoaded(driver);
            const url = await driver.getCurrentUrl();
            assert.ok(url.includes("paymentMethod=COD"), `URL phải chứa paymentMethod=COD: ${url}`);
            const rows = await driver.findElements(
              By.css('table[aria-label="Danh sách đơn hàng"] tbody tr')
            );
            for (const row of rows) {
              const text = await row.getText();
              if (text.includes("Không có đơn hàng")) break;
              assert.ok(text.includes("COD"), `Dòng đơn hàng không khớp bộ lọc COD: "${text}"`);
            }
            break;
          }

          case "FILTER_DATE_PICKER_OPEN": {
            const pickerBtn = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo khoảng ngày"]')
            );
            await pickerBtn.click();
            assert.equal(
              await pickerBtn.getAttribute("aria-expanded"),
              "true",
              "Bấm ô Lọc theo khoảng ngày phải mở lịch (aria-expanded=true)"
            );
            await waitForVisible(driver, By.css('button[aria-label="Tháng trước"]'));
            break;
          }

          case "RESET_ALL_FILTERS": {
            await openPath(driver, "/admin/orders?status=CONFIRMED&paymentMethod=COD");
            await waitForOrderListLoaded(driver);
            const resetBtn = await waitForVisible(
              driver,
              By.css('button[aria-label="Đặt lại bộ lọc"]')
            );
            assert.equal(await resetBtn.isEnabled(), true, "Nút Đặt lại bộ lọc phải bật khi đang có bộ lọc");
            await resetBtn.click();
            await waitForOrderListLoaded(driver);
            const url = await driver.getCurrentUrl();
            assert.ok(
              !url.includes("status=") && !url.includes("paymentMethod="),
              `URL vẫn còn bộ lọc sau khi Đặt lại: ${url}`
            );
            assert.equal(await resetBtn.isEnabled(), false, "Nút Đặt lại phải tắt sau khi xóa hết bộ lọc");
            break;
          }

          case "PAGINATION_NEXT_PREV": {
            const nextBtns = await driver.findElements(
              By.css('button[aria-label="Trang tiếp theo"]')
            );
            if (nextBtns.length === 0 || !(await nextBtns[0].isEnabled())) break;

            await nextBtns[0].click();
            await waitForOrderListLoaded(driver);
            assert.ok((await driver.getCurrentUrl()).includes("page=2"), "Bấm > phải chuyển sang page=2");

            const prevBtn = await waitForVisible(driver, By.css('button[aria-label="Trang trước"]'));
            await prevBtn.click();
            await waitForOrderListLoaded(driver);
            assert.ok(!(await driver.getCurrentUrl()).includes("page=2"), "Bấm < phải quay lại trang 1");
            break;
          }

          case "PAGINATION_FIRST_LAST": {
            const lastBtns = await driver.findElements(
              By.css('button[aria-label="Trang cuối cùng"]')
            );
            if (lastBtns.length === 0 || !(await lastBtns[0].isEnabled())) break;

            await lastBtns[0].click();
            await waitForOrderListLoaded(driver);
            const pageInput = await waitForVisible(driver, By.css('input[aria-label="Số trang hiện tại"]'));
            assert.ok(Number(await pageInput.getAttribute("value")) >= 2, "Bấm >> phải chuyển tới trang cuối");

            const firstBtn = await waitForVisible(driver, By.css('button[aria-label="Trang đầu tiên"]'));
            await firstBtn.click();
            await waitForOrderListLoaded(driver);
            const pageInputAfter = await waitForVisible(driver, By.css('input[aria-label="Số trang hiện tại"]'));
            assert.equal(await pageInputAfter.getAttribute("value"), "1", "Bấm << phải quay lại trang 1");
            break;
          }

          case "PAGINATION_INPUT": {
            const nextBtns = await driver.findElements(
              By.css('button[aria-label="Trang tiếp theo"]')
            );
            if (nextBtns.length === 0 || !(await nextBtns[0].isEnabled())) break;

            const pageInput = await waitForVisible(driver, By.css('input[aria-label="Số trang hiện tại"]'));
            await pageInput.click();
            await pageInput.sendKeys(Key.chord(Key.CONTROL, "a"), "2", Key.ENTER);
            await waitForOrderListLoaded(driver);
            const pageInputAfter = await waitForVisible(driver, By.css('input[aria-label="Số trang hiện tại"]'));
            assert.equal(await pageInputAfter.getAttribute("value"), "2", "Nhập trang 2 + Enter phải sang trang 2");
            break;
          }

          case "DETAIL_PAGE_OPEN": {
            const orderBtns = await driver.findElements(
              By.css('table[aria-label="Danh sách đơn hàng"] tbody button[aria-label^="Xem chi tiết đơn #"]')
            );
            if (orderBtns.length === 0) break;
            const shortCode = (await orderBtns[0].getText()).trim();
            await orderBtns[0].click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return /\/admin\/orders\/[^/?]+/.test(url);
            }, SELENIUM_CONFIG.timeoutMs, "Bấm mã đơn không chuyển sang trang /admin/orders/:id");

            await waitForVisible(driver, By.xpath(`//h1[contains(normalize-space(.), "${shortCode}")]`));
            await waitForVisible(driver, By.css('button[aria-label="Sao chép toàn bộ mã đơn"]'));
            await waitForVisible(driver, By.xpath('//button[contains(normalize-space(.), "In hóa đơn")]'));
            break;
          }

          case "DETAIL_PAGE_BACK": {
            const orderBtns = await driver.findElements(
              By.css('table[aria-label="Danh sách đơn hàng"] tbody button[aria-label^="Xem chi tiết đơn #"]')
            );
            if (orderBtns.length === 0) break;
            await orderBtns[0].click();
            const backBtn = await waitForVisible(
              driver,
              By.css('button[aria-label="Quay lại danh sách đơn hàng"]')
            );
            await backBtn.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.endsWith("/admin/orders");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Quay lại trên trang chi tiết không về /admin/orders");
            await waitForOrderListLoaded(driver);
            break;
          }

          case "MENU_VIEW_DETAIL": {
            const menuBtns = await driver.findElements(
              By.css('table[aria-label="Danh sách đơn hàng"] tbody button[aria-haspopup="menu"]')
            );
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const viewItem = await waitForVisible(
              driver,
              By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Xem chi tiết")]')
            );
            await viewItem.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return /\/admin\/orders\/[^/?]+/.test(url);
            }, SELENIUM_CONFIG.timeoutMs, "Chọn Xem chi tiết trong menu '...' không mở /admin/orders/:id");
            break;
          }

          case "MENU_PRIMARY_ACTION_ABORT": {
            await openPath(driver, "/admin/orders?status=PAID");
            await waitForOrderListLoaded(driver);
            const menuBtns = await driver.findElements(
              By.css('table[aria-label="Danh sách đơn hàng"] tbody button[aria-haspopup="menu"]')
            );
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const actionItems = await driver.findElements(
              By.xpath('//*[@role="menuitem" and (contains(normalize-space(.), "Bắt đầu giao") or contains(normalize-space(.), "Đã thu tiền") or contains(normalize-space(.), "Đã giao"))]')
            );
            if (actionItems.length === 0) break;
            await actionItems[0].click();
            const cancelBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hủy" or normalize-space(.)="Hủy bỏ" or normalize-space(.)="Quay lại" or normalize-space(.)="Đóng"]')
            );
            await cancelBtn.click();
            break;
          }

          case "MENU_CANCEL_ORDER_ABORT": {
            await openPath(driver, "/admin/orders?status=CONFIRMED");
            await waitForOrderListLoaded(driver);
            const menuBtns = await driver.findElements(
              By.css('table[aria-label="Danh sách đơn hàng"] tbody button[aria-haspopup="menu"]')
            );
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const cancelItem = await waitForVisible(
              driver,
              By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Hủy đơn")]')
            );
            await cancelItem.click();
            const abortBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hủy bỏ" or normalize-space(.)="Quay lại"]')
            );
            await abortBtn.click();
            break;
          }

          case "STAFF_BLOCK_CANCEL_PAID": {
            await openPath(driver, "/admin/orders?status=PAID");
            await waitForOrderListLoaded(driver);
            const menuBtns = await driver.findElements(
              By.css('table[aria-label="Danh sách đơn hàng"] tbody button[aria-haspopup="menu"]')
            );
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const cancelItems = await driver.findElements(
              By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Hủy đơn")]')
            );
            assert.equal(
              cancelItems.length,
              0,
              "Nhân viên (STAFF) không được phép thấy nút Hủy đơn trên đơn đã thanh toán (PAID)"
            );
            break;
          }

          case "FILTER_PAYMENT_MOMO":
          case "FILTER_PAYMENT_ZALOPAY":
          case "FILTER_PAYMENT_ATM": {
            const cfg: Record<string, { optionText: string; code: string }> = {
              FILTER_PAYMENT_MOMO: { optionText: "Ví MoMo", code: "MOMO" },
              FILTER_PAYMENT_ZALOPAY: { optionText: "ZaloPay", code: "ZALOPAY" },
              FILTER_PAYMENT_ATM: { optionText: "Thẻ ATM", code: "ATM" },
            };
            const { optionText, code } = cfg[tc.action];
            const trigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo phương thức thanh toán"]')
            );
            await trigger.click();
            const opt = await waitForVisible(
              driver,
              By.xpath(`//*[@role="option" and contains(normalize-space(.), "${optionText}")]`)
            );
            await opt.click();
            await waitForOrderListLoaded(driver);
            const url = await driver.getCurrentUrl();
            assert.ok(url.includes(`paymentMethod=${code}`), `URL phải chứa paymentMethod=${code}: ${url}`);
            const rows = await driver.findElements(
              By.css('table[aria-label="Danh sách đơn hàng"] tbody tr')
            );
            for (const row of rows) {
              const text = await row.getText();
              if (text.includes("Không có đơn hàng")) break;
              assert.ok(text.includes(code), `Dòng đơn hàng không khớp bộ lọc ${code}: "${text}"`);
            }
            break;
          }

          case "FILTER_PAYMENT_ALL": {
            await openPath(driver, "/admin/orders?paymentMethod=COD");
            await waitForOrderListLoaded(driver);
            const trigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo phương thức thanh toán"]')
            );
            await trigger.click();
            const allOpt = await waitForVisible(
              driver,
              By.xpath('//*[@role="option" and contains(normalize-space(.), "Tất cả PTTT")]')
            );
            await allOpt.click();
            await waitForOrderListLoaded(driver);
            const url = await driver.getCurrentUrl();
            assert.ok(!url.includes("paymentMethod="), `URL không được còn paymentMethod: ${url}`);
            break;
          }

          case "FILTER_BRANCH_ALL": {
            const trigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo chi nhánh"]')
            );
            await trigger.click();
            const options = await driver.findElements(By.css('[role="option"]'));
            assert.ok(options.length >= 2, "Cần ít nhất 1 chi nhánh");
            await options[1].click();
            await waitForOrderListLoaded(driver);

            await trigger.click();
            const allOpt = await waitForVisible(
              driver,
              By.xpath('//*[@role="option" and contains(normalize-space(.), "Tất cả chi nhánh")]')
            );
            await allOpt.click();
            await waitForOrderListLoaded(driver);
            const url = await driver.getCurrentUrl();
            assert.ok(!url.includes("branchId="), `URL không được còn branchId: ${url}`);
            const branchHeader = await driver.findElements(
              By.xpath('//table[@aria-label="Danh sách đơn hàng"]//th[normalize-space(.)="Chi nhánh"]')
            );
            assert.ok(branchHeader.length > 0, "Cột Chi nhánh phải hiển thị lại khi chọn Tất cả chi nhánh");
            break;
          }

          case "FILTER_BRANCH_RESET_PAGE": {
            await openPath(driver, "/admin/orders?page=2");
            await waitForOrderListLoaded(driver);
            const trigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo chi nhánh"]')
            );
            await trigger.click();
            const options = await driver.findElements(By.css('[role="option"]'));
            assert.ok(options.length >= 2, "Cần ít nhất 1 chi nhánh");
            await options[1].click();
            await waitForOrderListLoaded(driver);
            const url = await driver.getCurrentUrl();
            assert.ok(url.includes("branchId="), `URL phải chứa branchId: ${url}`);
            assert.ok(!url.includes("page=2"), `Đổi chi nhánh phải reset về trang 1, URL hiện tại: ${url}`);
            break;
          }

          case "FILTER_DATE_VALID_RANGE": {
            const today = new Date();
            const from = new Date(today);
            from.setDate(from.getDate() - 30);
            const fmt = (d: Date) =>
              `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            await openPath(driver, `/admin/orders?fromDate=${fmt(from)}&toDate=${fmt(today)}`);
            await waitForOrderListLoaded(driver);
            const errorBanner = await driver.findElements(
              By.xpath('//*[contains(normalize-space(.), "Khoảng ngày không hợp lệ")]')
            );
            assert.equal(errorBanner.length, 0, "Khoảng ngày hợp lệ 30 ngày không được báo lỗi");
            break;
          }

          case "FILTER_DATE_SINGLE_DAY": {
            const d = new Date();
            const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            await openPath(driver, `/admin/orders?fromDate=${todayStr}&toDate=${todayStr}`);
            await waitForOrderListLoaded(driver);
            const errorBanner = await driver.findElements(
              By.xpath('//*[contains(normalize-space(.), "Khoảng ngày không hợp lệ")]')
            );
            assert.equal(errorBanner.length, 0, "Khoảng ngày 1 ngày (hôm nay) không được báo lỗi");
            break;
          }

          case "FILTER_DATE_FUTURE_EMPTY": {
            await openPath(driver, "/admin/orders?fromDate=2030-01-01&toDate=2030-12-31");
            await waitForOrderListLoaded(driver);
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không có đơn hàng nào phù hợp bộ lọc")]')
            );
            break;
          }

          case "FILTER_DATE_CLEAR": {
            await openPath(driver, "/admin/orders?fromDate=2026-01-01&toDate=2026-12-31");
            await waitForOrderListLoaded(driver);
            const clearDateBtn = await waitForVisible(
              driver,
              By.css('[aria-label="Xoá khoảng ngày"]')
            );
            await clearDateBtn.click();
            await waitForOrderListLoaded(driver);
            const url = await driver.getCurrentUrl();
            assert.ok(
              !url.includes("fromDate=") && !url.includes("toDate="),
              `URL vẫn còn fromDate/toDate sau khi xóa khoảng ngày: ${url}`
            );
            break;
          }

          case "FILTER_COMBINED": {
            const paidTab = await waitForVisible(
              driver,
              By.xpath('//*[@role="tablist" and @aria-label="Lọc đơn theo trạng thái"]//button[@role="tab" and normalize-space(.)="Đã thanh toán"]')
            );
            await paidTab.click();
            await waitForOrderListLoaded(driver);

            const branchTrigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo chi nhánh"]')
            );
            await branchTrigger.click();
            const branchOpts = await driver.findElements(By.css('[role="option"]'));
            assert.ok(branchOpts.length >= 2, "Cần ít nhất 1 chi nhánh");
            await branchOpts[1].click();
            await waitForOrderListLoaded(driver);

            const payTrigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Lọc theo phương thức thanh toán"]')
            );
            await payTrigger.click();
            const codOpt = await waitForVisible(
              driver,
              By.xpath('//*[@role="option" and contains(normalize-space(.), "COD")]')
            );
            await codOpt.click();
            await waitForOrderListLoaded(driver);

            const url = await driver.getCurrentUrl();
            assert.ok(
              url.includes("status=PAID") && url.includes("branchId=") && url.includes("paymentMethod=COD"),
              `URL phải giữ đủ 3 bộ lọc kết hợp, thực tế: ${url}`
            );
            break;
          }

          default:
            throw new Error(`Chưa hỗ trợ hành động "${tc.action}" trong admin-order.selenium.test.ts`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_order_${tc.id}`);
        throw err;
      }
    });
  }
});
