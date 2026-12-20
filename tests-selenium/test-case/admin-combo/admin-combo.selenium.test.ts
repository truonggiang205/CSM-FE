/**
 * Selenium E2E Test Suite — Quản lý Combo (/admin/combos)
 *
 * Nguồn Test Case: TestCase_AdminCombo.xlsx (16 TCs)
 * Kiến trúc: Page Object Model (BasePage + AuthPage + AdminListPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium:combos
 *   npm run test:selenium:combos:headless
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
const EXCEL_PATH = path.join(__dirname, "TestCase_AdminCombo.xlsx");
const SEED_PASS = SELENIUM_CONFIG.adminPassword;

interface ComboTC {
  id: string;
  name: string;
  account: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<ComboTC[]> {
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

async function clickNextStep(page: BasePage): Promise<void> {
  const btn = await page.waitVisible(
    By.xpath('//button[@type="submit" or contains(normalize-space(), "Tiếp theo") or contains(normalize-space(), "Tiếp tục")]')
  );
  await page.scrollIntoView(btn);
  await btn.click();
}

async function fillValidStep1(driver: WebDriver, page: BasePage, comboName: string): Promise<void> {
  await page.goto("/admin/combos/new");
  const nameInput = await page.waitVisible(By.css('[data-field="name"] input'), 10_000);
  await clearAndType(nameInput, comboName);
  const descInputs = await driver.findElements(By.css('[data-field="description"] input, [data-field="description"] textarea'));
  if (descInputs.length > 0) {
    await clearAndType(descInputs[0], "Combo kiểm thử tự động QA");
  }
  const imgUrlInputs = await driver.findElements(
    By.css('[data-field="image"] input[type="url"], [data-field="image"] input[placeholder*="http"]')
  );
  if (imgUrlInputs.length > 0) {
    await clearAndType(imgUrlInputs[0], "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=400");
  }
}

describe(`CSM Admin Combo CRUD & Validation — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;
  let auth: AuthPage;
  let listPage: AdminListPage;
  const createdName = `Combo QA Auto ${Date.now().toString().slice(-5)}`;
  let createdComboId = "";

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
          case "COMBO_LIST_LOAD": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/combos");
            await page.waitVisible(By.css("h1"), 10_000);
            const body = await page.getBodyText();
            assert.ok(body.includes("Combo"));
            break;
          }

          case "COMBO_RBAC_DENY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/combos");
            await page.waitUrlIncludes("/unauthorized", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/unauthorized"));
            break;
          }

          case "COMBO_SEARCH_EMPTY": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/combos");
            await listPage.search(tc.input);
            const body = await page.getBodyText();
            assert.ok(body.includes("Không tìm thấy") || body.includes("Chưa có") || body.includes("0"));
            break;
          }

          case "COMBO_NEW_LOAD": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/combos/new");
            await page.waitVisible(By.css('[data-field="name"] input'), 10_000);
            const body = await page.getBodyText();
            assert.ok(body.includes("Thông tin") && body.includes("Sản phẩm"));
            break;
          }

          case "COMBO_EMPTY_NAME":
          case "COMBO_SHORT_NAME": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/combos/new");
            await clearAndType(await page.waitVisible(By.css('[data-field="name"] input')), tc.input);
            await clickNextStep(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="name"]'))).getText();
            assert.ok(text.includes("Tên Combo") || text.includes("tối thiểu") || text.includes("Vui lòng"), `Nhận được: ${text}`);
            break;
          }

          case "COMBO_INVALID_IMG_URL": {
            await auth.loginAs(tc.account, SEED_PASS);
            await fillValidStep1(driver, page, "Combo Test URL");
            const imgInputs = await driver.findElements(By.css('[data-field="image"] input[type="text"], [data-field="image"] input[type="url"]'));
            if (imgInputs.length > 0) {
              await clearAndType(imgInputs[0], tc.input);
              await clickNextStep(page);
              await driver.sleep(300);
              const text = await (await driver.findElement(By.css('[data-field="image"]'))).getText();
              assert.ok(text.includes("không hợp lệ") || text.includes("http"), `Nhận được: ${text}`);
            }
            break;
          }

          case "COMBO_MAXQTY_ZERO": {
            await auth.loginAs(tc.account, SEED_PASS);
            await fillValidStep1(driver, page, "Combo Test MaxQty");
            const maxInputs = await driver.findElements(By.css('[data-field="max_quantity"] input'));
            if (maxInputs.length > 0) {
              await clearAndType(maxInputs[0], tc.input);
              await clickNextStep(page);
              await driver.sleep(300);
              const body = await page.getBodyText();
              assert.ok(body.includes("suất") || body.includes("từ 1") || body.includes("lớn hơn 0"));
            }
            break;
          }

          case "COMBO_STEP1_TO_STEP2": {
            await auth.loginAs(tc.account, SEED_PASS);
            await fillValidStep1(driver, page, tc.input);
            await clickNextStep(page);
            await page.waitVisible(By.css('[data-field="items"], [data-field="combo_price"]'), 8_000);
            break;
          }

          case "COMBO_NO_ITEMS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await fillValidStep1(driver, page, "Combo No Items");
            await clickNextStep(page);
            await page.waitVisible(By.css('[data-field="items"]'), 8_000);
            await clickNextStep(page);
            await driver.sleep(300);
            const text = await (await driver.findElement(By.css('[data-field="items"]'))).getText();
            assert.ok(text.includes("sản phẩm") || text.includes("Vui lòng") || text.includes("ít nhất"));
            break;
          }

          case "COMBO_PRICE_TOO_LOW":
          case "COMBO_PRICE_GE_ORIG": {
            await auth.loginAs(tc.account, SEED_PASS);
            await fillValidStep1(driver, page, "Combo Test Price");
            await clickNextStep(page);
            await page.waitVisible(By.css('[data-field="items"]'), 8_000);
            const priceInputs = await driver.findElements(By.css('[data-field="combo_price"] input'));
            if (priceInputs.length > 0) {
              await clearAndType(priceInputs[0], tc.input);
            }
            await clickNextStep(page);
            await driver.sleep(300);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("1.000") || body.includes("nhỏ hơn") || body.includes("giá") || body.includes("sản phẩm"),
              "Phải báo lỗi giá bán Combo không hợp lệ"
            );
            break;
          }

          case "COMBO_CREATE_SUCCESS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await fillValidStep1(driver, page, createdName);
            await clickNextStep(page);
            await page.waitVisible(By.css('[data-field="items"]'), 8_000);

            // Thêm 2 sản phẩm thành phần còn tồn kho qua ProductSearchSelect
            const seedKeywords = ["Cà Phê", "Trà"];
            for (let i = 0; i < 2; i++) {
              const addRowBtns = await driver.findElements(
                By.xpath('//button[contains(normalize-space(), "Thêm sản phẩm") or contains(normalize-space(), "Thêm món")]')
              );
              if (addRowBtns.length > 0) {
                await page.scrollIntoView(addRowBtns[0]);
                await addRowBtns[0].click();
                await driver.sleep(250);
              }
              const triggers = await driver.findElements(
                By.css('[data-field="items"] button[aria-haspopup="listbox"]')
              );
              const trg = triggers[triggers.length - 1];
              if (trg) {
                await page.scrollIntoView(trg);
                await trg.click();
                await driver.sleep(300);
                const searchInputs = await driver.findElements(By.css('[role="listbox"] input, [data-field="items"] input[placeholder*="Tìm" i]'));
                if (searchInputs.length > 0) {
                  await clearAndType(searchInputs[searchInputs.length - 1], seedKeywords[i]);
                  await driver.sleep(350);
                }
                const opts = await driver.findElements(By.css('[role="listbox"] [role="option"]'));
                let picked = false;
                for (const opt of opts) {
                  const txt = await opt.getText();
                  if (!txt.includes("Hết hàng")) {
                    await opt.click();
                    picked = true;
                    break;
                  }
                }
                if (!picked && opts[0]) {
                  await opts[0].click();
                }
                await driver.sleep(250);
              }
            }

            // Nhập % giảm 10% hoặc giá combo hợp lệ
            const discInputs = await driver.findElements(By.css('[data-field="discount_value"] input'));
            if (discInputs.length > 0) {
              await clearAndType(discInputs[0], "10");
            }
            await clickNextStep(page);
            // Bước 3 Xem lại -> Tạo Combo
            const submitBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Tạo Combo") or contains(normalize-space(), "Lưu Combo") or contains(normalize-space(), "Xác nhận")]'),
              10_000
            );
            await page.scrollIntoView(submitBtn);
            await submitBtn.click();
            const confirmBtns = await driver.findElements(
              By.xpath('//*[@role="dialog"]//button[contains(normalize-space(), "Xác nhận") or contains(normalize-space(), "Tạo")]')
            );
            if (confirmBtns.length > 0) await confirmBtns[0].click();
            await page.waitUrlIncludes("/admin/combos", 12_000);
            await listPage.search(createdName);
            const body = await page.getBodyText();
            assert.ok(body.includes(createdName), `Combo vừa tạo ${createdName} phải hiển thị trong danh sách`);
            break;
          }

          case "COMBO_VIEW_DETAIL": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/combos");
            await listPage.search(createdName);
            await listPage.openRowAction(0, "Xem chi tiết");
            await page.waitUrlIncludes("/admin/combos/", 10_000);
            const m = (await page.getCurrentUrl()).match(/\/admin\/combos\/([^/?#]+)/);
            if (m && m[1] !== "new") createdComboId = m[1];
            const nameInput = await page.waitVisible(By.css('[data-field="name"] input'), 10_000);
            assert.equal(await nameInput.isEnabled(), false, "Chế độ Xem chi tiết phải vô hiệu hóa ô nhập");
            break;
          }

          case "COMBO_EDIT_SUCCESS": {
            assert.ok(createdComboId, "Cần tạo và lấy ID Combo trước khi sửa");
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto(`/admin/combos/${createdComboId}/edit`);
            const descInput = await page.waitVisible(
              By.css('[data-field="description"] input, [data-field="description"] textarea'),
              10_000
            );
            await clearAndType(descInput, tc.input);
            await clickNextStep(page);
            await page.waitVisible(By.css('[data-field="items"]'), 8_000);
            await clickNextStep(page);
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
            await page.waitUrlExcludes("/edit", "Không chuyển khỏi trang sửa Combo sau khi lưu", 12_000);
            await page.waitUrlIncludes("/admin/combos", 12_000);
            break;
          }

          case "COMBO_DELETE_SUCCESS": {
            await auth.loginAs(tc.account, SEED_PASS);
            await page.goto("/admin/combos");
            await listPage.search(createdName);
            await listPage.openRowAction(0, "Xoá");
            const confirmBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Xóa") or contains(normalize-space(), "Xoá") or contains(normalize-space(), "Xác nhận")]'),
              8_000
            );
            await confirmBtn.click();
            await driver.sleep(1000);
            await listPage.search(createdName);
            const tableText = (await driver.findElements(By.css("table tbody"))).length > 0
              ? await driver.findElement(By.css("table tbody")).getText()
              : "";
            assert.ok(!tableText.includes(createdName), `Combo ${createdName} phải bị xoá khỏi danh sách`);
            break;
          }

          default:
            assert.fail(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_combo_${tc.id}`);
        throw err;
      }
    });
  }
});
