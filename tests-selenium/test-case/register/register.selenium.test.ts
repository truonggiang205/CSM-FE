import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../../config";
import {
  captureFailureScreenshot,
  clearAndType,
  createChromeDriver,
  openPath,
  waitForVisible,
} from "../../driver";
import { readExcelObjects } from "../../excelReader";

interface RegisterTestCase {
  id: string;
  name: string;
  fullName: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
  otp: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_Register.xlsx");

function makeUniqueEmail(rawEmail: string, suffix: string): string {
  const atIndex = rawEmail.indexOf("@");
  if (atIndex <= 0) return rawEmail;
  const local = rawEmail.slice(0, atIndex);
  const domain = rawEmail.slice(atIndex);
  return `${local}+${suffix}${domain}`;
}

async function resetBrowserSession(driver: WebDriver): Promise<void> {
  await driver.manage().deleteAllCookies();
  await driver.executeScript(`
    try { window.localStorage.clear(); } catch {}
    try { window.sessionStorage.clear(); } catch {}
  `);
}

async function loadTestCases(): Promise<RegisterTestCase[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((row) => (row["Mã TC"] || "").trim())
    .map((row) => ({
      id: (row["Mã TC"] || "").trim(),
      name: (row["Tên Test Case"] || row["Mã TC"] || "").trim(),
      fullName: row["Họ và tên"] || "",
      phone: row["Số điện thoại"] || "",
      email: row["Email"] || "",
      password: row["Mật khẩu"] || "",
      confirmPassword: row["Xác nhận mật khẩu"] || "",
      otp: (row["Mã OTP"] || "").trim(),
      dataType: (row["Loại dữ liệu"] || "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: (row["Kết quả mong đợi"] || "").trim(),
    }));
}

const testCases = await loadTestCases();

describe("Đăng ký tài khoản (Data-Driven từ TestCase_Register.xlsx)", () => {
  let driver: WebDriver;
  const runSuffix = String(Date.now()).slice(-6);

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
        await openPath(driver, "/register");
        await resetBrowserSession(driver);
        await openPath(driver, "/register");

        const nameInput = await waitForVisible(driver, By.id("register-name"));
        const phoneInput = await waitForVisible(driver, By.id("register-phone"));
        const emailInput = await waitForVisible(driver, By.id("register-email"));
        const passInput = await waitForVisible(driver, By.id("register-password"));
        const confirmInput = await waitForVisible(
          driver,
          By.id("register-confirm-password")
        );

        // Với case Valid hoặc case test sai OTP ở bước 2, thêm hậu tố để chạy lại nhiều lần không bị trùng email
        const needsFreshEmail =
          tc.dataType === "Valid" || (tc.otp !== "" && tc.email.includes("@"));
        const isAllUpperEmail =
          tc.email !== "" &&
          tc.email === tc.email.toUpperCase() &&
          tc.email !== tc.email.toLowerCase();
        const uniqueSuffix = isAllUpperEmail
          ? `${runSuffix}_${tc.id.toUpperCase()}`
          : `${runSuffix}_${tc.id.toLowerCase()}`;
        const emailToUse = needsFreshEmail
          ? makeUniqueEmail(tc.email, uniqueSuffix)
          : tc.email;

        if (tc.fullName) await clearAndType(nameInput, tc.fullName);
        if (tc.phone) await clearAndType(phoneInput, tc.phone);
        if (emailToUse) await clearAndType(emailInput, emailToUse);
        if (tc.password) await clearAndType(passInput, tc.password);
        if (tc.confirmPassword) await clearAndType(confirmInput, tc.confirmPassword);

        const submitBtn = await waitForVisible(
          driver,
          By.css('form:has(#register-name) button[type="submit"]')
        );
        await submitBtn.click();

        if (tc.dataType === "Valid") {
          // Chờ bước 2 (OTP) hoặc chuyển thẳng về trang chủ nếu server không bắt buộc OTP
          const outcome = await driver.wait(async () => {
            const otpFields = await driver.findElements(By.id("register-otp"));
            if (otpFields.length > 0) return "otp";

            const alerts = await driver.findElements(By.css('[role="alert"]'));
            if (alerts.length > 0) {
              const msg = await alerts[0].getText();
              return `error:${msg}`;
            }

            const url = await driver.getCurrentUrl();
            if (!url.includes("/register")) return "redirected";
            return null;
          }, SELENIUM_CONFIG.timeoutMs);

          assert.ok(
            !outcome?.startsWith("error:"),
            `Đăng ký thất bại ngoài mong đợi: ${outcome}`
          );

          if (outcome === "otp") {
            const devCodeEl = await waitForVisible(
              driver,
              By.css('[data-testid="dev-register-code"] b')
            );
            const demoOtp = (await devCodeEl.getText()).trim();
            assert.match(demoOtp, /^\d{6}$/, `Mã OTP demo không hợp lệ: "${demoOtp}"`);

            const otpInput = await waitForVisible(driver, By.id("register-otp"));
            await clearAndType(otpInput, demoOtp);

            const verifyBtn = await waitForVisible(
              driver,
              By.css('form:has(#register-otp) button[type="submit"]')
            );
            await verifyBtn.click();
          }

          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return !url.includes("/register");
          }, SELENIUM_CONFIG.timeoutMs, "Không chuyển khỏi trang /register sau khi đăng ký thành công");

          const finalUrl = await driver.getCurrentUrl();
          assert.ok(
            finalUrl.startsWith(SELENIUM_CONFIG.baseUrl),
            `URL sau đăng ký không hợp lệ: ${finalUrl}`
          );
          return;
        }

        // Case Invalid ở bước nhập OTP (ví dụ nhập sai OTP, bỏ trống OTP, OTP < 6 số, hoặc mật khẩu > 72 byte bị BE chặn ở bước 2)
        if (tc.otp) {
          const otpInput = await waitForVisible(driver, By.id("register-otp"));
          if (tc.otp === "OTP hợp lệ") {
            const devCodeEl = await waitForVisible(
              driver,
              By.css('[data-testid="dev-register-code"] b')
            );
            const demoOtp = (await devCodeEl.getText()).trim();
            await clearAndType(otpInput, demoOtp);
          } else if (tc.otp !== "(bỏ trống)") {
            await clearAndType(otpInput, tc.otp);
          }

          const verifyBtn = await waitForVisible(
            driver,
            By.css('form:has(#register-otp) button[type="submit"]')
          );
          await verifyBtn.click();

          const otpInvalidResult = await driver.wait(async () => {
            const alerts = await driver.findElements(By.css('[role="alert"]'));
            if (alerts.length > 0) {
              const text = (await alerts[0].getText()).trim();
              if (text) return `alert:${text}`;
            }

            const html5Invalid = await driver.executeScript<boolean>(`
              const input = document.getElementById('register-otp');
              const form = input ? input.closest('form') : null;
              return form ? !form.checkValidity() : false;
            `);
            if (html5Invalid) return "html5-validation";

            return null;
          }, SELENIUM_CONFIG.timeoutMs, "Mong đợi lỗi validation hoặc thông báo lỗi ở bước xác thực OTP");

          assert.ok(otpInvalidResult, "Dữ liệu Invalid ở bước OTP phải bị chặn hoặc báo lỗi");
          const currentUrl = await driver.getCurrentUrl();
          assert.ok(currentUrl.includes("/register"), "Không được chuyển trang khi dữ liệu Invalid ở bước OTP");
          return;
        }

        // Case Invalid ở bước 1 (HTML5 validation hoặc lỗi từ client/API hiển thị trong [role="alert"])
        const invalidResult = await driver.wait(async () => {
          const alerts = await driver.findElements(By.css('[role="alert"]'));
          if (alerts.length > 0) {
            const text = (await alerts[0].getText()).trim();
            if (text) return `alert:${text}`;
          }

          const html5Invalid = await driver.executeScript<boolean>(`
            const input = document.getElementById('register-name');
            const form = input ? input.closest('form') : null;
            return form ? !form.checkValidity() : false;
          `);
          if (html5Invalid) return "html5-validation";

          return null;
        }, SELENIUM_CONFIG.timeoutMs, "Không thấy lỗi validation hay thông báo lỗi cho dữ liệu Invalid");

        assert.ok(invalidResult, "Dữ liệu Invalid phải bị chặn hoặc báo lỗi");
        const currentUrl = await driver.getCurrentUrl();
        assert.ok(
          currentUrl.includes("/register"),
          `Dữ liệu Invalid nhưng vẫn bị chuyển trang sang: ${currentUrl}`
        );
      } catch (err) {
        await captureFailureScreenshot(driver, tc.id);
        throw err;
      }
    });
  }
});
