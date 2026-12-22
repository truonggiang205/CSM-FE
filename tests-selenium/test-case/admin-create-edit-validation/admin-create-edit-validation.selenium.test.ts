/**
 * Selenium E2E Test Suite — Kiểm thử Tạo mới & Chỉnh sửa (Create / Edit & Edit-Validation)
 *
 * Bổ sung toàn bộ khoảng trống Tạo/Sửa & Validation khi Chỉnh sửa trên các module quản trị:
 *   - AnnouncementManager: validation rỗng, ngày không hợp lệ, Tạo -> Sửa -> Đổi màu -> Xóa
 *   - SectionManager: validation ngày, sửa tiêu đề, thêm sản phẩm từ tìm kiếm, Lưu khối & Khôi phục mặc định
 *   - BannerManager: validation ngày bắt đầu > ngày kết thúc
 *   - Edit Validation trên: Branch, Voucher, Combo, Product, Flash Sale
 *   - StaffAccountDialog: kiểm tra trùng email khi tạo mới (HTTP 409)
 *
 * Nguồn Test Case: TestCase_AdminCreateEditValidation.xlsx (12 TCs)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- admin-create-edit-validation
 *   npm run test:selenium:headless -- admin-create-edit-validation
 */
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, Key, WebDriver } from "selenium-webdriver";
import { ROLE_CREDENTIALS } from "../../config";
import { captureFailureScreenshot, clearAndType, createChromeDriver } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { AdminListPage } from "../../pages/AdminListPage";
import { AuthPage } from "../../pages/AuthPage";

