/**
 * Selenium E2E Test Suite — Quên mật khẩu & Hồ sơ tài khoản (Auth Account)
 *
 * Nguồn Test Case: TestCase_AuthAccount.xlsx (20 TCs)
 * Kiến trúc: Page Object Model (BasePage + AuthPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- auth-account
 *   npm run test:selenium:headless -- auth-account
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../../config";
import { createChromeDriver, captureFailureScreenshot, clearAndType, dismissBlockingOverlays } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { BasePage } from "../../pages/BasePage";
import { AuthPage } from "../../pages/AuthPage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.join(__dirname, "TestCase_AuthAccount.xlsx");
const SAMPLE_IMAGE = path.resolve(__dirname, "../../fixtures/sample.png");
const SEED_PASS = SELENIUM_CONFIG.customerPassword;

interface AuthAccountTC {
  id: string;
  name: string;
  account: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<AuthAccountTC[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((r) => String(r["Mã TC"] ?? "").trim().startsWith("TC_"))
    .map((r) => ({
      id: String(r["Mã TC"] ?? "").trim(),
      name: String(r["Tên Test Case"] ?? "").trim(),
      account: String(r["Tài khoản / Email"] ?? "").trim(),
      action: String(r["Hành động (Action)"] ?? "").trim(),
      input: String(r["Dữ liệu đầu vào"] ?? ""),
      type: String(r["Loại dữ liệu"] ?? "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: String(r["Kết quả mong đợi"] ?? "").trim(),
    }));
}

const TEST_CASES = await loadTestCases();

async function dismissBranchModalIfPresent(driver: WebDriver): Promise<void> {
  await driver.sleep(500);
  await dismissBlockingOverlays(driver);
}

async function openForgotStep2(driver: WebDriver, page: BasePage, email: string): Promise<string> {
  await page.goto("/forgot-password");
  await dismissBranchModalIfPresent(driver);
  const emailInput = await page.waitVisible(By.id("forgot-email"));
  await clearAndType(emailInput, email);
  await page.click(By.css('form:has(#forgot-email) button[type="submit"]'));
  await page.waitVisible(By.id("reset-code"), 12_000);

  const devEls = await driver.findElements(By.css('[data-testid="dev-reset-code"] b'));
  if (devEls.length > 0) {
    return (await devEls[0].getText()).trim();
  }
  return "";
}

describe(`CSM Auth Account (Forgot Password & Profile) — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;
  let auth: AuthPage;

  before(async () => {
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
          case "GUARD_PROFILE_ANON": {
            await auth.clearSession();
            await page.goto("/profile");
            await page.waitUrlIncludes("/login");
            assert.ok((await page.getCurrentUrl()).includes("/login"));
            break;
          }

          case "GUARD_FORGOT_AUTH": {
            await auth.loginAs(tc.account || "customer1@csm.vn");
            await page.goto("/forgot-password");
            await page.waitUrlIncludes("/profile");
            assert.ok((await page.getCurrentUrl()).includes("/profile"));
            break;
          }

          case "FORGOT_EMPTY_EMAIL": {
            await auth.clearSession();
            await page.goto("/forgot-password");
            await dismissBranchModalIfPresent(driver);
            await page.waitVisible(By.id("forgot-email"));
            await page.click(By.css('form:has(#forgot-email) button[type="submit"]'));
            await driver.sleep(400);
            const step2 = await driver.findElements(By.id("reset-code"));
            assert.equal(step2.length, 0, "Không được chuyển sang Bước 2 khi bỏ trống email");
            assert.ok((await page.getCurrentUrl()).includes("/forgot-password"));
            break;
          }

          case "FORGOT_INVALID_EMAIL": {
            await auth.clearSession();
            await page.goto("/forgot-password");
            await dismissBranchModalIfPresent(driver);
            const input = await page.waitVisible(By.id("forgot-email"));
            await clearAndType(input, tc.input || tc.account);
            await page.click(By.css('form:has(#forgot-email) button[type="submit"]'));
            await driver.sleep(400);
            const step2 = await driver.findElements(By.id("reset-code"));
            assert.equal(step2.length, 0, "Email sai định dạng không được sang Bước 2");
            break;
          }

          case "FORGOT_REQUEST_OTP": {
            await auth.clearSession();
            await openForgotStep2(driver, page, tc.account);
            const codeEl = await driver.findElement(By.id("reset-code"));
            assert.ok(await codeEl.isDisplayed(), "Phải hiển thị ô nhập mã OTP ở Bước 2");
            const resendBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Gửi lại mã")]')
            );
            assert.ok(await resendBtn.isDisplayed(), "Phải hiển thị nút Gửi lại mã");
            break;
          }

          case "FORGOT_SHORT_OTP": {
            await auth.clearSession();
            await openForgotStep2(driver, page, tc.account);
            await clearAndType(await driver.findElement(By.id("reset-code")), tc.input);
            await clearAndType(await driver.findElement(By.id("reset-password")), "NewPass@123");
            await clearAndType(await driver.findElement(By.id("reset-confirm-password")), "NewPass@123");
            await page.click(By.css('form:has(#reset-code) button[type="submit"]'));
            const alertEl = await page.waitVisible(By.css('[role="alert"]'));
            const text = await alertEl.getText();
            assert.ok(text.includes("6 chữ số"), `Kỳ vọng báo lỗi 6 chữ số, nhận được: ${text}`);
            break;
          }

          case "FORGOT_SHORT_PASS": {
            await auth.clearSession();
            await openForgotStep2(driver, page, tc.account);
            await clearAndType(await driver.findElement(By.id("reset-code")), "123456");
            await clearAndType(await driver.findElement(By.id("reset-password")), tc.input);
            await clearAndType(await driver.findElement(By.id("reset-confirm-password")), tc.input);
            // Bỏ qua HTML5 minLength bằng JS submit hoặc kiểm tra validity
            await driver.executeScript(
              'document.getElementById("reset-code").closest("form").noValidate = true;'
            );
            await page.click(By.css('form:has(#reset-code) button[type="submit"]'));
            const alertEl = await page.waitVisible(By.css('[role="alert"]'));
            const text = await alertEl.getText();
            assert.ok(text.includes("6 ký tự"), `Kỳ vọng báo lỗi 6 ký tự, nhận được: ${text}`);
            break;
          }

          case "FORGOT_MISMATCH_PASS": {
            await auth.clearSession();
            await openForgotStep2(driver, page, tc.account);
            const [pw1, pw2] = tc.input.split("|");
            await clearAndType(await driver.findElement(By.id("reset-code")), "123456");
            await clearAndType(await driver.findElement(By.id("reset-password")), pw1);
            await clearAndType(await driver.findElement(By.id("reset-confirm-password")), pw2);
            await page.click(By.css('form:has(#reset-code) button[type="submit"]'));
            const alertEl = await page.waitVisible(By.css('[role="alert"]'));
            const text = await alertEl.getText();
            assert.ok(text.includes("không khớp"), `Kỳ vọng báo lỗi không khớp, nhận được: ${text}`);
            break;
          }

          case "FORGOT_WRONG_OTP": {
            await auth.clearSession();
            await openForgotStep2(driver, page, tc.account);
            await clearAndType(await driver.findElement(By.id("reset-code")), tc.input);
            await clearAndType(await driver.findElement(By.id("reset-password")), "NewPass@123");
            await clearAndType(await driver.findElement(By.id("reset-confirm-password")), "NewPass@123");
            await page.click(By.css('form:has(#reset-code) button[type="submit"]'));
            const alertEl = await page.waitVisible(By.css('[role="alert"]'), 10_000);
            const text = await alertEl.getText();
            assert.ok(text.length > 0, "Phải hiển thị thông báo lỗi từ server khi nhập OTP sai");
            break;
          }

          case "FORGOT_CHANGE_EMAIL": {
            await auth.clearSession();
            await openForgotStep2(driver, page, tc.account);
            await page.click(By.xpath('//button[contains(normalize-space(), "Đổi email khác")]'));
            const emailEl = await page.waitVisible(By.id("forgot-email"));
            assert.ok(await emailEl.isDisplayed(), "Phải quay về form nhập email Bước 1");
            break;
          }

          case "FORGOT_RESET_SUCCESS": {
            await auth.clearSession();
            // BE chỉ phát mã mới sau 60 giây; các ca trước đã xin mã cho cùng tài khoản nên thử lại tới khi hết hạn chờ
            let devCode = await openForgotStep2(driver, page, tc.account);
            for (let waited = 0; !devCode && waited < 65_000; waited += 5_000) {
              await driver.sleep(5_000);
              devCode = await openForgotStep2(driver, page, tc.account);
            }
            assert.ok(/^\d{6}$/.test(devCode), "Cần tắt SMTP_HOST ở CSM-BE/.env để nhận devCode cho test tự động");
            const tempPass = tc.input || "TempReset@123";
            let changed = false;
            try {
              await clearAndType(await driver.findElement(By.id("reset-code")), devCode);
              await clearAndType(await driver.findElement(By.id("reset-password")), tempPass);
              await clearAndType(await driver.findElement(By.id("reset-confirm-password")), tempPass);
              await page.click(By.css('form:has(#reset-code) button[type="submit"]'));
              await page.waitUrlIncludes("/login", 12_000);
              changed = true;
              // Đăng nhập bằng mật khẩu mới để xác minh nghiệp vụ
              await auth.loginAs(tc.account, tempPass);
              assert.ok(!(await page.getCurrentUrl()).includes("/login"));
            } finally {
              // Khôi phục lại mật khẩu gốc để không ảnh hưởng bộ test khác
              if (changed) {
                await page.goto("/profile");
                await page.waitVisible(By.id("doi-mat-khau"));
                await page.click(By.xpath('//section[@id="doi-mat-khau"]//button[contains(normalize-space(), "Đổi mật khẩu")]'));
                await clearAndType(await page.waitVisible(By.id("pw-current")), tempPass);
                await clearAndType(await driver.findElement(By.id("pw-new")), SEED_PASS);
                await clearAndType(await driver.findElement(By.id("pw-confirm")), SEED_PASS);
                await page.click(By.xpath('//section[@id="doi-mat-khau"]//button[@type="submit"]'));
                await page.waitVisible(By.css('#doi-mat-khau [role="status"]'), 10_000);
              }
            }
            break;
          }

          case "PROFILE_VIEW": {
            await auth.loginAs(tc.account);
            await page.goto("/profile");
            await page.waitVisible(By.id("personal-info-title"));
            await page.waitVisible(By.id("password-title"));
            await page.waitVisible(By.id("shortcuts-title"));
            const statsSection = await page.waitVisible(By.css('section[aria-label="Thống kê mua sắm"]'));
            assert.ok(await statsSection.isDisplayed());
            break;
          }

          case "PROFILE_SHORT_NAME": {
            await auth.loginAs(tc.account);
            await page.goto("/profile");
            await page.waitVisible(By.id("personal-info-title"));
            await page.click(
              By.xpath('//section[@aria-labelledby="personal-info-title"]//button[contains(normalize-space(), "Chỉnh sửa")]')
            );
            await clearAndType(await page.waitVisible(By.id("profile-fullname")), tc.input);
            await page.click(By.css('form:has(#profile-fullname) button[type="submit"]'));
            const err = await page.waitVisible(
              By.css('section[aria-labelledby="personal-info-title"] [role="alert"]')
            );
            assert.ok((await err.getText()).includes("ít nhất 2 ký tự"));
            break;
          }

          case "PROFILE_INVALID_PHONE": {
            await auth.loginAs(tc.account);
            await page.goto("/profile");
            await page.waitVisible(By.id("personal-info-title"));
            await page.click(
              By.xpath('//section[@aria-labelledby="personal-info-title"]//button[contains(normalize-space(), "Chỉnh sửa")]')
            );
            await clearAndType(await page.waitVisible(By.id("profile-phone")), tc.input);
            await page.click(By.css('form:has(#profile-fullname) button[type="submit"]'));
            const err = await page.waitVisible(
              By.css('section[aria-labelledby="personal-info-title"] [role="alert"]')
            );
            assert.ok((await err.getText()).includes("Số điện thoại không hợp lệ"));
            break;
          }

          case "PROFILE_EMAIL_DISABLED": {
            await auth.loginAs(tc.account);
            await page.goto("/profile");
            await page.waitVisible(By.id("personal-info-title"));
            await page.click(
              By.xpath('//section[@aria-labelledby="personal-info-title"]//button[contains(normalize-space(), "Chỉnh sửa")]')
            );
            const emailInput = await page.waitVisible(By.id("profile-email"));
            const isEnabled = await emailInput.isEnabled();
            assert.equal(isEnabled, false, "Ô email đăng nhập phải bị vô hiệu hóa");
            break;
          }

          case "PROFILE_UPDATE_SUCCESS": {
            await auth.loginAs(tc.account);
            await page.goto("/profile");
            await page.waitVisible(By.id("personal-info-title"));
            await page.click(
              By.xpath('//section[@aria-labelledby="personal-info-title"]//button[contains(normalize-space(), "Chỉnh sửa")]')
            );
            const nameInput = await page.waitVisible(By.id("profile-fullname"));
            const phoneInput = await driver.findElement(By.id("profile-phone"));
            const origName = await nameInput.getAttribute("value");
            const origPhone = await phoneInput.getAttribute("value");

            const [newName, newPhone] = tc.input.split("|");
            try {
              await clearAndType(nameInput, newName);
              await clearAndType(phoneInput, newPhone);
              await page.click(By.css('form:has(#profile-fullname) button[type="submit"]'));
              const ok = await page.waitVisible(
                By.css('section[aria-labelledby="personal-info-title"] [role="status"]'),
                10_000
              );
              assert.ok((await ok.getText()).includes("Đã lưu thông tin hồ sơ"));
            } finally {
              await page.click(
                By.xpath('//section[@aria-labelledby="personal-info-title"]//button[contains(normalize-space(), "Chỉnh sửa")]')
              );
              await clearAndType(await page.waitVisible(By.id("profile-fullname")), origName || "Khách hàng 1");
              await clearAndType(await driver.findElement(By.id("profile-phone")), origPhone || "");
              await page.click(By.css('form:has(#profile-fullname) button[type="submit"]'));
              await page.waitVisible(
                By.css('section[aria-labelledby="personal-info-title"] [role="status"]'),
                10_000
              );
            }
            break;
          }

          case "CHANGE_PW_CLIENT_VALIDATION": {
            await auth.loginAs(tc.account);
            await page.goto("/profile");
            await page.waitVisible(By.id("doi-mat-khau"));
            await page.click(
              By.xpath('//section[@id="doi-mat-khau"]//button[contains(normalize-space(), "Đổi mật khẩu")]')
            );
            // 1. Bỏ trống mật khẩu hiện tại
            await page.click(By.xpath('//section[@id="doi-mat-khau"]//button[@type="submit"]'));
            let err = await page.waitVisible(By.css('#doi-mat-khau [role="alert"]'));
            assert.ok((await err.getText()).includes("mật khẩu hiện tại"));

            // 2. Mật khẩu mới < 6 ký tự
            await clearAndType(await driver.findElement(By.id("pw-current")), SEED_PASS);
            await clearAndType(await driver.findElement(By.id("pw-new")), "12345");
            await clearAndType(await driver.findElement(By.id("pw-confirm")), "12345");
            await page.click(By.xpath('//section[@id="doi-mat-khau"]//button[@type="submit"]'));
            err = await page.waitVisible(By.css('#doi-mat-khau [role="alert"]'));
            assert.ok((await err.getText()).includes("ít nhất 6 ký tự"));

            // 3. Mật khẩu mới trùng mật khẩu cũ
            await clearAndType(await driver.findElement(By.id("pw-new")), SEED_PASS);
            await clearAndType(await driver.findElement(By.id("pw-confirm")), SEED_PASS);
            await page.click(By.xpath('//section[@id="doi-mat-khau"]//button[@type="submit"]'));
            err = await page.waitVisible(By.css('#doi-mat-khau [role="alert"]'));
            assert.ok((await err.getText()).includes("phải khác mật khẩu hiện tại"));

            // 4. Xác nhận không khớp
            await clearAndType(await driver.findElement(By.id("pw-new")), "ValidNew@123");
            await clearAndType(await driver.findElement(By.id("pw-confirm")), "Mismatch@123");
            await page.click(By.xpath('//section[@id="doi-mat-khau"]//button[@type="submit"]'));
            err = await page.waitVisible(By.css('#doi-mat-khau [role="alert"]'));
            assert.ok((await err.getText()).includes("không khớp"));
            break;
          }

          case "CHANGE_PW_WRONG_CURRENT": {
            await auth.loginAs(tc.account);
            await page.goto("/profile");
            await page.waitVisible(By.id("doi-mat-khau"));
            await page.click(
              By.xpath('//section[@id="doi-mat-khau"]//button[contains(normalize-space(), "Đổi mật khẩu")]')
            );
            const [wrongCur, newPw] = tc.input.split("|");
            await clearAndType(await page.waitVisible(By.id("pw-current")), wrongCur);
            await clearAndType(await driver.findElement(By.id("pw-new")), newPw);
            await clearAndType(await driver.findElement(By.id("pw-confirm")), newPw);
            await page.click(By.xpath('//section[@id="doi-mat-khau"]//button[@type="submit"]'));
            const err = await page.waitVisible(By.css('#doi-mat-khau [role="alert"]'), 10_000);
            assert.ok((await err.getText()).length > 0, "Phải hiển thị lỗi sai mật khẩu hiện tại từ BE");
            break;
          }

          case "PROFILE_UPLOAD_REMOVE_AVATAR": {
            await auth.loginAs(tc.account);
            await page.goto("/profile");
            await page.waitVisible(By.id("personal-info-title"));
            const fileInput = await driver.findElement(By.css('[data-testid="avatar-input"]'));
            await fileInput.sendKeys(SAMPLE_IMAGE);
            const removeBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Xoá ảnh")]'),
              12_000
            );
            assert.ok(await removeBtn.isDisplayed(), "Sau khi upload phải hiển thị nút Xoá ảnh");
            await removeBtn.click();
            await driver.wait(async () => {
              const btns = await driver.findElements(
                By.xpath('//button[contains(normalize-space(), "Xoá ảnh")]')
              );
              return btns.length === 0;
            }, 10_000);
            break;
          }

          case "PROFILE_LOGOUT": {
            await auth.loginAs(tc.account);
            await page.goto("/profile");
            await page.waitVisible(By.id("personal-info-title"));
            await page.click(By.xpath('//button[contains(normalize-space(), "Đăng xuất")]'));
            await page.waitUrlIncludes("/login");
            // Kiểm tra không vào lại được /profile
            await page.goto("/profile");
            await page.waitUrlIncludes("/login");
            assert.ok((await page.getCurrentUrl()).includes("/login"));
            break;
          }

          default:
            assert.fail(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `auth_account_${tc.id}`);
        throw err;
      }
    });
  }
});
