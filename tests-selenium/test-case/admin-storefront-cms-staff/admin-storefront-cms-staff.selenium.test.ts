/**
 * Selenium E2E Test Suite — Storefront CMS (Banner/Section/Layout), Staff Role Change, Customer Detail & DateRangePicker
 *
 * Bao phủ:
 *   - BannerManager (4 vị trí, validation, tạo mới kèm ảnh, bật/tắt, sửa, xóa)
 *   - SectionManager (chuyển loại khối, chỉnh sửa & lưu)
 *   - LayoutManager (ẩn/hiện, đổi thứ tự, lưu & khôi phục mặc định)
 *   - StaffAccountDialog mode="role" (đổi vai trò STAFF -> BRANCH_MANAGER -> CUSTOMER)
 *   - CustomerDetailPage (/admin/customers/:id: xem hồ sơ, khóa/mở khóa, ID không tồn tại)
 *   - DateRangePicker trên /admin/vouchers, /admin/combos, /admin/orders
 *
 * Nguồn Test Case: TestCase_AdminStorefrontCmsStaff.xlsx (16 TCs)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- admin-storefront-cms-staff
 *   npm run test:selenium:headless -- admin-storefront-cms-staff
 */
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { captureFailureScreenshot, clearAndType, createChromeDriver } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { AdminListPage } from "../../pages/AdminListPage";
import { AuthPage } from "../../pages/AuthPage";

interface CmsStaffTC {
  id: string;
  name: string;
  role: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(__dirname, "TestCase_AdminStorefrontCmsStaff.xlsx");
const SAMPLE_IMAGE = path.resolve(__dirname, "../../fixtures/sample.png");

async function loadTestCases(): Promise<CmsStaffTC[]> {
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

describe(`Admin Storefront CMS, Staff Role, Customer Detail & DateRange — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: AdminListPage;
  let auth: AuthPage;

  let createdBannerTitle = "";
  let tempStaffEmail = "";

  async function openStorefrontTab(tabText: string): Promise<void> {
    await auth.ensureRole("ADMIN");
    await page.goto("/admin/storefront");
    await page.waitVisible(By.css("h1"), 10_000);
    const tab = await page.waitVisible(
      By.xpath(`//button[contains(normalize-space(.), "${tabText}") and not(contains(normalize-space(.), "Banner chào"))]`),
      10_000
    );
    await tab.click();
    await driver.sleep(400);
  }