interface CreateEditTC {
  id: string;
  name: string;
  role: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(__dirname, "TestCase_AdminCreateEditValidation.xlsx");

async function loadTestCases(): Promise<CreateEditTC[]> {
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

async function setReactNativeInput(driver: WebDriver, cssSelector: string, value: string): Promise<void> {
  await driver.executeScript(
    `const el = document.querySelector(arguments[0]);
     if (!el) return;
     const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
     setter?.call(el, arguments[1]);
     el.dispatchEvent(new Event('input', { bubbles: true }));
     el.dispatchEvent(new Event('change', { bubbles: true }));`,
    cssSelector,
    value
  );
}

describe(`Admin Create / Edit & Edit-Validation — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: AdminListPage;
  let auth: AuthPage;

  async function openStorefrontTab(tabText: string): Promise<void> {
    await auth.ensureRole("ADMIN");
    await page.goto("/admin/storefront");
    await page.waitVisible(By.css("h1"), 10_000);
    await page.click(By.xpath(`//button[contains(normalize-space(.), "${tabText}") and not(contains(normalize-space(.), "Banner chào"))]`));
    await driver.sleep(400);
  }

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
        switch (tc.action) {
          case "ANNOUNCEMENT_CREATE_EMPTY_VALIDATION": {
            await openStorefrontTab("Thanh thông báo");
            await page.click(By.css('[data-testid="announcement-create"]'));
            await page.click(
              By.xpath('//form//button[@type="submit" and contains(normalize-space(.), "Thêm thông báo")]')
            );
            await page.waitBodyContains("Vui lòng nhập nội dung thông báo", 6_000);
            await page.click(By.xpath('//form//button[normalize-space(.)="Hủy"]'));
            break;
          }

          case "ANNOUNCEMENT_CREATE_DATE_INVALID": {
            await openStorefrontTab("Thanh thông báo");
            await page.click(By.css('[data-testid="announcement-create"]'));
            const msgInput = await page.waitVisible(By.css('form input[placeholder*="Freeship"]'));
            await clearAndType(msgInput, "Thông báo sai ngày");
            const dateInputs = await driver.findElements(By.css('form input[type="datetime-local"]'));
            if (dateInputs.length >= 2) {
              await driver.executeScript(
                `const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                 setter?.call(arguments[0], '2027-05-20T10:00');
                 arguments[0].dispatchEvent(new Event('input', { bubbles: true }));
                 arguments[0].dispatchEvent(new Event('change', { bubbles: true }));
                 setter?.call(arguments[1], '2027-05-10T10:00');
                 arguments[1].dispatchEvent(new Event('input', { bubbles: true }));
                 arguments[1].dispatchEvent(new Event('change', { bubbles: true }));`,
                dateInputs[0],
                dateInputs[1]
              );
            }
            await page.click(
              By.xpath('//form//button[@type="submit" and contains(normalize-space(.), "Thêm thông báo")]')
            );
            await page.waitBodyContains("Ngày bắt đầu phải trước ngày kết thúc", 6_000);
            await page.click(By.xpath('//form//button[normalize-space(.)="Hủy"]'));
            break;
          }

          case "ANNOUNCEMENT_CREATE_EDIT_DELETE": {
            await openStorefrontTab("Thanh thông báo");
            const initMsg = `${tc.input}_${Date.now()}`;
            const editedMsg = `${initMsg}_UPDATED`;

            await page.click(By.css('[data-testid="announcement-create"]'));
            await clearAndType(await page.waitVisible(By.css('form input[placeholder*="Freeship"]')), initMsg);
            await page.click(
              By.xpath('//form//button[@type="submit" and contains(normalize-space(.), "Thêm thông báo")]')
            );
            await page.waitBodyContains(initMsg, 10_000);

            // Bấm Sửa
            const editBtn = await page.waitVisible(
              By.xpath(`//p[contains(normalize-space(.), "${initMsg}")]/ancestor::div[contains(@class, "p-4")]//button[contains(normalize-space(.), "Sửa")]`),
              8_000
            );
            await editBtn.click();
            await clearAndType(await page.waitVisible(By.css('form input[placeholder*="Freeship"]')), editedMsg);
            const toneBtns = await driver.findElements(By.css('form button[aria-pressed="false"]'));
            if (toneBtns.length > 0) await toneBtns[0].click();
            await page.click(
              By.xpath('//form//button[@type="submit" and contains(normalize-space(.), "Lưu thay đổi")]')
            );
            await page.waitBodyContains(editedMsg, 10_000);

            // Xóa dọn sạch
            const delBtn = await page.waitVisible(
              By.xpath(`//p[contains(normalize-space(.), "${editedMsg}")]/ancestor::div[contains(@class, "p-4")]//button[@aria-label="Xóa thông báo"]`),
              8_000
            );
            await delBtn.click();
            await page.confirmDialogAction(["Xóa thông báo", "Xác nhận"]);
            await driver.sleep(600);
            break;
          }

          case "SECTION_EDIT_DATE_INVALID": {
            await openStorefrontTab("Khối sản phẩm");
            const sectionBtns = await driver.findElements(
              By.xpath('//button[.//span[contains(normalize-space(.), "món") or contains(normalize-space(.), "Tự động")]]')
            );
            if (sectionBtns.length > 1) {
              await sectionBtns[1].click();
              await driver.sleep(300);
            }
            const dateInputs = await driver.findElements(By.css('input[type="datetime-local"]'));
            if (dateInputs.length >= 2) {
              await driver.executeScript(
                `const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                 setter?.call(arguments[0], '2027-06-20T10:00');
                 arguments[0].dispatchEvent(new Event('input', { bubbles: true }));
                 arguments[0].dispatchEvent(new Event('change', { bubbles: true }));
                 setter?.call(arguments[1], '2027-06-10T10:00');
                 arguments[1].dispatchEvent(new Event('input', { bubbles: true }));
                 arguments[1].dispatchEvent(new Event('change', { bubbles: true }));`,
                dateInputs[0],
                dateInputs[1]
              );
              await page.click(By.css('[data-testid="section-save"]'));
              await page.waitBodyContains("Ngày bắt đầu phải trước ngày kết thúc", 6_000);
            }
            break;
          }

          case "SECTION_EDIT_ADD_PRODUCT_SAVE_RESET": {
            await openStorefrontTab("Khối sản phẩm");
            const sectionBtns = await driver.findElements(
              By.xpath('//button[.//span[contains(normalize-space(.), "món") or contains(normalize-space(.), "Tự động")]]')
            );
            if (sectionBtns.length > 1) {
              await sectionBtns[1].click();
              await driver.sleep(400);
            }
            const searchInput = await page.waitVisible(By.css('[data-testid="section-product-search"]'), 8_000);
            await clearAndType(searchInput, "a");
            await driver.sleep(400);
            const resultBtns = await driver.findElements(
              By.xpath('//*[@data-testid="section-product-search"]/following-sibling::div//button')
            );
            if (resultBtns.length > 0) {
              await resultBtns[0].click();
              await driver.sleep(300);
            }
            await page.click(By.css('[data-testid="section-save"]'));
            await driver.sleep(800);

            const resetBtns = await driver.findElements(
              By.xpath('//button[contains(normalize-space(.), "Xóa cấu hình, dùng mặc định") and not(@disabled)]')
            );
            if (resetBtns.length > 0) {
              await resetBtns[0].click();
              await page.confirmDialogAction(["Xóa cấu hình", "Xác nhận", "Khôi phục"]);
              await driver.sleep(600);
            }
            break;
          }

          case "BANNER_EDIT_DATE_INVALID": {
            await openStorefrontTab("Banner");
            await page.click(By.css('[data-testid="banner-create"]'));
            await clearAndType(await page.waitVisible(By.css('form input[placeholder="Giờ Vàng Tiện Lợi"]')), "Banner Sai Ngày");
            await clearAndType(await page.waitVisible(By.css('form input[placeholder*="dán link ảnh"]')), "https://placehold.co/800x400/png");
            const dateInputs = await driver.findElements(By.css('form input[type="datetime-local"]'));
            if (dateInputs.length >= 2) {
              await driver.executeScript(
                `const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
                 setter?.call(arguments[0], '2027-08-20T10:00');
                 arguments[0].dispatchEvent(new Event('input', { bubbles: true }));
                 arguments[0].dispatchEvent(new Event('change', { bubbles: true }));
                 setter?.call(arguments[1], '2027-08-10T10:00');
                 arguments[1].dispatchEvent(new Event('input', { bubbles: true }));
                 arguments[1].dispatchEvent(new Event('change', { bubbles: true }));`,
                dateInputs[0],
                dateInputs[1]
              );
            }
            await page.click(By.xpath('//form//button[@type="submit"]'));
            await page.waitBodyContains("Ngày bắt đầu phải trước ngày kết thúc", 6_000);
            await page.click(By.xpath('//form//button[normalize-space(.)="Hủy"]'));
            break;
          }

          case "BRANCH_EDIT_INVALID_NAME_PHONE": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/branches");
            await page.waitLoaded("Quản lý chi nhánh");
            await page.openRowAction(0, "Chỉnh sửa");
            await page.waitUrlIncludes("/edit");
            await driver.sleep(500);
            const branchSel = By.css('#branchName, input[name="name"], #branch-name, input[placeholder*="Chi nhánh"]');
            await driver.wait(async () => {
              try {
                const els = await driver.findElements(branchSel);
                return els.length > 0 && Boolean((await els[0].getAttribute("value"))?.trim());
              } catch { return false; }
            }, 10_000);
            const nameInput = await page.waitVisible(branchSel);
            await nameInput.click();
            await nameInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE, tc.input || "ab");
            await page.click(By.xpath('//button[@type="submit" or normalize-space(.)="Tiếp tục" or normalize-space(.)="Xác nhận" or contains(normalize-space(.), "Lưu")]'));
            await driver.sleep(500);
            assert.ok((await page.getCurrentUrl()).includes("/edit"), "Sửa chi nhánh với tên quá ngắn phải bị chặn lại ở trang /edit");
            break;
          }

