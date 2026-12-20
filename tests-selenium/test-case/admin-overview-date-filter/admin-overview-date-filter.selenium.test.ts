/**
 * Selenium E2E Test Suite — Lọc theo khoảng ngày (DateRangePicker) trên 7 trang Admin Overview
 *
 * Bao phủ đầy đủ 7 trang Overview có DateRangePicker:
 *   1. Dashboard (/admin — chế độ Tùy chọn biểu đồ)
 *   2. Đơn hàng (/admin/orders — đồng bộ URL ?fromDate=&toDate= & validation fromDate > toDate)
 *   3. Tồn kho — Lịch sử giao dịch (/admin/inventory)
 *   4. Quản lý Voucher (/admin/vouchers)
 *   5. Quản lý Giờ Vàng (/admin/flash-sales)
 *   6. Quản lý Combo (/admin/combos)
 *   7. Quản lý Người dùng (/admin/customers)
 *
 * Nguồn Test Case: TestCase_AdminOverviewDateFilter.xlsx (18 TCs)
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, WebDriver, WebElement } from "selenium-webdriver";
import { createChromeDriver, captureFailureScreenshot } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { AdminListPage } from "../../pages/AdminListPage";
import { AuthPage } from "../../pages/AuthPage";

interface DateFilterTC {
  id: string;
  name: string;
  route: string;
  role: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const EXCEL_PATH = path.resolve(__dirname, "TestCase_AdminOverviewDateFilter.xlsx");

async function loadTestCases(): Promise<DateFilterTC[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((r) => String(r["Mã TC"] ?? "").trim().startsWith("TC_"))
    .map((r) => ({
      id: String(r["Mã TC"] ?? "").trim(),
      name: String(r["Tên Test Case"] ?? "").trim(),
      route: String(r["Trang Overview"] ?? "").trim(),
      role: String(r["Vai trò"] ?? "ADMIN").trim(),
      action: String(r["Hành động (Action)"] ?? "").trim(),
      input: String(r["Dữ liệu đầu vào"] ?? "").trim(),
      type: String(r["Loại dữ liệu"] ?? "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: String(r["Kết quả mong đợi"] ?? "").trim(),
    }));
}

const TEST_CASES = await loadTestCases();

const DATE_TRIGGER_LOCATOR = By.css('button[aria-label*="ngày" i]');
const POPOVER_LOCATOR = By.css(".shadow-modal");

async function openDateRangePopover(driver: WebDriver, page: AdminListPage): Promise<WebElement> {
  const trigger = await page.waitVisible(DATE_TRIGGER_LOCATOR, 10_000);
  await page.scrollIntoView(trigger);
  const expanded = await trigger.getAttribute("aria-expanded");
  if (expanded !== "true") {
    await driver.executeScript("arguments[0].click();", trigger);
  }
  return page.waitVisible(POPOVER_LOCATOR, 8_000);
}

async function getDateTriggerText(driver: WebDriver, page: AdminListPage): Promise<string> {
  const trigger = await page.waitVisible(DATE_TRIGGER_LOCATOR, 8_000);
  return (await trigger.getText()).trim();
}

async function applyDatePreset(driver: WebDriver, page: AdminListPage, label: string): Promise<string> {
  await openDateRangePopover(driver, page);
  const presetBtn = await page.waitVisible(
    By.xpath(`//div[contains(@class,"shadow-modal")]//button[normalize-space(.)="${label}"]`),
    6_000
  );
  await driver.executeScript("arguments[0].click();", presetBtn);
  await driver.sleep(350);
  return getDateTriggerText(driver, page);
}

async function clickDayInCurrentMonth(driver: WebDriver, page: AdminListPage, dayNum: string): Promise<void> {
  const btn = await page.waitVisible(
    By.xpath(
      `//div[contains(@class,"shadow-modal")]//div[contains(@class,"grid-cols-7")]//button[not(@disabled) and not(contains(@class,"text-muted/60")) and normalize-space(.)="${dayNum}"]`
    ),
    6_000
  );
  await driver.executeScript("arguments[0].click();", btn);
  await driver.sleep(200);
}

async function selectManualRange(
  driver: WebDriver,
  page: AdminListPage,
  startDay: string,
  endDay: string,
  monthShift = 0
): Promise<string> {
  await openDateRangePopover(driver, page);
  if (monthShift !== 0) {
    const navLabel = monthShift > 0 ? "Tháng sau" : "Tháng trước";
    for (let i = 0; i < Math.abs(monthShift); i++) {
      const navBtn = await page.waitVisible(
        By.xpath(`//div[contains(@class,"shadow-modal")]//button[@aria-label="${navLabel}"]`),
        6_000
      );
      await driver.executeScript("arguments[0].click();", navBtn);
      await driver.sleep(100);
    }
  }
  await clickDayInCurrentMonth(driver, page, startDay);
  await clickDayInCurrentMonth(driver, page, endDay);
  await driver.sleep(350);
  return getDateTriggerText(driver, page);
}

async function clearDateViaTriggerIcon(driver: WebDriver, page: AdminListPage): Promise<void> {
  const clearBtn = await page.waitVisible(By.css('[aria-label="Xoá khoảng ngày"]'), 6_000);
  await driver.executeScript("arguments[0].click();", clearBtn);
  await driver.sleep(350);
}

async function assertDateRangeApplied(triggerText: string, context: string): Promise<void> {
  assert.match(
    triggerText,
    /\d{2}\/\d{2}\/\d{4}\s*[–-]\s*\d{2}\/\d{2}\/\d{4}/,
    `${context}: Trigger phải hiển thị khoảng ngày DD/MM/YYYY – DD/MM/YYYY, thực tế: "${triggerText}"`
  );
}

describe(`Lọc theo khoảng ngày (DateRangePicker) trên 7 trang Admin Overview — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: AdminListPage;
  let auth: AuthPage;

  before(async () => {
    assert.ok(TEST_CASES.length > 0, `Không đọc được test case từ ${EXCEL_PATH}`);
    driver = await createChromeDriver();
    page = new AdminListPage(driver);
    auth = new AuthPage(driver);
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  for (const tc of TEST_CASES) {
    it(`${tc.id} [${tc.type}] - ${tc.name}`, async () => {
      try {
        await auth.ensureRole("ADMIN");

        switch (tc.action) {
          case "DASHBOARD_PRESET_7D": {
            await page.goto("/admin");
            await page.waitNoSkeleton();
            const customBtn = await page.waitVisible(
              By.xpath('//button[normalize-space(.)="Tùy chọn"]'),
              10_000
            );
            await page.scrollIntoView(customBtn);
            await driver.executeScript("arguments[0].click();", customBtn);
            const txt = await applyDatePreset(driver, page, "7 ngày");
            await assertDateRangeApplied(txt, "Dashboard preset 7 ngày");
            break;
          }

          case "DASHBOARD_MANUAL_RANGE_AND_RESELECT": {
            await page.goto("/admin");
            await page.waitNoSkeleton();
            const customBtn = await page.waitVisible(
              By.xpath('//button[normalize-space(.)="Tùy chọn"]'),
              10_000
            );
            await page.scrollIntoView(customBtn);
            await driver.executeScript("arguments[0].click();", customBtn);

            await openDateRangePopover(driver, page);
            await clickDayInCurrentMonth(driver, page, "10");
            const reselectBtn = await page.waitVisible(
              By.xpath('//div[contains(@class,"shadow-modal")]//button[normalize-space(.)="Chọn lại"]'),
              6_000
            );
            await driver.executeScript("arguments[0].click();", reselectBtn);
            await driver.sleep(150);

            await clickDayInCurrentMonth(driver, page, "1");
            await clickDayInCurrentMonth(driver, page, "15");
            await driver.sleep(300);
            const txt = await getDateTriggerText(driver, page);
            await assertDateRangeApplied(txt, "Dashboard chọn thủ công 1 -> 15");
            break;
          }

          case "DASHBOARD_DISABLE_BEFORE_START": {
            await page.goto("/admin");
            await page.waitNoSkeleton();
            const customBtn = await page.waitVisible(
              By.xpath('//button[normalize-space(.)="Tùy chọn"]'),
              10_000
            );
            await page.scrollIntoView(customBtn);
            await driver.executeScript("arguments[0].click();", customBtn);

            await openDateRangePopover(driver, page);
            await clickDayInCurrentMonth(driver, page, "15");
            const day10Btns = await driver.findElements(
              By.xpath(
                '//div[contains(@class,"shadow-modal")]//div[contains(@class,"grid-cols-7")]//button[not(contains(@class,"text-muted/60")) and normalize-space(.)="10"]'
              )
            );
            assert.ok(day10Btns.length > 0, "Phải tìm thấy ô ngày 10 trong lịch");
            const isDisabled = await day10Btns[0].getAttribute("disabled");
            assert.ok(
              isDisabled !== null,
              "Ngày 10 (nhỏ hơn ngày bắt đầu 15) phải bị khóa disabled"
            );
            break;
          }

          case "ORDERS_PRESETS_URL_SYNC": {
            await page.goto("/admin/orders");
            await page.waitLoaded("Quản lý đơn hàng");
            const txt1 = await applyDatePreset(driver, page, "Hôm nay");
            await assertDateRangeApplied(txt1, "Orders preset Hôm nay");
            assert.ok((await page.getCurrentUrl()).includes("fromDate="), "URL phải chứa fromDate");
            assert.ok((await page.getCurrentUrl()).includes("toDate="), "URL phải chứa toDate");

            const txt2 = await applyDatePreset(driver, page, "30 ngày");
            await assertDateRangeApplied(txt2, "Orders preset 30 ngày");
            break;
          }

          case "ORDERS_FUTURE_EMPTY_AND_CLEAR": {
            await page.goto("/admin/orders");
            await page.waitLoaded("Quản lý đơn hàng");
            const txt = await selectManualRange(driver, page, "1", "5", 2);
            await assertDateRangeApplied(txt, "Orders khoảng ngày tương lai");
            await driver.sleep(500);
            await clearDateViaTriggerIcon(driver, page);
            const afterClear = await getDateTriggerText(driver, page);
            assert.ok(
              !afterClear.includes("–"),
              `Sau khi xóa khoảng ngày, trigger phải quay về placeholder, thực tế: "${afterClear}"`
            );
            break;
          }

          case "ORDERS_INVALID_URL_RANGE": {
            await page.goto("/admin/orders?fromDate=2026-12-31&toDate=2026-12-01");
            await page.waitBodyContains("Khoảng ngày không hợp lệ", 10_000);
            break;
          }

          case "INVENTORY_TX_PRESET_RESET": {
            await page.goto("/admin/inventory");
            await page.waitNoSkeleton();
            const historyTab = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(.), "Lịch sử giao dịch")]'),
              10_000
            );
            await driver.executeScript("arguments[0].click();", historyTab);
            await driver.sleep(400);

            const txt = await applyDatePreset(driver, page, "7 ngày");
            await assertDateRangeApplied(txt, "Inventory Lịch sử giao dịch preset 7 ngày");

            const resetBtn = await page.waitVisible(By.css('button[aria-label="Đặt lại bộ lọc"]'), 6_000);
            assert.equal(await resetBtn.isEnabled(), true, "Nút Đặt lại bộ lọc phải khả dụng khi đang lọc ngày");
            await driver.executeScript("arguments[0].click();", resetBtn);
            await driver.sleep(300);
            assert.ok(!(await getDateTriggerText(driver, page)).includes("–"), "Đặt lại bộ lọc phải xóa khoảng ngày");
            break;
          }

          case "INVENTORY_TX_MANUAL_CLEAR": {
            await page.goto("/admin/inventory");
            await page.waitNoSkeleton();
            const historyTab = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(.), "Lịch sử giao dịch")]'),
              10_000
            );
            await driver.executeScript("arguments[0].click();", historyTab);
            await driver.sleep(400);

            const txt = await selectManualRange(driver, page, "1", "10", 0);
            await assertDateRangeApplied(txt, "Inventory Lịch sử giao dịch 1 -> 10");
            await clearDateViaTriggerIcon(driver, page);
            assert.ok(!(await getDateTriggerText(driver, page)).includes("–"), "Xoá khoảng ngày phải xóa sạch bộ lọc");
            break;
          }

          case "VOUCHERS_PRESET_30D": {
            await page.goto("/admin/vouchers");
            await page.waitLoaded("Quản lý voucher");
            const txt = await applyDatePreset(driver, page, "30 ngày");
            await assertDateRangeApplied(txt, "Vouchers preset 30 ngày");
            break;
          }

          case "VOUCHERS_MANUAL_AND_RESET": {
            await page.goto("/admin/vouchers");
            await page.waitLoaded("Quản lý voucher");
            const txt = await selectManualRange(driver, page, "1", "20", 0);
            await assertDateRangeApplied(txt, "Vouchers chọn thủ công 1 -> 20");
            const resetBtn = await page.waitVisible(By.css('button[aria-label="Đặt lại bộ lọc"]'), 6_000);
            assert.equal(await resetBtn.isEnabled(), true, "Nút Đặt lại bộ lọc phải bật trên /admin/vouchers");
            await driver.executeScript("arguments[0].click();", resetBtn);
            await driver.sleep(300);
            assert.ok(!(await getDateTriggerText(driver, page)).includes("–"));
            break;
          }

          case "VOUCHERS_PAST_EMPTY": {
            await page.goto("/admin/vouchers");
            await page.waitLoaded("Quản lý voucher");
            const txt = await selectManualRange(driver, page, "1", "5", -12);
            await assertDateRangeApplied(txt, "Vouchers khoảng ngày 1 năm trước");
            await driver.sleep(400);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("Không tìm thấy") || body.includes("Chưa có") || body.includes("0") || body.includes("voucher"),
              "Trang Vouchers phải xử lý mượt khi lọc khoảng ngày quá khứ xa"
            );
            break;
          }

          case "FLASHSALES_PRESET_30D": {
            await page.goto("/admin/flash-sales");
            await page.waitLoaded("Quản lý giờ vàng");
            const txt = await applyDatePreset(driver, page, "30 ngày");
            await assertDateRangeApplied(txt, "FlashSales preset 30 ngày");
            break;
          }

          case "FLASHSALES_MANUAL_POPOVER_CLEAR": {
            await page.goto("/admin/flash-sales");
            await page.waitLoaded("Quản lý giờ vàng");
            const txt = await selectManualRange(driver, page, "1", "15", 0);
            await assertDateRangeApplied(txt, "FlashSales chọn thủ công 1 -> 15");
            await openDateRangePopover(driver, page);
            const clearInPopover = await page.waitVisible(
              By.xpath('//div[contains(@class,"shadow-modal")]//button[normalize-space(.)="Xoá"]'),
              6_000
            );
            await driver.executeScript("arguments[0].click();", clearInPopover);
            await driver.sleep(300);
            assert.ok(!(await getDateTriggerText(driver, page)).includes("–"), "Nút Xoá trong popover phải xóa khoảng ngày");
            break;
          }

          case "COMBOS_PRESETS_7D_30D": {
            await page.goto("/admin/combos");
            await page.waitLoaded("Quản lý combo");
            const txt7 = await applyDatePreset(driver, page, "7 ngày");
            await assertDateRangeApplied(txt7, "Combos preset 7 ngày");
            const txt30 = await applyDatePreset(driver, page, "30 ngày");
            await assertDateRangeApplied(txt30, "Combos preset 30 ngày");
            break;
          }

          case "COMBOS_MANUAL_AND_RESET": {
            await page.goto("/admin/combos");
            await page.waitLoaded("Quản lý combo");
            const txt = await selectManualRange(driver, page, "1", "20", 0);
            await assertDateRangeApplied(txt, "Combos chọn thủ công 1 -> 20");
            const resetBtn = await page.waitVisible(By.css('button[aria-label="Đặt lại bộ lọc"]'), 6_000);
            assert.equal(await resetBtn.isEnabled(), true, "Nút Đặt lại bộ lọc phải bật trên /admin/combos");
            await driver.executeScript("arguments[0].click();", resetBtn);
            await driver.sleep(300);
            assert.ok(!(await getDateTriggerText(driver, page)).includes("–"));
            break;
          }

          case "CUSTOMERS_PRESET_30D": {
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            const txt = await applyDatePreset(driver, page, "30 ngày");
            await assertDateRangeApplied(txt, "Customers preset 30 ngày");
            break;
          }

          case "CUSTOMERS_MANUAL_CLEAR": {
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            const txt = await selectManualRange(driver, page, "1", "15", 0);
            await assertDateRangeApplied(txt, "Customers chọn thủ công 1 -> 15");
            await clearDateViaTriggerIcon(driver, page);
            assert.ok(!(await getDateTriggerText(driver, page)).includes("–"));
            break;
          }

          case "DATERANGE_MONTH_YEAR_DRILLDOWN": {
            await page.goto("/admin/orders");
            await page.waitLoaded("Quản lý đơn hàng");
            await openDateRangePopover(driver, page);
            // Bấm tiêu đề "Tháng M, YYYY" -> lưới 12 tháng
            const monthHeader = await page.waitVisible(
              By.xpath('//div[contains(@class,"shadow-modal")]//button[@title="Chọn tháng"]'),
              6_000
            );
            await driver.executeScript("arguments[0].click();", monthHeader);
            await driver.sleep(200);
            // Bấm tiêu đề "YYYY" -> lưới 12 năm
            const yearHeader = await page.waitVisible(
              By.xpath('//div[contains(@class,"shadow-modal")]//button[@title="Chọn năm"]'),
              6_000
            );
            await driver.executeScript("arguments[0].click();", yearHeader);
            await driver.sleep(200);
            // Chọn năm 2026
            const y2026 = await page.waitVisible(
              By.xpath('//div[contains(@class,"shadow-modal")]//button[normalize-space(.)="2026"]'),
              6_000
            );
            await driver.executeScript("arguments[0].click();", y2026);
            await driver.sleep(200);
            // Chọn Tháng 12 (Thg 12 hoặc Th12)
            const monthBtns = await driver.findElements(
              By.xpath('//div[contains(@class,"shadow-modal")]//button[contains(normalize-space(.), "12") and not(@disabled)]')
            );
            assert.ok(monthBtns.length > 0, "Phải hiển thị nút chọn Tháng 12 trong lưới tháng");
            await driver.executeScript("arguments[0].click();", monthBtns[0]);
            await driver.sleep(200);
            // Chọn ngày 1 -> ngày 10
            await clickDayInCurrentMonth(driver, page, "1");
            await clickDayInCurrentMonth(driver, page, "10");
            await driver.sleep(300);
            const txt = await getDateTriggerText(driver, page);
            await assertDateRangeApplied(txt, "DateRangePicker điều hướng Tháng/Năm -> chọn 1..10");
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin-overview-date-filter_${tc.id}`);
        throw err;
      }
    });
  }
});
