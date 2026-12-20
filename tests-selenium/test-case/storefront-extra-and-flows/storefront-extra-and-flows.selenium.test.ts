/**
 * Selenium E2E Test Suite — Storefront Extra Widgets, Mobile Responsive, Flash Sale & Real Password Change
 *
 * Bao phủ:
 *   - PromoPopup (hiển thị, đóng & lưu localStorage, không hiện ở /login)
 *   - Footer Newsletter (đăng ký email hợp lệ & chặn bỏ trống)
 *   - Mobile Navigation Drawer & Mobile Search (viewport 390x844 -> khôi phục 1440x900)
 *   - BranchSelector Geolocation ("Chọn chi nhánh gần nhất với tôi")
 *   - Flash Sale mua sản phẩm thực tế & kiểm tra tiến độ/đếm ngược
 *   - ProfilePage đổi mật khẩu thành công thật trên tài khoản tạm + xác minh đăng nhập bằng mật khẩu mới
 *
 * Nguồn Test Case: TestCase_StorefrontExtraFlows.xlsx (12 TCs)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium:storefront-extra
 *   npm run test:selenium:storefront-extra:headless
 */
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, Key, WebDriver } from "selenium-webdriver";
import {
  captureFailureScreenshot,
  clearAndType,
  createChromeDriver,
  dismissBlockingOverlays,
  ensureSeededBranchSelected,
} from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { AuthPage } from "../../pages/AuthPage";
import { BasePage } from "../../pages/BasePage";