          case "VOUCHER_EDIT_INVALID_VALUE": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/vouchers");
            await page.waitLoaded("Quản lý voucher");
            const menuBtns = await driver.findElements(By.css('table tbody tr button[aria-haspopup="menu"]'));
            let enteredEdit = false;
            for (let idx = 0; idx < Math.min(menuBtns.length, 6); idx++) {
              const freshBtns = await driver.findElements(By.css('table tbody tr button[aria-haspopup="menu"]'));
              if (!freshBtns[idx]) break;
              await driver.executeScript("arguments[0].click();", freshBtns[idx]);
              await driver.sleep(250);
              const editItems = await driver.findElements(
                By.xpath('//*[@role="menuitem" and not(@disabled) and contains(normalize-space(.), "Chỉnh sửa")]')
              );
              if (editItems.length > 0) {
                await editItems[0].click();
                await driver.sleep(400);
                if ((await page.getCurrentUrl()).includes("/edit")) {
                  enteredEdit = true;
                  break;
                }
              } else {
                await driver.actions().sendKeys(Key.ESCAPE).perform();
                await driver.sleep(200);
              }
            }
            if (enteredEdit) {
              const valInputs = await driver.findElements(By.css('[data-field="discount_value"] input, input[type="number"]'));
              if (valInputs.length > 0) {
                await setReactNativeInput(driver, '[data-field="discount_value"] input', tc.input || "0");
              }
              await page.click(By.xpath('//button[@type="submit" or normalize-space(.)="Tiếp tục" or normalize-space(.)="Xác nhận" or contains(normalize-space(.), "Lưu")]'));
              await driver.sleep(500);
              assert.ok((await page.getCurrentUrl()).includes("/edit"), "Sửa voucher với giá trị 0 phải bị chặn lại ở trang /edit");
            }
            break;
          }

          case "COMBO_EDIT_INVALID_NAME": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/combos");
            await page.waitLoaded("Quản lý combo");
            const opened = await page.openFirstRowMenu();
            if (opened) {
              const editItems = await driver.findElements(By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Chỉnh sửa")]'));
              if (editItems.length > 0) {
                await editItems[0].click();
                await page.waitUrlIncludes("/edit");
                const nameInput = await page.waitVisible(By.css('[data-field="name"] input, input[name="name"], #comboName, form input[type="text"]'));
                await nameInput.click();
                await nameInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE, tc.input || "a");
                const nextOrSave = await page.waitVisible(
                  By.xpath('//button[@type="submit" or normalize-space(.)="Tiếp tục" or contains(normalize-space(.), "Tiếp theo") or contains(normalize-space(.), "Lưu") or normalize-space(.)="Xác nhận"]')
                );
                await nextOrSave.click();
                await driver.sleep(500);
                assert.ok((await page.getCurrentUrl()).includes("/edit"), "Sửa combo với tên quá ngắn phải bị chặn lại");
              }
            }
            break;
          }

          case "PRODUCT_EDIT_EMPTY_NAME_INVALID_PRICE": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/products");
            await page.waitLoaded("Quản lý sản phẩm");
            const opened = await page.openFirstRowMenu();
            if (opened) {
              await page.clickMenuItem("Chỉnh sửa");
              await page.waitUrlIncludes("/edit");
              await driver.sleep(500);
              const prodSel = By.css('#productName, #name, input[name="name"], form input[type="text"]');
              await driver.wait(async () => {
                try {
                  const els = await driver.findElements(prodSel);
                  return els.length > 0 && Boolean((await els[0].getAttribute("value"))?.trim());
                } catch { return false; }
              }, 10_000);
              const nameInput = await page.waitVisible(prodSel);
              await nameInput.click();
              await nameInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
              await page.click(By.xpath('//button[@type="submit" or normalize-space(.)="Tiếp tục" or normalize-space(.)="Xác nhận" or contains(normalize-space(.), "Lưu")]'));
              await driver.sleep(500);
              assert.ok((await page.getCurrentUrl()).includes("/edit"), "Sửa sản phẩm bỏ trống tên phải bị chặn lại ở trang /edit");
            }
            break;
          }

          case "FLASHSALE_EDIT_EMPTY_NAME": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/flash-sales");
            await page.waitLoaded("Quản lý giờ vàng");
            const opened = await page.openFirstRowMenu();
            if (opened) {
              const editItems = await driver.findElements(By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Chỉnh sửa")]'));
              if (editItems.length > 0) {
                await editItems[0].click();
                await page.waitUrlIncludes("/edit");
                await driver.wait(async () => {
                  try {
                    const els = await driver.findElements(By.id("campaignName"));
                    return els.length > 0 && Boolean((await els[0].getAttribute("value"))?.trim());
                  } catch {
                    return false;
                  }
                }, 10_000);
                const nameInput = await page.waitVisible(By.id("campaignName"));
                await nameInput.click();
                await nameInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
                await page.click(By.xpath('//button[@type="submit" or normalize-space(.)="Xác nhận" or contains(normalize-space(.), "Lưu")]'));
                await driver.sleep(500);
                assert.ok((await page.getCurrentUrl()).includes("/edit"), "Sửa Giờ Vàng bỏ trống tên chiến dịch phải bị chặn lại");
              }
            }
            break;
          }

          case "STAFF_CREATE_DUPLICATE_EMAIL": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            await page.click(
              By.xpath('//button[contains(normalize-space(.), "Thêm nhân sự") or contains(normalize-space(.), "Thêm tài khoản")]')
            );
            const dialog = await page.waitVisible(
              By.css('[role="dialog"][aria-label="Thêm tài khoản nhân sự"]'),
              8_000
            );
            await clearAndType(await dialog.findElement(By.id("staff-email")), ROLE_CREDENTIALS.ADMIN.email);
            await clearAndType(await dialog.findElement(By.id("staff-password")), "ValidPass@123");
            const branchSel = await dialog.findElement(By.id("staff-branch"));
            const opts = await branchSel.findElements(By.css("option"));
            if (opts.length > 1) await opts[1].click();
            await (await dialog.findElement(By.xpath('.//button[@type="submit"]'))).click();
            await driver.sleep(900);
            const stillOpen = await driver.findElements(
              By.css('[role="dialog"][aria-label="Thêm tài khoản nhân sự"]')
            );
            assert.equal(stillOpen.length, 1, "Tạo tài khoản nhân sự trùng email phải giữ hộp thoại mở và hiển thị lỗi");
            await (await dialog.findElement(By.xpath('.//button[normalize-space(.)="Huỷ"]'))).click();
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin-create-edit-validation_${tc.id}`);
        throw err;
      }
    });
  }
});
