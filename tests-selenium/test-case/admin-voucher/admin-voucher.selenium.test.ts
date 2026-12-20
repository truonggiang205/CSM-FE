/**
 * Selenium E2E Test Suite — Quản lý Voucher (/admin/vouchers)
 *
 * Nguồn Test Case: TestCase_AdminVoucher.xlsx (18 TCs)
 * Kiến trúc: Page Object Model (BasePage + AuthPage + AdminListPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium:vouchers
 *   npm run test:selenium:vouchers:headless
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../../config";
import { createChromeDriver, captureFailureScreenshot, clearAndType, computeRelativeDate, selectDateTime } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { BasePage } from "../../pages/BasePage";
import { AuthPage } from "../../pages/AuthPage";
import { AdminListPage } from "../../pages/AdminListPage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.join(__dirname, "TestCase_AdminVoucher.xlsx");
const SEED_PASS = SELENIUM_CONFIG.adminPassword;

interface VoucherTC {
  id: string;
  name: string;
  account: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<VoucherTC[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((r) => String(r["Mã TC"] ?? "").trim().startsWith("TC_"))
    .map((r) => ({
      id: String(r["Mã TC"] ?? "").trim(),
      name: String(r["Tên Test Case"] ?? "").trim(),
      account: String(r["Tài khoản"] ?? "").trim(),
      action: String(r["Hành động (Action)"] ?? "").trim(),
      input: String(r["Dữ liệu đầu vào"] ?? ""),
      type: String(r["Loại dữ liệu"] ?? "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: String(r["Kết quả mong đợi"] ?? "").trim(),
    }));
}

const TEST_CASES = await loadTestCases();

async function selectDiscountType(driver: WebDriver, page: BasePage, label: string): Promise<void> {
  const btn = await page.waitVisible(By.css('[data-field="discount_type"] button[aria-haspopup="listbox"]'));
  await page.scrollIntoView(btn);
  await btn.click();
  const opt = await page.waitVisible(
    By.xpath(`//div[@data-field="discount_type"]//*[@role="option"][contains(normalize-space(), "${label}")]`)
  );
  await driver.executeScript(
    'arguments[0].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));',
    opt
  );
  await driver.sleep(200);
}

async function pickFutureDateTime(driver: WebDriver, _page: BasePage, fieldName: string, daysOffset: number): Promise<void> {
  const target = computeRelativeDate(1, Math.min(25, 10 + daysOffset));
  await selectDateTime(driver, {
    triggerLocator: By.css(`[data-field="${fieldName}"] button`),
    year: target.year,
    month: target.month,
    day: target.day,
    hour: fieldName === "start_date" ? 9 : 21,
    minute: 0,
  });
}

async function submitStep1(page: BasePage): Promise<void> {
  const btn = await page.waitVisible(
    By.xpath('//button[normalize-space()="Tiếp tục" or @type="submit"]')
  );
  await page.scrollIntoView(btn);
  await btn.click();
}

describe(`CSM Admin Voucher CRUD & Validation — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;
  let auth: AuthPage;
  let listPage: AdminListPage;
  const createdCode = `QAV${Date.now().toString().slice(-6)}`;
  let createdVoucherId = "";

  before(async () => {
    driver = await createChromeDriver();
    page = new BasePage(driver);
    auth = new AuthPage(driver);
    listPage = new AdminListPage(driver);
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  for (const tc of TEST_CASES) {
    it(`${tc.id} [${tc.type}] - ${tc.name}`, async () => {
      try {
        switch (tc.action) {
          case "VOUCHER_LIST_LOAD": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers");
            await page.waitVisible(By.css("h1"), 10_000);
            const body = await page.getBodyText();
            assert.ok(body.includes("Voucher") || body.includes("Mã giảm giá"));
            break;
          }

          case "VOUCHER_RBAC_DENY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers");
            await page.waitUrlIncludes("/unauthorized", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/unauthorized"));
            break;
          }

          case "VOUCHER_SEARCH_EMPTY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers");
            await listPage.search(tc.input);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("Không tìm thấy") || body.includes("Chưa có") || body.includes("0"),
              "Tìm kiếm mã không tồn tại phải hiển thị rỗng"
            );
            break;
          }

          case "VOUCHER_NEW_LOAD": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            await page.waitVisible(By.id("voucherCode"), 10_000);
            assert.ok(await (await driver.findElement(By.id("voucherCode"))).isDisplayed());
            break;
          }

          case "VOUCHER_SUBMIT_EMPTY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            await page.waitVisible(By.id("voucherCode"), 10_000);
            await submitStep1(page);
            await driver.sleep(300);
            const body = await page.getBodyText();
            assert.ok(body.includes("Vui lòng nhập mã voucher"), "Phải báo lỗi thiếu mã voucher");
            break;
          }

          case "VOUCHER_CODE_SHORT":
          case "VOUCHER_CODE_SPACE":
          case "VOUCHER_CODE_SPECIAL": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            await clearAndType(await page.waitVisible(By.id("voucherCode")), tc.input);
            await submitStep1(page);
            await driver.sleep(300);
            const err = await page.waitVisible(By.css('[data-field="code"]'));
            const text = await err.getText();
            assert.ok(
              text.includes("từ 3 đến 20") || text.includes("khoảng trắng") || text.includes("chữ in hoa"),
              `Kỳ vọng lỗi mã voucher, nhận được: ${text}`
            );
            break;
          }

          case "VOUCHER_FIXED_TOO_LOW": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            await clearAndType(await page.waitVisible(By.id("voucherCode")), "QATEST01");
            await selectDiscountType(driver, page, "Số tiền cố định");
            const valInput = await page.waitVisible(By.css('[data-field="discount_value"] input'));
            await clearAndType(valInput, tc.input);
            await submitStep1(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="discount_value"]'))).getText();
            assert.ok(text.includes("1.000đ"), `Kỳ vọng báo lỗi >= 1.000đ, nhận được: ${text}`);
            break;
          }

          case "VOUCHER_FIXED_GT_MINORDER": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            const [disc, minOrd] = tc.input.split("|");
            await clearAndType(await page.waitVisible(By.id("voucherCode")), "QATEST02");
            await selectDiscountType(driver, page, "Số tiền cố định");
            await clearAndType(await page.waitVisible(By.css('[data-field="discount_value"] input')), disc);
            await clearAndType(await page.waitVisible(By.css('[data-field="min_order_value"] input')), minOrd);
            await submitStep1(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="discount_value"]'))).getText();
            assert.ok(text.includes("không được lớn hơn đơn tối thiểu"), `Nhận được: ${text}`);
            break;
          }

          case "VOUCHER_PERCENT_OVER_100": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            await clearAndType(await page.waitVisible(By.id("voucherCode")), "QATEST03");
            await selectDiscountType(driver, page, "Phần trăm");
            await clearAndType(await page.waitVisible(By.css('[data-field="discount_value"] input')), tc.input);
            await submitStep1(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="discount_value"]'))).getText();
            assert.ok(text.includes("1% đến 100%"), `Nhận được: ${text}`);
            break;
          }

          case "VOUCHER_PERCENT_NO_CAP": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            await clearAndType(await page.waitVisible(By.id("voucherCode")), "QATEST04");
            await selectDiscountType(driver, page, "Phần trăm");
            await clearAndType(await page.waitVisible(By.css('[data-field="discount_value"] input')), tc.input);
            await submitStep1(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="max_discount_amount"]'))).getText();
            assert.ok(text.includes("mức giảm tối đa"), `Nhận được: ${text}`);
            break;
          }

          case "VOUCHER_PERUSER_GT_TOTAL": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            const [total, perUser] = tc.input.split("|");
            await clearAndType(await page.waitVisible(By.id("voucherCode")), "QATEST05");
            await clearAndType(await page.waitVisible(By.css('[data-field="usage_limit"] input')), total);
            await clearAndType(await page.waitVisible(By.css('[data-field="max_usage_per_user"] input')), perUser);
            await submitStep1(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="max_usage_per_user"]'))).getText();
            assert.ok(text.includes("không được lớn hơn tổng lượt dùng"), `Nhận được: ${text}`);
            break;
          }

          case "VOUCHER_USAGE_ZERO": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            await clearAndType(await page.waitVisible(By.id("voucherCode")), "QATEST06");
            await clearAndType(await page.waitVisible(By.css('[data-field="usage_limit"] input')), tc.input);
            await submitStep1(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="usage_limit"]'))).getText();
            assert.ok(text.includes("từ 1 trở lên"), `Nhận được: ${text}`);
            break;
          }

          case "VOUCHER_CREATE_SUCCESS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers/new");
            await clearAndType(await page.waitVisible(By.id("voucherCode")), createdCode);
            await clearAndType(await driver.findElement(By.id("voucherDesc")), "Voucher kiểm thử tự động QA");
            await selectDiscountType(driver, page, "Số tiền cố định");
            await clearAndType(await page.waitVisible(By.css('[data-field="discount_value"] input')), "10000");
            await clearAndType(await page.waitVisible(By.css('[data-field="min_order_value"] input')), "50000");
            await clearAndType(await page.waitVisible(By.css('[data-field="usage_limit"] input')), "50");
            await clearAndType(await page.waitVisible(By.css('[data-field="max_usage_per_user"] input')), "2");
            await pickFutureDateTime(driver, page, "start_date", 2);
            await pickFutureDateTime(driver, page, "end_date", 7);
            await submitStep1(page);
            // Bước 2 Xem lại -> Xác nhận tạo
            const createBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Tạo voucher") or contains(normalize-space(), "Lưu voucher") or contains(normalize-space(), "Xác nhận")]'),
              10_000
            );
            await page.scrollIntoView(createBtn);
            await createBtn.click();
            // Nếu mở ConfirmDialog
            const confirmBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Xác nhận") or contains(normalize-space(), "Tạo")]'),
              8_000
            );
            await confirmBtn.click();
            await page.waitUrlExcludes("/new", "Không chuyển khỏi trang tạo voucher sau khi lưu", 12_000);
            await page.waitUrlIncludes("/admin/vouchers", 12_000);
            await page.waitVisible(By.css("h1"), 10_000);
            await listPage.search(createdCode);
            const body = await page.getBodyText();
            assert.ok(body.includes(createdCode), `Danh sách voucher phải hiển thị mã mới ${createdCode}`);
            break;
          }

          case "VOUCHER_VIEW_DETAIL": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers");
            await listPage.search(createdCode);
            await listPage.openRowAction(0, "Xem chi tiết");
            await page.waitUrlIncludes("/admin/vouchers/", 10_000);
            const url = await page.getCurrentUrl();
            const m = url.match(/\/admin\/vouchers\/([^/?#]+)/);
            if (m && m[1] !== "new") createdVoucherId = m[1];
            const codeEl = await page.waitVisible(By.id("voucherCode"), 10_000);
            assert.equal(await codeEl.isEnabled(), false, "Chế độ Xem chi tiết phải vô hiệu hóa ô mã voucher");
            break;
          }

          case "VOUCHER_EDIT_SUCCESS": {
            assert.ok(createdVoucherId, "Cần tạo và lấy ID voucher trước khi sửa");
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto(`/admin/vouchers/${createdVoucherId}/edit`);
            const descInput = await page.waitVisible(By.id("voucherDesc"), 10_000);
            await clearAndType(descInput, tc.input);
            await submitStep1(page);
            const saveBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Xác nhận") or contains(normalize-space(), "Lưu") or contains(normalize-space(), "Cập nhật")]'),
              10_000
            );
            await page.scrollIntoView(saveBtn);
            await saveBtn.click();
            const confirmBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Xác nhận") or contains(normalize-space(), "Lưu")]'),
              8_000
            );
            await confirmBtn.click();
            await page.waitUrlExcludes("/edit", "Không chuyển khỏi trang sửa voucher sau khi lưu", 12_000);
            await page.waitUrlIncludes("/admin/vouchers", 12_000);
            break;
          }

          case "VOUCHER_DELETE_SUCCESS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/vouchers");
            await listPage.search(createdCode);
            await listPage.openRowAction(0, "Xóa");
            const confirmInputs = await driver.findElements(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//input')
            );
            if (confirmInputs.length > 0) {
              await clearAndType(confirmInputs[0], createdCode);
              await driver.sleep(200);
            }
            const confirmBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Xóa") or contains(normalize-space(), "Xoá") or contains(normalize-space(), "Xác nhận")]'),
              8_000
            );
            await confirmBtn.click();
            await driver.sleep(1000);
            await listPage.search(createdCode);
            const tableText = (await driver.findElements(By.css("table tbody"))).length > 0
              ? await driver.findElement(By.css("table tbody")).getText()
              : "";
            assert.ok(!tableText.includes(createdCode), `Voucher ${createdCode} phải bị xoá khỏi danh sách`);
            break;
          }

          default:
            assert.fail(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_voucher_${tc.id}`);
        throw err;
      }
    });
  }
});