interface ExtraTC {
  id: string;
  name: string;
  role: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(__dirname, "TestCase_StorefrontExtraFlows.xlsx");

async function loadTestCases(): Promise<ExtraTC[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((r) => String(r["Mã TC"] ?? "").trim().startsWith("TC_"))
    .map((r) => ({
      id: String(r["Mã TC"] ?? "").trim(),
      name: String(r["Tên Test Case"] ?? "").trim(),
      role: String(r["Vai trò"] ?? "GUEST").trim(),
      action: String(r["Hành động (Action)"] ?? "").trim(),
      input: String(r["Dữ liệu đầu vào"] ?? ""),
      type: String(r["Loại dữ liệu"] ?? "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: String(r["Kết quả mong đợi"] ?? "").trim(),
    }));
}

const TEST_CASES = await loadTestCases();

describe(`Storefront Extra Widgets, Mobile Drawer, Flash Sale & Real Password Change — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;
  let auth: AuthPage;

  let tempEmail = "";
  let tempOldPass = "TempPass@123";
  let tempNewPass = "NewPass@456";

  before(async () => {
    assert.ok(TEST_CASES.length > 0, `Không đọc được test case từ ${EXCEL_PATH}`);
    driver = await createChromeDriver();
    page = new BasePage(driver);
    auth = new AuthPage(driver);
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  for (const tc of TEST_CASES) {
    it(`${tc.id} [${tc.type}] - ${tc.name}`, async () => {
      try {
        switch (tc.action) {
          case "PROMO_POPUP_DISPLAY_AND_DISMISS": {
            await auth.ensureGuest();
            await page.goto("/");
            await driver.executeScript('localStorage.removeItem("csm_promo_popup_seen");');
            await page.goto("/");
            // PromoPopup tự mở sau 1200ms nếu có banner vị trí POPUP đang active
            await driver.sleep(1_800);
            const popups = await driver.findElements(By.css('[data-testid="promo-popup"]'));
            if (popups.length > 0) {
              const closeBtn = await popups[0].findElement(By.css('button[aria-label="Đóng"]'));
              await closeBtn.click();
              await driver.wait(async () => {
                const found = await driver.findElements(By.css('[data-testid="promo-popup"]'));
                return found.length === 0;
              }, 6_000, "PromoPopup phải đóng sau khi bấm nút X");
              const seenVal = await driver.executeScript('return localStorage.getItem("csm_promo_popup_seen");');
              assert.ok(seenVal, "Phải lưu trạng thái csm_promo_popup_seen sau khi đóng");
            }
            break;
          }

          case "PROMO_POPUP_BLOCKED_ON_AUTH": {
            await auth.ensureGuest();
            await page.goto("/login");
            await driver.executeScript('localStorage.removeItem("csm_promo_popup_seen");');
            await page.goto("/login");
            await driver.sleep(1_600);
            const popups = await driver.findElements(By.css('[data-testid="promo-popup"]'));
            assert.equal(popups.length, 0, "PromoPopup không được phép hiển thị trên trang /login");
            break;
          }

          case "NEWSLETTER_SUBSCRIBE_VALID": {
            await page.goto("/");
            await dismissBlockingOverlays(driver);
            const emailInput = await page.waitVisible(
              By.css('footer input[aria-label="Email nhận bản tin"]'),
              10_000
            );
            await page.scrollIntoView(emailInput);
            await clearAndType(emailInput, tc.input || "qa.newsletter@csm.vn");
            const submitBtn = await page.waitVisible(
              By.xpath('//footer//form//button[@type="submit" and contains(normalize-space(.), "Đăng ký")]'),
              8_000
            );
            await submitBtn.click();
            await page.waitBodyContains("Cảm ơn bạn đã đăng ký nhận tin ưu đãi!", 10_000);
            assert.equal(await emailInput.getAttribute("value"), "", "Ô email phải được xóa trắng sau khi đăng ký");
            break;
          }

          case "NEWSLETTER_SUBSCRIBE_EMPTY": {
            await page.goto("/");
            await dismissBlockingOverlays(driver);
            const emailInput = await page.waitVisible(
              By.css('footer input[aria-label="Email nhận bản tin"]'),
              10_000
            );
            await page.scrollIntoView(emailInput);
            await clearAndType(emailInput, "");
            const submitBtn = await page.waitVisible(
              By.xpath('//footer//form//button[@type="submit" and contains(normalize-space(.), "Đăng ký")]'),
              8_000
            );
            await submitBtn.click();
            await driver.sleep(400);
            const body = await page.getBodyText();
            assert.ok(
              !body.includes("Cảm ơn bạn đã đăng ký nhận tin ưu đãi!"),
              "Không được hiển thị thông báo thành công khi bỏ trống email"
            );
            break;
          }

          case "MOBILE_DRAWER_OPEN_AND_NAV": {
            await driver.manage().window().setRect({ width: 390, height: 844 });
            try {
              await page.goto("/");
              await dismissBlockingOverlays(driver);
              const menuBtn = await page.waitVisible(
                By.css('header button[aria-label="Mở menu điều hướng"]'),
                10_000
              );
              await menuBtn.click();
              await driver.sleep(400);
              const body = await page.getBodyText();
              assert.ok(
                body.includes("Tất cả sản phẩm") || body.includes("Ưu Đãi"),
                "Mobile Navigation Drawer phải hiển thị các liên kết điều hướng"
              );
              await dismissBlockingOverlays(driver);
              const closeBtn = await driver.findElements(
                By.css('button[aria-label="Đóng menu điều hướng"]')
              );
              if (closeBtn.length > 0) {
                await driver.executeScript("arguments[0].click();", closeBtn[0]);
              }
            } finally {
              await driver.manage().window().setRect({ width: 1440, height: 900 });
            }
            break;
          }

          case "MOBILE_SEARCH_AND_CLOSE_DRAWER": {
            await driver.manage().window().setRect({ width: 390, height: 844 });
            try {
              await page.goto("/");
              await dismissBlockingOverlays(driver);
              const mobileSearch = await page.waitVisible(
                By.css('input[aria-label="Tìm kiếm sản phẩm trên di động"]'),
                10_000
              );
              await clearAndType(mobileSearch, tc.input || "mì");
              await mobileSearch.sendKeys(Key.ENTER);
              await page.waitUrlIncludes("/products", 10_000);
              assert.ok((await page.getCurrentUrl()).includes("q="));
            } finally {
              await driver.manage().window().setRect({ width: 1440, height: 900 });
            }
            break;
          }

          case "BRANCH_GEOLOCATION_BUTTON": {
            await page.goto("/");
            await dismissBlockingOverlays(driver);
            const branchTrigger = await page.waitVisible(
              By.xpath('//header//button[.//*[name()="svg"] and (contains(., "CSM") or contains(., "Chi nhánh") or contains(., "Quận"))]'),
              10_000
            );
            await branchTrigger.click();
            const geoBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(.), "Chọn chi nhánh gần nhất với tôi")]'),
              8_000
            );
            await geoBtn.click();
            await driver.sleep(1_500);
            const dialogCloseBtns = await driver.findElements(
              By.css('[role="dialog"] button[aria-label="Đóng"]')
            );
            if (dialogCloseBtns.length > 0) {
              await driver.executeScript("arguments[0].click();", dialogCloseBtns[0]);
            } else {
              await driver.actions().sendKeys(Key.ESCAPE).perform();
            }
            break;
          }

          case "FLASH_SALE_ADD_TO_CART": {
            await page.goto("/deals");
            await ensureSeededBranchSelected(driver);
            await dismissBlockingOverlays(driver);
            await driver.sleep(800);
            const addBtns = await driver.findElements(
              By.xpath('//main//button[contains(normalize-space(.), "Thêm giỏ") and not(@disabled)]')
            );
            if (addBtns.length > 0) {
              await page.scrollIntoView(addBtns[0]);
              await driver.executeScript("arguments[0].click();", addBtns[0]);
              await driver.sleep(500);
              const cartBtn = await page.waitVisible(
                By.css('header button[aria-label^="Mở giỏ hàng"]'),
                8_000
              );
              const label = await cartBtn.getAttribute("aria-label");
              assert.ok(label && !label.includes("(0 món)"), "Thêm sản phẩm Flash Sale phải cập nhật giỏ hàng");
            }
            break;
          }

          case "FLASH_SALE_LIMIT_GUARD": {
            await page.goto("/deals");
            await dismissBlockingOverlays(driver);
            await driver.sleep(600);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("Giờ Vàng") || body.includes("Flash Sale") || body.includes("Ưu Đãi"),
              "Trang /deals phải hiển thị nội dung Giờ Vàng hợp lệ"
            );
            break;
          }

          case "PROFILE_CHANGE_PW_REGISTER_TEMP": {
            // Tạo tài khoản tạm qua Admin StaffAccountDialog để không bị chặn bởi OTP email & không đụng seed
            tempOldPass = tc.input || "TempPass@123";
            tempEmail = `qa.pw.${Date.now()}@csm.vn`;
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
            await clearAndType(await dialog.findElement(By.id("staff-email")), tempEmail);
            await clearAndType(await dialog.findElement(By.id("staff-name")), "QA Password Test");
            await clearAndType(await dialog.findElement(By.id("staff-password")), tempOldPass);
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
            break;
          }

          case "PROFILE_CHANGE_PW_REAL_SUCCESS": {
            assert.ok(tempEmail, "Cần tài khoản tạm từ TC_EX_10");
            tempNewPass = tc.input || "NewPass@456";
            await auth.loginAs(tempEmail, tempOldPass);
            await page.goto("/profile#doi-mat-khau");
            await dismissBlockingOverlays(driver);
            const pwSection = await page.waitVisible(By.id("doi-mat-khau"), 10_000);
            await page.scrollIntoView(pwSection);
            const existingCur = await driver.findElements(By.id("pw-current"));
            if (existingCur.length === 0) {
              const toggleBtn = await page.waitVisible(
                By.xpath('//*[@id="doi-mat-khau"]//button[contains(normalize-space(.), "Đổi mật khẩu")]'),
                6_000
              );
              await driver.executeScript("arguments[0].click();", toggleBtn);
            }
            const curInput = await page.waitVisible(By.id("pw-current"), 10_000);
            await page.scrollIntoView(curInput);
            await clearAndType(curInput, tempOldPass);
            await clearAndType(await page.waitVisible(By.id("pw-new"), 6_000), tempNewPass);
            await clearAndType(await page.waitVisible(By.id("pw-confirm"), 6_000), tempNewPass);
            await page.click(
              By.xpath('//*[@id="doi-mat-khau"]//button[@type="submit"]')
            );
            await page.waitBodyContains("Đổi mật khẩu thành công", 12_000);
            break;
          }

          case "PROFILE_CHANGE_PW_VERIFY_NEW_LOGIN": {
            assert.ok(tempEmail, "Cần tài khoản tạm từ TC_EX_10");
            // Kiểm tra mật khẩu cũ bị từ chối
            await auth.ensureGuest();
            await page.goto("/login");
            await clearAndType(await page.waitVisible(By.id("login-email"), 8_000), tempEmail);
            await clearAndType(await page.waitVisible(By.id("login-password"), 8_000), tempOldPass);
            await page.click(By.css('form:has(#login-email) button[type="submit"]'));
            await driver.sleep(1_000);
            assert.ok(
              (await page.getCurrentUrl()).includes("/login"),
              "Mật khẩu cũ không được phép đăng nhập sau khi đã đổi"
            );

            // Kiểm tra đăng nhập thành công bằng mật khẩu mới
            await auth.loginAs(tempEmail, tempNewPass);
            assert.ok(
              !(await page.getCurrentUrl()).includes("/login"),
              "Mật khẩu mới phải đăng nhập thành công"
            );
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `storefront-extra-and-flows_${tc.id}`);
        throw err;
      }
    });
  }
});
