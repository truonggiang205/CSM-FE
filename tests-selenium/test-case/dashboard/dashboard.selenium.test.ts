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

interface DashboardTestCase {
  id: string;
  name: string;
  email: string;
  password: string;
  action: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_Dashboard.xlsx");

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

async function waitForDashboardLoaded(driver: WebDriver): Promise<void> {
  await waitForVisible(driver, By.xpath('//h1[contains(normalize-space(.), "Tổng quan")]'));
  await driver.wait(async () => {
    const skeletons = await driver.findElements(By.css(".animate-pulse"));
    return skeletons.length === 0;
  }, SELENIUM_CONFIG.timeoutMs, "Dashboard tải dữ liệu quá thời gian chờ");
}

async function loadTestCases(): Promise<DashboardTestCase[]> {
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

describe("Tổng quan / Dashboard (/admin) (Data-Driven từ TestCase_Dashboard.xlsx)", () => {
  let driver: WebDriver;
  let currentLoggedEmail = "";

  async function ensureLoggedIn(email: string, password: string): Promise<void> {
    if (currentLoggedEmail === email) {
      await openPath(driver, "/admin");
      return;
    }
    await loginAs(driver, email, password);
    currentLoggedEmail = email;
    const url = await driver.getCurrentUrl();
    if (!url.includes("/admin")) {
      await openPath(driver, "/admin");
    }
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
          await loginAs(driver, tc.email, tc.password);
          currentLoggedEmail = tc.email;
          await openPath(driver, "/admin");
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return !url.includes("/admin");
          }, SELENIUM_CONFIG.timeoutMs, "Khách hàng vẫn truy cập được vào /admin");
          return;
        }

        await ensureLoggedIn(tc.email, tc.password);
        await waitForDashboardLoaded(driver);

        switch (tc.action) {
          case "ADMIN_LAYOUT": {
            const bodyText = await driver.findElement(By.tagName("body")).getText();
            for (const label of [
              "Đơn hôm nay",
              "Cần xử lý",
              "Doanh thu hôm nay",
              "Sắp hết hàng",
              "Đơn cần xử lý",
            ]) {
              assert.ok(bodyText.includes(label), `Thiếu thành phần "${label}" trên Dashboard Admin`);
            }
            const branchFilter = await driver.findElements(By.css('button[aria-label="Chọn chi nhánh"]'));
            assert.ok(branchFilter.length > 0, "Admin phải thấy bộ lọc chọn chi nhánh");
            const chartTitle = await driver.findElements(By.id("chart-title"));
            assert.ok(chartTitle.length > 0, "Admin phải thấy biểu đồ doanh thu/số đơn");
            break;
          }

          case "MANAGER_LAYOUT": {
            const bodyText = await driver.findElement(By.tagName("body")).getText();
            assert.ok(bodyText.includes("Doanh thu hôm nay"), "Quản lý chi nhánh phải thấy 4 thẻ KPI (gồm Doanh thu hôm nay)");
            const chartTitle = await driver.findElements(By.id("chart-title"));
            assert.ok(chartTitle.length > 0, "Quản lý chi nhánh phải thấy biểu đồ");
            const branchFilter = await driver.findElements(By.css('button[aria-label="Chọn chi nhánh"]'));
            assert.equal(branchFilter.length, 0, "Quản lý chi nhánh không được thấy dropdown đổi chi nhánh");
            break;
          }

          case "STAFF_LAYOUT": {
            const bodyText = await driver.findElement(By.tagName("body")).getText();
            assert.ok(bodyText.includes("Đơn hôm nay"), "Nhân viên phải thấy thẻ Đơn hôm nay");
            assert.ok(!bodyText.includes("Doanh thu hôm nay"), "Nhân viên không được thấy thẻ Doanh thu hôm nay");
            const chartTitle = await driver.findElements(By.id("chart-title"));
            assert.equal(chartTitle.length, 0, "Nhân viên không được thấy biểu đồ báo cáo doanh thu");
            const branchFilter = await driver.findElements(By.css('button[aria-label="Chọn chi nhánh"]'));
            assert.equal(branchFilter.length, 0, "Nhân viên không được thấy dropdown đổi chi nhánh");
            break;
          }

          case "FILTER_BRANCH": {
            const trigger = await waitForVisible(driver, By.css('button[aria-label="Chọn chi nhánh"]'));
            await trigger.click();
            const options = await driver.findElements(By.css('[role="option"]'));
            assert.ok(options.length >= 2, "Cần ít nhất 1 chi nhánh ngoài 'Toàn chuỗi'");
            const branchLabel = (await options[1].getText()).trim();
            await options[1].click();
            await driver.wait(async () => {
              const text = await driver.findElement(By.tagName("body")).getText();
              return text.includes(`Quản lý tổng quan ${branchLabel}`);
            }, SELENIUM_CONFIG.timeoutMs, `Phụ đề không cập nhật theo chi nhánh "${branchLabel}"`);
            break;
          }

          case "FILTER_ALL_BRANCHES": {
            const trigger = await waitForVisible(driver, By.css('button[aria-label="Chọn chi nhánh"]'));
            await trigger.click();
            const allOpt = await waitForVisible(driver, By.xpath('//*[@role="option" and contains(normalize-space(.), "Toàn chuỗi")]'));
            await allOpt.click();
            await driver.wait(async () => {
              const text = await driver.findElement(By.tagName("body")).getText();
              return text.includes("Quản lý tổng quan toàn bộ chuỗi cửa hàng của hệ thống");
            }, SELENIUM_CONFIG.timeoutMs, "Phụ đề không quay về Toàn chuỗi");
            break;
          }

          case "REFRESH_DATA": {
            const refreshBtn = await waitForVisible(
              driver,
              By.xpath('//button[contains(normalize-space(.), "Làm mới") or @aria-label="Làm mới"]')
            );
            await refreshBtn.click();
            await waitForDashboardLoaded(driver);
            break;
          }

          case "CHART_METRIC_ORDERS": {
            const btn = await waitForVisible(
              driver,
              By.xpath('//*[@aria-label="Chỉ số biểu đồ"]//button[normalize-space(.)="Số đơn"]')
            );
            await btn.click();
            assert.equal(await btn.getAttribute("aria-pressed"), "true", "Nút Số đơn phải ở trạng thái active");
            const titleText = (await driver.findElement(By.id("chart-title")).getText()).toLowerCase();
            assert.ok(titleText.includes("đơn"), `Tiêu đề biểu đồ chưa chuyển sang Số đơn: "${titleText}"`);
            break;
          }

          case "CHART_METRIC_REVENUE": {
            const btn = await waitForVisible(
              driver,
              By.xpath('//*[@aria-label="Chỉ số biểu đồ"]//button[normalize-space(.)="Doanh thu"]')
            );
            await btn.click();
            assert.equal(await btn.getAttribute("aria-pressed"), "true", "Nút Doanh thu phải ở trạng thái active");
            const titleText = (await driver.findElement(By.id("chart-title")).getText()).toLowerCase();
            assert.ok(titleText.includes("doanh thu"), `Tiêu đề biểu đồ chưa chuyển sang Doanh thu: "${titleText}"`);
            break;
          }

          case "CHART_PERIOD_7_DAYS":
          case "CHART_PERIOD_30_DAYS":
          case "CHART_PERIOD_12_MONTHS": {
            const labelMap: Record<string, string> = {
              CHART_PERIOD_7_DAYS: "7 ngày",
              CHART_PERIOD_30_DAYS: "30 ngày",
              CHART_PERIOD_12_MONTHS: "12 tháng",
            };
            const label = labelMap[tc.action];
            const btn = await waitForVisible(
              driver,
              By.xpath(`//*[@aria-label="Khoảng thời gian"]//button[normalize-space(.)="${label}"]`)
            );
            await btn.click();
            assert.equal(await btn.getAttribute("aria-pressed"), "true", `Nút "${label}" phải active`);
            const titleText = (await driver.findElement(By.id("chart-title")).getText()).toLowerCase();
            assert.ok(titleText.includes(label.toLowerCase()), `Tiêu đề biểu đồ không khớp "${label}": "${titleText}"`);
            break;
          }

          case "CHART_PERIOD_CUSTOM": {
            const btn = await waitForVisible(
              driver,
              By.xpath('//*[@aria-label="Khoảng thời gian"]//button[normalize-space(.)="Tùy chọn"]')
            );
            await btn.click();
            assert.equal(await btn.getAttribute("aria-pressed"), "true", "Nút Tùy chọn phải active");
            const pickerTrigger = await waitForVisible(
              driver,
              By.css('button[aria-label="Chọn khoảng ngày cho biểu đồ"]')
            );
            await pickerTrigger.click();
            assert.equal(
              await pickerTrigger.getAttribute("aria-expanded"),
              "true",
              "Bấm ô chọn khoảng ngày phải mở lịch (aria-expanded=true)"
            );
            await waitForVisible(driver, By.css('button[aria-label="Tháng trước"]'));
            break;
          }

          case "CHART_ORDERS_30_DAYS":
          case "CHART_ORDERS_12_MONTHS": {
            const periodLabel = tc.action === "CHART_ORDERS_30_DAYS" ? "30 ngày" : "12 tháng";
            const ordersBtn = await waitForVisible(
              driver,
              By.xpath('//*[@aria-label="Chỉ số biểu đồ"]//button[normalize-space(.)="Số đơn"]')
            );
            await ordersBtn.click();
            const periodBtn = await waitForVisible(
              driver,
              By.xpath(`//*[@aria-label="Khoảng thời gian"]//button[normalize-space(.)="${periodLabel}"]`)
            );
            await periodBtn.click();
            assert.equal(await ordersBtn.getAttribute("aria-pressed"), "true", "Nút Số đơn phải active");
            assert.equal(await periodBtn.getAttribute("aria-pressed"), "true", `Nút "${periodLabel}" phải active`);
            const titleText = (await driver.findElement(By.id("chart-title")).getText()).toLowerCase();
            assert.ok(
              titleText.includes("đơn") && titleText.includes(periodLabel.toLowerCase()),
              `Tiêu đề biểu đồ không khớp Số đơn + ${periodLabel}: "${titleText}"`
            );
            break;
          }

          case "URGENT_PAGE_SIZE": {
            const rows = await driver.findElements(
              By.css('section[aria-labelledby="urgent-orders-title"] tbody tr')
            );
            assert.ok(rows.length <= 5, `Bảng Đơn cần xử lý hiển thị ${rows.length} dòng (vượt quá 5)`);
            break;
          }

          case "URGENT_PAGINATION": {
            const nextBtns = await driver.findElements(
              By.css('section[aria-labelledby="urgent-orders-title"] button[aria-label="Trang tiếp theo"]')
            );
            if (nextBtns.length === 0 || !(await nextBtns[0].isEnabled())) break;

            const firstRowPage1 = await driver
              .findElement(By.css('section[aria-labelledby="urgent-orders-title"] tbody tr'))
              .getText();
            await nextBtns[0].click();
            await driver.wait(async () => {
              const firstRowPage2 = await driver
                .findElement(By.css('section[aria-labelledby="urgent-orders-title"] tbody tr'))
                .getText();
              return firstRowPage2 !== firstRowPage1;
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Trang tiếp theo (>) nhưng danh sách đơn không đổi");

            const prevBtn = await waitForVisible(
              driver,
              By.css('section[aria-labelledby="urgent-orders-title"] button[aria-label="Trang trước"]')
            );
            await prevBtn.click();
            await driver.wait(async () => {
              const firstRowBack = await driver
                .findElement(By.css('section[aria-labelledby="urgent-orders-title"] tbody tr'))
                .getText();
              return firstRowBack === firstRowPage1;
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Trang trước (<) không quay lại đúng trang 1");
            break;
          }

          case "URGENT_PAGINATION_FIRST_LAST": {
            const lastBtns = await driver.findElements(
              By.css('section[aria-labelledby="urgent-orders-title"] button[aria-label="Trang cuối cùng"]')
            );
            if (lastBtns.length === 0 || !(await lastBtns[0].isEnabled())) break;

            await lastBtns[0].click();
            const pageInput = await waitForVisible(
              driver,
              By.css('section[aria-labelledby="urgent-orders-title"] input[aria-label="Số trang hiện tại"]')
            );
            const lastPageVal = Number(await pageInput.getAttribute("value"));
            assert.ok(lastPageVal >= 2, `Bấm Trang cuối (>>) nhưng số trang vẫn là ${lastPageVal}`);

            const firstBtn = await waitForVisible(
              driver,
              By.css('section[aria-labelledby="urgent-orders-title"] button[aria-label="Trang đầu tiên"]')
            );
            await firstBtn.click();
            assert.equal(await pageInput.getAttribute("value"), "1", "Bấm Trang đầu (<<) không quay về trang 1");
            break;
          }

          case "URGENT_PAGINATION_INPUT": {
            const nextBtns = await driver.findElements(
              By.css('section[aria-labelledby="urgent-orders-title"] button[aria-label="Trang tiếp theo"]')
            );
            if (nextBtns.length === 0 || !(await nextBtns[0].isEnabled())) break;

            const pageInput = await waitForVisible(
              driver,
              By.css('section[aria-labelledby="urgent-orders-title"] input[aria-label="Số trang hiện tại"]')
            );
            await pageInput.click();
            await pageInput.sendKeys(Key.chord(Key.CONTROL, "a"), "2", Key.ENTER);
            await driver.wait(async () => {
              return (await pageInput.getAttribute("value")) === "2";
            }, SELENIUM_CONFIG.timeoutMs, "Nhập số trang 2 + Enter không chuyển sang trang 2");
            break;
          }

          case "URGENT_OPEN_DRAWER": {
            const orderBtns = await driver.findElements(
              By.css('section[aria-labelledby="urgent-orders-title"] button[aria-label^="Xem chi tiết đơn #"]')
            );
            if (orderBtns.length === 0) break;
            await orderBtns[0].click();
            const drawerHeading = await waitForVisible(
              driver,
              By.xpath('//*[contains(translate(normalize-space(.), "chi tiết đơn hàng", "CHI TIẾT ĐƠN HÀNG"), "CHI TIẾT ĐƠN HÀNG")]')
            );
            assert.ok(await drawerHeading.isDisplayed(), "Ngăn kéo Chi tiết đơn hàng không hiển thị");
            const closeBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Đóng"]')
            );
            await closeBtn.click();
            break;
          }

          case "URGENT_START_DELIVERY_DIALOG": {
            const deliveryBtns = await driver.findElements(
              By.xpath('//section[@aria-labelledby="urgent-orders-title"]//button[contains(normalize-space(.), "Bắt đầu giao")]')
            );
            if (deliveryBtns.length === 0) break;
            await deliveryBtns[0].click();
            const cancelBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hủy" or normalize-space(.)="Quay lại" or normalize-space(.)="Đóng"]')
            );
            await cancelBtn.click();
            break;
          }

          case "URGENT_COLLECT_PAYMENT_DIALOG": {
            const collectBtns = await driver.findElements(
              By.xpath('//section[@aria-labelledby="urgent-orders-title"]//button[contains(normalize-space(.), "Đã thu tiền")]')
            );
            if (collectBtns.length === 0) break;
            await collectBtns[0].click();
            const cancelBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Quay lại" or normalize-space(.)="Hủy" or normalize-space(.)="Đóng"]')
            );
            await cancelBtn.click();
            break;
          }

          case "LINK_ALL_ORDERS": {
            const link = await waitForVisible(
              driver,
              By.css('section[aria-labelledby="urgent-orders-title"] a[href="/admin/orders"]')
            );
            await link.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.includes("/admin/orders");
            }, SELENIUM_CONFIG.timeoutMs, "Không chuyển sang /admin/orders");

            await driver.navigate().back();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.endsWith("/admin") || url.endsWith("/admin/");
            }, SELENIUM_CONFIG.timeoutMs, "Không quay lại được /admin từ /admin/orders");
            await waitForDashboardLoaded(driver);
            break;
          }

          case "LOW_STOCK_PAGE_SIZE": {
            const items = await driver.findElements(
              By.css('section[aria-labelledby="stock-alerts-title"] ul > li')
            );
            assert.ok(items.length <= 5, `Bảng Sắp hết hàng hiển thị ${items.length} mục (vượt quá 5)`);
            break;
          }

          case "LOW_STOCK_BADGES_AND_RESTOCK_BTN": {
            const items = await driver.findElements(
              By.css('section[aria-labelledby="stock-alerts-title"] ul > li')
            );
            if (items.length === 0) break;
            for (const item of items) {
              const text = await item.getText();
              assert.ok(
                text.includes("Hết hàng") || /Còn \d+/.test(text),
                `Mục Sắp hết hàng thiếu badge trạng thái: "${text}"`
              );
              const restockBtn = await item.findElements(
                By.xpath('.//button[contains(normalize-space(.), "Nhập")]')
              );
              assert.ok(restockBtn.length > 0, `Thiếu nút '+ Nhập' trên mục: "${text}"`);
            }
            break;
          }

          case "LINK_INVENTORY": {
            const link = await waitForVisible(
              driver,
              By.css('section[aria-labelledby="stock-alerts-title"] a[href="/admin/inventory"]')
            );
            await link.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.includes("/admin/inventory");
            }, SELENIUM_CONFIG.timeoutMs, "Không chuyển sang /admin/inventory");

            await driver.navigate().back();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.endsWith("/admin") || url.endsWith("/admin/");
            }, SELENIUM_CONFIG.timeoutMs, "Không quay lại được /admin từ /admin/inventory");
            await waitForDashboardLoaded(driver);
            break;
          }

          case "RESTOCK_AND_RETURN": {
            const restockBtns = await driver.findElements(
              By.xpath('//section[@aria-labelledby="stock-alerts-title"]//button[contains(normalize-space(.), "Nhập")]')
            );
            if (restockBtns.length === 0) break;
            await restockBtns[0].click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.includes("/admin/inventory/restock") && url.includes("productId=");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm Nhập không chuyển sang /admin/inventory/restock kèm productId");

            // Bấm nút Quay lại ngay trên trang Nhập kho (không bấm menu sidebar)
            const backBtn = await waitForVisible(
              driver,
              By.css('button[aria-label^="Quay lại"]')
            );
            await backBtn.click();

            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return !url.includes("/admin/inventory/restock");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm nút Quay lại nhưng vẫn đứng ở trang /admin/inventory/restock");

            const urlAfterBack = await driver.getCurrentUrl();
            assert.ok(
              urlAfterBack.endsWith("/admin") || urlAfterBack.endsWith("/admin/"),
              `Bấm nút Quay lại từ Nhập kho phải về lại Dashboard (/admin), nhưng đang chuyển sang: ${urlAfterBack}`
            );
            await waitForDashboardLoaded(driver);
            break;
          }

          case "KPI_TODAY_ORDERS_RETURN":
          case "KPI_PROCESSING_RETURN":
          case "KPI_LOW_STOCK_RETURN": {
            const cfg: Record<string, { label: string; expectedUrl: string }> = {
              KPI_TODAY_ORDERS_RETURN: { label: "Đơn hôm nay", expectedUrl: "/admin/orders" },
              KPI_PROCESSING_RETURN: { label: "Cần xử lý", expectedUrl: "/admin/orders?status=PENDING" },
              KPI_LOW_STOCK_RETURN: { label: "Sắp hết / hết hàng", expectedUrl: "/admin/inventory" },
            };
            const { label, expectedUrl } = cfg[tc.action];
            const cardLink = await waitForVisible(
              driver,
              By.xpath(`//a[.//p[normalize-space(.)="${label}"]]`)
            );
            await cardLink.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.includes(expectedUrl);
            }, SELENIUM_CONFIG.timeoutMs, `Bấm thẻ "${label}" không chuyển sang "${expectedUrl}"`);

            await driver.navigate().back();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.endsWith("/admin") || url.endsWith("/admin/");
            }, SELENIUM_CONFIG.timeoutMs, `Không quay lại được /admin sau khi bấm thẻ "${label}"`);
            await waitForDashboardLoaded(driver);
            break;
          }

          case "URGENT_MENU_VIEW_DETAIL": {
            const menuBtns = await driver.findElements(
              By.css('section[aria-labelledby="urgent-orders-title"] tbody tr button[aria-haspopup="menu"]')
            );
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const viewItem = await waitForVisible(
              driver,
              By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Xem chi tiết")]')
            );
            await viewItem.click();

            await waitForVisible(
              driver,
              By.xpath('//*[contains(translate(normalize-space(.), "chi tiết đơn hàng", "CHI TIẾT ĐƠN HÀNG"), "CHI TIẾT ĐƠN HÀNG")]')
            );
            const bodyText = await driver.findElement(By.tagName("body")).getText();
            for (const field of ["Chi nhánh", "Ngày đặt hàng", "Phương thức thanh toán", "Khách hàng"]) {
              assert.ok(bodyText.includes(field), `Drawer chi tiết đơn thiếu mục "${field}"`);
            }
            const closeBtn = await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Đóng"]'));
            await closeBtn.click();
            break;
          }

          case "URGENT_MENU_CANCEL_ABORT": {
            const menuBtns = await driver.findElements(
              By.css('section[aria-labelledby="urgent-orders-title"] tbody tr button[aria-haspopup="menu"]')
            );
            if (menuBtns.length === 0) break;
            await menuBtns[0].click();
            const cancelItems = await driver.findElements(
              By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Hủy đơn")]')
            );
            if (cancelItems.length === 0) break;
            await cancelItems[0].click();

            const backBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Quay lại" or normalize-space(.)="Hủy" or normalize-space(.)="Đóng"]')
            );
            await backBtn.click();
            break;
          }

          case "STAFF_BLOCK_CANCEL_PAID": {
            const rows = await driver.findElements(
              By.css('section[aria-labelledby="urgent-orders-title"] tbody tr')
            );
            for (const row of rows) {
              const rowText = await row.getText();
              const isPaidRow =
                rowText.includes("Đã thanh toán") ||
                rowText.includes("Bắt đầu giao") ||
                rowText.includes("Đã giao");
              if (!isPaidRow) continue;

              const menuBtn = await row.findElement(By.css('button[aria-haspopup="menu"]'));
              await menuBtn.click();
              const cancelItems = await driver.findElements(
                By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Hủy đơn")]')
              );
              assert.equal(
                cancelItems.length,
                0,
                "Nhân viên (STAFF) không được phép thấy nút Hủy đơn trên đơn đã thanh toán"
              );
              break;
            }
            break;
          }

          case "DELIVERY_PROOF_REQUIRED_BLOCK": {
            const deliveryBtns = await driver.findElements(
              By.xpath('//section[@aria-labelledby="urgent-orders-title"]//button[contains(normalize-space(.), "Bắt đầu giao")]')
            );
            if (deliveryBtns.length === 0) break;
            await deliveryBtns[0].click();

            const submitProofBtns = await driver.findElements(
              By.xpath('//div[@role="dialog"]//button[contains(normalize-space(.), "Bắt đầu giao") or contains(normalize-space(.), "Xác nhận")]')
            );
            if (submitProofBtns.length > 0) {
              assert.equal(
                await submitProofBtns[0].isEnabled(),
                false,
                "Nút xác nhận bắt đầu giao phải bị khóa (disabled) khi chưa tải ảnh minh chứng"
              );
            }
            const cancelBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hủy" or normalize-space(.)="Quay lại" or normalize-space(.)="Đóng"]')
            );
            await cancelBtn.click();
            break;
          }

          case "URGENT_COMPLETE_DELIVERY_DIALOG": {
            const shippedBtns = await driver.findElements(
              By.xpath('//section[@aria-labelledby="urgent-orders-title"]//button[normalize-space(.)="Đã giao"]')
            );
            if (shippedBtns.length === 0) break;
            await shippedBtns[0].click();
            const cancelBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hủy" or normalize-space(.)="Quay lại" or normalize-space(.)="Đóng"]')
            );
            await cancelBtn.click();
            break;
          }

          case "DRAWER_ACTION_AND_CANCEL_ABORT": {
            const orderBtns = await driver.findElements(
              By.css('section[aria-labelledby="urgent-orders-title"] button[aria-label^="Xem chi tiết đơn #"]')
            );
            if (orderBtns.length === 0) break;
            await orderBtns[0].click();
            await waitForVisible(
              driver,
              By.xpath('//*[contains(translate(normalize-space(.), "chi tiết đơn hàng", "CHI TIẾT ĐƠN HÀNG"), "CHI TIẾT ĐƠN HÀNG")]')
            );

            const drawerCancelBtns = await driver.findElements(
              By.xpath('//button[contains(normalize-space(.), "Hủy đơn")]')
            );
            if (drawerCancelBtns.length > 0) {
              await drawerCancelBtns[0].click();
              const backBtn = await waitForVisible(
                driver,
                By.xpath('//button[normalize-space(.)="Quay lại" or normalize-space(.)="Hủy"]')
              );
              await backBtn.click();
            }
            const closeBtn = await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Đóng"]'));
            await closeBtn.click();
            break;
          }

          case "MANAGER_LINKS_ORDERS_INVENTORY":
          case "STAFF_LINKS_ORDERS_INVENTORY": {
            const allOrdersLink = await waitForVisible(
              driver,
              By.css('section[aria-labelledby="urgent-orders-title"] a[href="/admin/orders"]')
            );
            await allOrdersLink.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.includes("/admin/orders");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm 'Xem tất cả' không chuyển sang /admin/orders");

            await openPath(driver, "/admin");
            await waitForDashboardLoaded(driver);

            const inventoryLink = await waitForVisible(
              driver,
              By.css('section[aria-labelledby="stock-alerts-title"] a[href="/admin/inventory"]')
            );
            await inventoryLink.click();
            await driver.wait(async () => {
              const url = await driver.getCurrentUrl();
              return url.includes("/admin/inventory");
            }, SELENIUM_CONFIG.timeoutMs, "Bấm 'Tồn kho' không chuyển sang /admin/inventory");
            break;
          }

          default:
            throw new Error(`Chưa hỗ trợ hành động "${tc.action}" trong dashboard.selenium.test.ts`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `dashboard_${tc.id}`);
        throw err;
      }
    });
  }
});