  async function ensureTempStaffExists(): Promise<string> {
    if (tempStaffEmail) return tempStaffEmail;
    await auth.ensureRole("ADMIN");
    await page.goto("/admin/customers");
    await page.waitNoSkeleton();
    const email = `qa.role.${Date.now()}@csm.vn`;
    await page.click(
      By.xpath('//button[contains(normalize-space(.), "Thêm nhân sự") or contains(normalize-space(.), "Thêm tài khoản")]')
    );
    const dialog = await page.waitVisible(
      By.css('[role="dialog"][aria-label="Thêm tài khoản nhân sự"]'),
      8_000
    );
    await clearAndType(await dialog.findElement(By.id("staff-email")), email);
    await clearAndType(await dialog.findElement(By.id("staff-name")), "QA Role Test");
    await clearAndType(await dialog.findElement(By.id("staff-password")), "RolePass@123");
    const branchSel = await dialog.findElement(By.id("staff-branch"));
    const opts = await branchSel.findElements(By.css("option"));
    if (opts.length > 1) await opts[1].click();
    await (await dialog.findElement(By.xpath('.//button[@type="submit"]'))).click();
    await driver.wait(async () => {
      const found = await driver.findElements(
        By.css('[role="dialog"][aria-label="Thêm tài khoản nhân sự"]')
      );
      return found.length === 0;
    }, 10_000);
    tempStaffEmail = email;
    return email;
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
          case "BANNER_PLACEMENT_TABS": {
            await openStorefrontTab("Banner");
            for (const p of ["HOME_HERO", "PRODUCTS_TOP", "CART", "POPUP"]) {
              const tab = await page.waitVisible(By.css(`[data-testid="placement-${p}"]`), 8_000);
              await tab.click();
              assert.equal(await tab.getAttribute("aria-selected"), "true", `Tab ${p} phải được chọn`);
            }
            await page.click(By.css('[data-testid="placement-HOME_HERO"]'));
            break;
          }

          case "BANNER_CREATE_VALIDATION": {
            await openStorefrontTab("Banner");
            await page.click(By.css('[data-testid="banner-create"]'));
            await page.click(
              By.xpath('//form//button[@type="submit" and contains(normalize-space(.), "Thêm banner")]')
            );
            const body = await page.getBodyText();
            assert.ok(
              body.includes("Vui lòng") || body.includes("tiêu đề") || body.includes("ảnh"),
              "Submit form banner rỗng phải báo lỗi validation"
            );
            await page.click(By.xpath('//form//button[normalize-space(.)="Hủy"]'));
            break;
          }

          case "BANNER_CREATE_WITH_IMAGE": {
            await openStorefrontTab("Banner");
            createdBannerTitle = `${tc.input}_${Date.now()}`;
            await page.click(By.css('[data-testid="banner-create"]'));

            // Tải ảnh lên hoặc fallback URL ảnh nếu upload bị hạn chế
            const fileInputs = await driver.findElements(By.css('form input[type="file"]'));
            if (fileInputs.length > 0) {
              await fileInputs[0].sendKeys(SAMPLE_IMAGE);
              await driver.sleep(1_200);
            }
            const urlInput = await page.waitVisible(
              By.css('form input[placeholder*="dán link ảnh"]'),
              6_000
            );
            if (!(await urlInput.getAttribute("value"))) {
              await clearAndType(urlInput, "https://placehold.co/800x400/png");
            }
            const titleInput = await page.waitVisible(
              By.css('form input[placeholder="Giờ Vàng Tiện Lợi"]'),
              6_000
            );
            await clearAndType(titleInput, createdBannerTitle);
            await page.click(
              By.xpath('//form//button[@type="submit" and contains(normalize-space(.), "Thêm banner")]')
            );
            await page.waitBodyContains(createdBannerTitle, 12_000);
            break;
          }

          case "BANNER_TOGGLE_EDIT_DELETE": {
            assert.ok(createdBannerTitle, "Cần banner vừa tạo ở TC_CMS_03");
            await openStorefrontTab("Banner");
            await page.waitBodyContains(createdBannerTitle, 10_000);

            const rowXpath = `//*[@data-testid="banner-row" and contains(., "${createdBannerTitle}")]`;
            // Tắt rồi bật lại
            const toggleBtn = await page.waitVisible(
              By.xpath(`${rowXpath}//button[contains(normalize-space(.), "Tắt") or contains(normalize-space(.), "Bật")]`),
              8_000
            );
            await toggleBtn.click();
            await driver.sleep(600);

            // Sửa tiêu đề
            const editBtn = await page.waitVisible(
              By.xpath(`${rowXpath}//button[contains(normalize-space(.), "Sửa")]`),
              8_000
            );
            await editBtn.click();
            const updatedTitle = `${createdBannerTitle}_EDITED`;
            const titleInput = await page.waitVisible(
              By.css('form input[placeholder="Giờ Vàng Tiện Lợi"]'),
              8_000
            );
            await clearAndType(titleInput, updatedTitle);
            await page.click(
              By.xpath('//form//button[@type="submit" and contains(normalize-space(.), "Lưu thay đổi")]')
            );
            await page.waitBodyContains(updatedTitle, 10_000);
            createdBannerTitle = updatedTitle;

            // Xóa dọn sạch
            const delBtn = await page.waitVisible(
              By.xpath(`//*[@data-testid="banner-row" and contains(., "${updatedTitle}")]//button[@aria-label="Xóa banner"]`),
              8_000
            );
            await delBtn.click();
            await page.confirmDialogAction(["Xóa banner", "Xoá banner", "Xác nhận"]);
            await driver.sleep(700);
            break;
          }

          case "SECTION_SWITCH_TYPES": {
            await openStorefrontTab("Khối sản phẩm");
            const sectionBtns = await driver.findElements(
              By.xpath('//button[.//span[contains(normalize-space(.), "món") or contains(normalize-space(.), "Tự động")]]')
            );
            assert.ok(sectionBtns.length >= 2, "Tab Khối sản phẩm phải có ít nhất 2 loại khối");
            for (const btn of sectionBtns.slice(0, 3)) {
              await btn.click();
              await driver.sleep(300);
            }
            break;
          }

          case "SECTION_EDIT_AND_SAVE": {
            await openStorefrontTab("Khối sản phẩm");
            // Chọn 1 khối không phải FLASH_SALE để có ô nhập tiêu đề/mô tả
            const sectionBtns = await driver.findElements(
              By.xpath('//button[.//span[contains(normalize-space(.), "món") or contains(normalize-space(.), "Tự động")]]')
            );
            if (sectionBtns.length > 1) {
              await sectionBtns[1].click();
              await driver.sleep(400);
            }
            const saveBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(.), "Lưu khối") or contains(normalize-space(.), "Lưu thay đổi") or contains(normalize-space(.), "Lưu")]'),
              8_000
            );
            await page.scrollIntoView(saveBtn);
            await saveBtn.click();
            await driver.sleep(800);
            break;
          }

          case "LAYOUT_REORDER_AND_TOGGLE": {
            await openStorefrontTab("Bố cục");
            await page.waitVisible(By.css('[data-testid="layout-list"]'), 10_000);
            const toggleBtns = await driver.findElements(
              By.css('[data-testid="layout-list"] button[aria-pressed]')
            );
            assert.ok(toggleBtns.length > 0, "LayoutManager phải hiển thị danh sách nút ẩn/hiện khối");
            await toggleBtns[0].click();
            await driver.sleep(300);
            const saveBtn = await page.waitVisible(By.css('[data-testid="layout-save"]'), 6_000);
            assert.equal(
              await saveBtn.getAttribute("disabled"),
              null,
              "Nút Lưu bố cục phải được bật sau khi thay đổi trạng thái khối"
            );
            break;
          }

          case "LAYOUT_SAVE_AND_RESTORE": {
            await openStorefrontTab("Bố cục");
            await page.waitVisible(By.css('[data-testid="layout-list"]'), 10_000);
            const moveDownBtns = await driver.findElements(
              By.css('[data-testid="layout-list"] button[aria-label*="xuống"]:not([disabled])')
            );
            if (moveDownBtns.length > 0) {
              await moveDownBtns[0].click();
              await driver.sleep(300);
            }
            const saveBtn = await page.waitVisible(By.css('[data-testid="layout-save"]'), 6_000);
            if ((await saveBtn.getAttribute("disabled")) === null) {
              await saveBtn.click();
              await page.waitBodyContains("Đã lưu bố cục trang chủ", 10_000);
            }
            const resetBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(.), "Khôi phục mặc định")]'),
              8_000
            );
            if ((await resetBtn.getAttribute("disabled")) === null) {
              await resetBtn.click();
              await page.confirmDialogAction(["Khôi phục", "Xác nhận"]);
              await page.waitBodyContains("Đã khôi phục bố cục", 10_000);
            }
            break;
          }

          case "STAFF_ROLE_CHANGE_OPEN_AND_PROMOTE": {
            const email = await ensureTempStaffExists();
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            await page.search(email);
            await page.waitBodyContains(email, 10_000);

            await page.openRowAction(0, "Đổi vai trò");
            const dialog = await page.waitVisible(
              By.css('[role="dialog"][aria-label="Đổi vai trò / chi nhánh"]'),
              8_000
            );
            const roleSelect = await dialog.findElement(By.id("staff-role"));
            await roleSelect.findElement(By.css('option[value="BRANCH_MANAGER"]')).click();
            const branchSel = await dialog.findElement(By.id("staff-branch"));
            const opts = await branchSel.findElements(By.css("option"));
            if (opts.length > 1 && !(await branchSel.getAttribute("value"))) {
              await opts[1].click();
            }
            await (await dialog.findElement(By.xpath('.//button[@type="submit"]'))).click();
            await driver.wait(async () => {
              const found = await driver.findElements(
                By.css('[role="dialog"][aria-label="Đổi vai trò / chi nhánh"]')
              );
              return found.length === 0;
            }, 10_000);
            await page.waitBodyContains("Quản lý chi nhánh", 10_000);
            break;
          }

          case "STAFF_ROLE_REVOKE_TO_CUSTOMER": {
            const email = await ensureTempStaffExists();
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            await page.search(email);
            await page.waitBodyContains(email, 10_000);

            await page.openRowAction(0, "Đổi vai trò");
            const dialog = await page.waitVisible(
              By.css('[role="dialog"][aria-label="Đổi vai trò / chi nhánh"]'),
              8_000
            );
            const roleSelect = await dialog.findElement(By.id("staff-role"));
            await roleSelect.findElement(By.css('option[value="CUSTOMER"]')).click();
            await (await dialog.findElement(By.xpath('.//button[@type="submit"]'))).click();
            await driver.wait(async () => {
              const found = await driver.findElements(
                By.css('[role="dialog"][aria-label="Đổi vai trò / chi nhánh"]')
              );
              return found.length === 0;
            }, 10_000);
            await page.waitBodyContains("Khách hàng", 10_000);
            break;
          }

          case "CUSTOMER_DETAIL_INFO_FIELDS": {
            const email = await ensureTempStaffExists();
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            await page.search(email);
            await page.waitBodyContains(email, 10_000);

            await page.openRowAction(0, "Xem chi tiết");
            await page.waitUrlIncludes("/admin/customers/");
            await page.waitBodyContains("Chi Tiết Người Dùng", 10_000);
            const body = await page.getBodyText();
            assert.ok(body.includes("Họ và tên") && body.includes("Email"));
            await page.click(By.css('button[aria-label="Quay lại Quản lý người dùng"]'));
            await page.waitUrlIncludes("/admin/customers");
            break;
          }

          case "CUSTOMER_DETAIL_LOCK_UNLOCK": {
            const email = await ensureTempStaffExists();
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            await page.search(email);
            await page.waitBodyContains(email, 10_000);
            await page.openRowAction(0, "Xem chi tiết");
            await page.waitBodyContains("Chi Tiết Người Dùng", 10_000);

            await page.click(By.xpath('//button[contains(normalize-space(.), "Khóa tài khoản")]'));
            await page.confirmDialogAction(["Khóa tài khoản", "Khóa", "Xác nhận"]);
            await page.waitVisible(By.xpath('//button[contains(normalize-space(.), "Mở khóa tài khoản")]'), 10_000);

            await page.click(By.xpath('//button[contains(normalize-space(.), "Mở khóa tài khoản")]'));
            await page.confirmDialogAction(["Mở khóa tài khoản", "Mở khóa", "Xác nhận"]);
            await page.waitVisible(By.xpath('//button[contains(normalize-space(.), "Khóa tài khoản")]'), 10_000);
            break;
          }

          case "CUSTOMER_DETAIL_INVALID_ID": {
            await auth.ensureRole("ADMIN");
            await page.goto(`/admin/customers/${tc.input || "khong-ton-tai-999"}`);
            await page.waitBodyContains("Không tìm thấy tài khoản người dùng", 10_000);
            await page.click(By.xpath('//button[contains(normalize-space(.), "Quay lại danh sách người dùng")]'));
            await page.waitUrlIncludes("/admin/customers");
            break;
          }

          case "DATERANGE_FILTER_VOUCHERS": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/vouchers");
            await page.waitLoaded("Quản lý voucher");
            const dateTriggers = await driver.findElements(
              By.xpath('//button[contains(normalize-space(.), "Khoảng ngày") or contains(normalize-space(.), "Từ ngày") or contains(@aria-label, "ngày")]')
            );
            if (dateTriggers.length > 0) {
              await dateTriggers[0].click();
              await driver.sleep(300);
              const dayBtns = await driver.findElements(
                By.xpath('(//*[@role="dialog"] | //div[contains(@class,"z-50") or contains(@class,"shadow-")])//button[normalize-space(.)="1" or normalize-space(.)="15"]')
              );
              if (dayBtns.length >= 2) {
                await dayBtns[0].click();
                await dayBtns[1].click();
                await driver.sleep(400);
              }
            }
            const resetBtns = await driver.findElements(By.css('button[aria-label="Đặt lại bộ lọc"]'));
            if (resetBtns.length > 0 && (await resetBtns[0].isEnabled())) {
              await resetBtns[0].click();
            }
            break;
          }

          case "DATERANGE_FILTER_COMBOS": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/combos");
            await page.waitLoaded("Quản lý combo");
            const dateTriggers = await driver.findElements(
              By.xpath('//button[contains(normalize-space(.), "Khoảng ngày") or contains(normalize-space(.), "Từ ngày") or contains(@aria-label, "ngày")]')
            );
            if (dateTriggers.length > 0) {
              await dateTriggers[0].click();
              await driver.sleep(300);
              const dayBtns = await driver.findElements(
                By.xpath('(//*[@role="dialog"] | //div[contains(@class,"z-50") or contains(@class,"shadow-")])//button[normalize-space(.)="1" or normalize-space(.)="15"]')
              );
              if (dayBtns.length >= 2) {
                await dayBtns[0].click();
                await dayBtns[1].click();
                await driver.sleep(400);
              }
            }
            const resetBtns = await driver.findElements(By.css('button[aria-label="Đặt lại bộ lọc"]'));
            if (resetBtns.length > 0 && (await resetBtns[0].isEnabled())) {
              await resetBtns[0].click();
            }
            break;
          }

          case "DATERANGE_FILTER_ORDERS": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/orders");
            await page.waitLoaded("Quản lý đơn hàng");
            const dateInputs = await driver.findElements(
              By.css('input[type="date"], button[aria-label*="ngày" i]')
            );
            if (dateInputs.length > 0) {
              await page.scrollIntoView(dateInputs[0]);
              await dateInputs[0].click();
              await driver.sleep(300);
            }
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin-storefront-cms-staff_${tc.id}`);
        throw err;
      }
    });
  }
});
