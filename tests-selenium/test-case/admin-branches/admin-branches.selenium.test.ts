/**
 * Selenium E2E Test Suite — Quản lý Chi nhánh (/admin/branches)
 *
 * Nguồn Test Case: TestCase_AdminBranches.xlsx (16 TCs)
 * Kiến trúc: Page Object Model (BasePage + AuthPage + AdminListPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium:branches
 *   npm run test:selenium:branches:headless
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../../config";
import { createChromeDriver, captureFailureScreenshot, clearAndType } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { BasePage } from "../../pages/BasePage";
import { AuthPage } from "../../pages/AuthPage";
import { AdminListPage } from "../../pages/AdminListPage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.join(__dirname, "TestCase_AdminBranches.xlsx");
const SEED_PASS = SELENIUM_CONFIG.adminPassword;

interface BranchTC {
  id: string;
  name: string;
  account: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<BranchTC[]> {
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

async function submitBranchStep1(page: BasePage): Promise<void> {
  const btn = await page.waitVisible(
    By.xpath('//button[normalize-space()="Tiếp tục" or @type="submit"]')
  );
  await page.scrollIntoView(btn);
  await btn.click();
}

describe(`CSM Admin Branches CRUD & Validation — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;
  let auth: AuthPage;
  let listPage: AdminListPage;
  const createdName = `CSM Test QA ${Date.now().toString().slice(-5)}`;
  let createdBranchId = "";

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
          case "BRANCH_LIST_LOAD": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches");
            await page.waitVisible(By.css("h1"), 10_000);
            const body = await page.getBodyText();
            assert.ok(body.includes("Quận 1") || body.includes("Chi nhánh"));
            break;
          }

          case "BRANCH_RBAC_DENY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches");
            await page.waitUrlIncludes("/unauthorized", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/unauthorized"));
            break;
          }

          case "BRANCH_SEARCH_MATCH": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches");
            await listPage.search(tc.input);
            const body = await page.getBodyText();
            assert.ok(body.includes(tc.input));
            break;
          }

          case "BRANCH_SEARCH_EMPTY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches");
            await listPage.search(tc.input);
            const body = await page.getBodyText();
            assert.ok(body.includes("Không tìm thấy") || body.includes("Chưa có") || body.includes("0"));
            break;
          }

          case "BRANCH_SUBMIT_EMPTY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches/new");
            await page.waitVisible(By.id("branchName"), 10_000);
            await submitBranchStep1(page);
            await driver.sleep(300);
            const body = await page.getBodyText();
            assert.ok(body.includes("Vui lòng nhập tên chi nhánh") && body.includes("Vui lòng nhập địa chỉ"));
            break;
          }

          case "BRANCH_SHORT_NAME": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches/new");
            await clearAndType(await page.waitVisible(By.id("branchName")), tc.input);
            await clearAndType(await driver.findElement(By.id("branchAddress")), "123 Nguyễn Huệ, Q1");
            await submitBranchStep1(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="name"]'))).getText();
            assert.ok(text.includes("tối thiểu 2 ký tự"), `Nhận được: ${text}`);
            break;
          }

          case "BRANCH_SHORT_ADDRESS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches/new");
            await clearAndType(await page.waitVisible(By.id("branchName")), "CSM Test Address");
            await clearAndType(await driver.findElement(By.id("branchAddress")), tc.input);
            await submitBranchStep1(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="address"]'))).getText();
            assert.ok(text.includes("tối thiểu 5 ký tự"), `Nhận được: ${text}`);
            break;
          }

          case "BRANCH_INVALID_PHONE": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches/new");
            await clearAndType(await page.waitVisible(By.id("branchName")), "CSM Test Phone");
            await clearAndType(await driver.findElement(By.id("branchAddress")), "123 Nguyễn Huệ, Q1");
            await clearAndType(await driver.findElement(By.id("branchPhone")), tc.input);
            await submitBranchStep1(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="phone"]'))).getText();
            assert.ok(text.includes("Số điện thoại không hợp lệ"), `Nhận được: ${text}`);
            break;
          }

          case "BRANCH_LAT_ONLY":
          case "BRANCH_LAT_OUT_OF_RANGE":
          case "BRANCH_LNG_OUT_OF_RANGE": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches/new");
            const [lat, lng] = tc.input.split("|");
            await clearAndType(await page.waitVisible(By.id("branchName")), "CSM Test Coord");
            await clearAndType(await driver.findElement(By.id("branchAddress")), "123 Nguyễn Huệ, Q1");
            await clearAndType(await page.waitVisible(By.css('[data-field="latitude"] input')), lat || "");
            await clearAndType(await page.waitVisible(By.css('[data-field="longitude"] input')), lng || "");
            await submitBranchStep1(page);
            await driver.sleep(300);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("kinh độ") || body.includes("vĩ độ") || body.includes("-90 đến 90") || body.includes("-180 đến 180"),
              "Phải báo lỗi toạ độ không hợp lệ"
            );
            break;
          }

          case "BRANCH_CREATE_SUCCESS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches/new");
            const [, addr, phone, lat, lng] = tc.input.split("|");
            await clearAndType(await page.waitVisible(By.id("branchName")), createdName);
            await clearAndType(await driver.findElement(By.id("branchAddress")), addr);
            await clearAndType(await driver.findElement(By.id("branchPhone")), phone);
            await clearAndType(await page.waitVisible(By.css('[data-field="latitude"] input')), lat);
            await clearAndType(await page.waitVisible(By.css('[data-field="longitude"] input')), lng);
            await submitBranchStep1(page);
            // Bước 2 Xem lại -> Tạo chi nhánh
            const createBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Tạo chi nhánh") or contains(normalize-space(), "Lưu chi nhánh") or contains(normalize-space(), "Xác nhận")]'),
              10_000
            );
            await page.scrollIntoView(createBtn);
            await createBtn.click();
            const confirmBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Xác nhận") or contains(normalize-space(), "Tạo") or contains(normalize-space(), "Lưu")]'),
              8_000
            );
            await confirmBtn.click();
            await page.waitUrlExcludes("/new", "Không chuyển khỏi trang tạo chi nhánh sau khi lưu", 12_000);
            await page.waitUrlIncludes("/admin/branches", 12_000);
            await page.waitVisible(By.css("h1"), 10_000);
            await listPage.search(createdName);
            const body = await page.getBodyText();
            assert.ok(body.includes(createdName), `Chi nhánh mới ${createdName} phải hiển thị trong danh sách`);
            break;
          }

          case "BRANCH_VIEW_DETAIL": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches");
            await listPage.search(createdName);
            await listPage.openRowAction(0, "Xem chi tiết");
            await page.waitUrlIncludes("/admin/branches/", 10_000);
            const m = (await page.getCurrentUrl()).match(/\/admin\/branches\/([^/?#]+)/);
            if (m && m[1] !== "new") createdBranchId = m[1];
            const nameEl = await page.waitVisible(By.id("branchName"), 10_000);
            assert.equal(await nameEl.isEnabled(), false, "Chế độ Xem chi tiết phải vô hiệu hóa ô tên chi nhánh");
            break;
          }

          case "BRANCH_EDIT_SUCCESS": {
            assert.ok(createdBranchId, "Cần tạo chi nhánh trước khi sửa");
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto(`/admin/branches/${createdBranchId}/edit`);
            await clearAndType(await page.waitVisible(By.id("branchAddress"), 10_000), tc.input);
            await submitBranchStep1(page);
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
            await page.waitUrlExcludes("/edit", "Không chuyển khỏi trang sửa chi nhánh sau khi lưu", 12_000);
            await page.waitUrlIncludes("/admin/branches", 12_000);
            break;
          }

          case "BRANCH_DELETE_SUCCESS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches");
            await listPage.search(createdName);
            await listPage.openRowAction(0, "Vô hiệu hoá");
            const confirmBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Vô hiệu") or contains(normalize-space(), "Xóa") or contains(normalize-space(), "Xoá") or contains(normalize-space(), "Xác nhận")]'),
              8_000
            );
            await confirmBtn.click();
            await driver.sleep(1000);
            await listPage.search(createdName);
            const body = await page.getBodyText();
            assert.ok(
              !body.includes(createdName) || body.includes("Tạm ngưng") || body.includes("Ngừng hoạt động"),
              `Chi nhánh ${createdName} phải bị vô hiệu hoá hoặc ẩn khỏi danh sách đang hoạt động`
            );
            break;
          }

          case "BRANCH_VIEW_SEED": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/branches");
            await listPage.search(tc.input);
            await listPage.openRowAction(0, "Xem chi tiết");
            await page.waitVisible(By.id("branchName"), 10_000);
            const val = (await (await driver.findElement(By.id("branchName"))).getAttribute("value")) ?? "";
            assert.ok(val.includes(tc.input));
            break;
          }

          default:
            assert.fail(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_branches_${tc.id}`);
        throw err;
      }
    });
  }
});
