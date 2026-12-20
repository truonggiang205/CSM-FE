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

interface LoginTestCase {
  id: string;
  name: string;
  email: string;
  password: string;
  route: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_Login.xlsx");

async function resetBrowserSession(driver: WebDriver): Promise<void> {
  await driver.manage().deleteAllCookies();
  await driver.executeScript(`
    try { window.localStorage.clear(); } catch {}
    try { window.sessionStorage.clear(); } catch {}
  `);
}

async function loadTestCases(): Promise<LoginTestCase[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((row) => (row["Mã TC"] || "").trim())
    .map((row) => ({
      id: (row["Mã TC"] || "").trim(),
      name: (row["Tên Test Case"] || row["Mã TC"] || "").trim(),
      email: row["Email"] || "",
      password: row["Mật khẩu"] || "",
      route: (row["Đường dẫn mở"] || "/login").trim(),
      dataType:
        (row["Loại dữ liệu"] || "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: (row["Kết quả mong đợi"] || "").trim(),
    }));
}

const testCases = await loadTestCases();

describe("Đăng nhập tài khoản (Data-Driven từ TestCase_Login.xlsx)", () => {
  let driver: WebDriver;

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
        await openPath(driver, "/login");
        await resetBrowserSession(driver);
        await openPath(driver, tc.route);

        const emailInput = await waitForVisible(driver, By.id("login-email"));
        const passInput = await waitForVisible(driver, By.id("login-password"));

        if (tc.email) await clearAndType(emailInput, tc.email);
        if (tc.password) await clearAndType(passInput, tc.password);

        const submitBtn = await waitForVisible(
          driver,
          By.css('form:has(#login-email) button[type="submit"]')
        );
        await submitBtn.click();

        if (tc.dataType === "Valid") {
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return !url.includes("/login");
          }, SELENIUM_CONFIG.timeoutMs, "Không chuyển khỏi trang /login sau khi đăng nhập thành công");

          const finalUrl = await driver.getCurrentUrl();
          assert.ok(
            finalUrl.startsWith(SELENIUM_CONFIG.baseUrl),
            `Bị chuyển hướng ra ngoài hệ thống: ${finalUrl}`
          );

          const normalizedEmail = tc.email.trim().toLowerCase();
          const isAdminAccount =
            normalizedEmail.startsWith("admin@") ||
            normalizedEmail.startsWith("manager.") ||
            normalizedEmail.startsWith("staff.");

          if (tc.route.includes("redirect=/admin/orders") && isAdminAccount) {
            assert.ok(
              finalUrl.includes("/admin/orders"),
              `Admin phải chuyển đúng vào /admin/orders nhưng đang ở: ${finalUrl}`
            );
          } else if (isAdminAccount) {
            assert.ok(
              finalUrl.includes("/admin"),
              `Tài khoản quản trị phải vào /admin nhưng đang ở: ${finalUrl}`
            );
          } else if (tc.route.includes("redirect=/cart")) {
            assert.ok(
              finalUrl.includes("/cart"),
              `Mong đợi chuyển về /cart nhưng đang ở: ${finalUrl}`
            );
          } else if (tc.route.includes("redirect=/products?q=sua")) {
            assert.ok(
              finalUrl.includes("/products?q=sua"),
              `Mong đợi chuyển về /products?q=sua nhưng đang ở: ${finalUrl}`
            );
          } else if (tc.route.includes("redirect=/register")) {
            assert.ok(
              !finalUrl.includes("/register"),
              `Không được redirect về /register nhưng đang ở: ${finalUrl}`
            );
          } else {
            assert.ok(
              !finalUrl.includes("/admin"),
              `Khách hàng không được vào /admin nhưng đang ở: ${finalUrl}`
            );
          }
          return;
        }

        // Case Invalid: kiểm tra HTML5 validation hoặc khung thông báo lỗi (.bg-danger-pastel / [role="alert"])
        const invalidResult = await driver.wait(async () => {
          const alerts = await driver.findElements(
            By.css('[role="alert"], .bg-danger-pastel')
          );
          if (alerts.length > 0) {
            const text = (await alerts[0].getText()).trim();
            if (text) return `alert:${text}`;
          }

          const html5Invalid = await driver.executeScript<boolean>(`
            const input = document.getElementById('login-email');
            const form = input ? input.closest('form') : null;
            return form ? !form.checkValidity() : false;
          `);
          if (html5Invalid) return "html5-validation";

          return null;
        }, SELENIUM_CONFIG.timeoutMs, "Không thấy lỗi validation hay thông báo lỗi cho dữ liệu Invalid");

        assert.ok(invalidResult, "Dữ liệu Invalid phải bị chặn hoặc báo lỗi");
        const currentUrl = await driver.getCurrentUrl();
        assert.ok(
          currentUrl.includes("/login"),
          `Dữ liệu Invalid nhưng vẫn bị chuyển trang sang: ${currentUrl}`
        );
      } catch (err) {
        await captureFailureScreenshot(driver, `login_${tc.id}`);
        throw err;
      }
    });
  }

  it("TC_31 [Valid] - Đã đăng nhập rồi truy cập lại /login tự động chuyển khỏi /login", async () => {
    try {
      const validCustomer = testCases.find(
        (t) => t.dataType === "Valid" && t.email.trim().toLowerCase() === "customer1@csm.vn"
      );
      assert.ok(validCustomer, "Không tìm thấy tài khoản customer1@csm.vn trong Excel");

      await openPath(driver, "/login");
      await resetBrowserSession(driver);
      await openPath(driver, "/login");

      const emailInput = await waitForVisible(driver, By.id("login-email"));
      const passInput = await waitForVisible(driver, By.id("login-password"));
      await clearAndType(emailInput, validCustomer.email);
      await clearAndType(passInput, validCustomer.password);

      const submitBtn = await waitForVisible(
        driver,
        By.css('form:has(#login-email) button[type="submit"]')
      );
      await submitBtn.click();

      await driver.wait(async () => {
        const url = await driver.getCurrentUrl();
        return !url.includes("/login");
      }, SELENIUM_CONFIG.timeoutMs);

      await openPath(driver, "/login");
      await driver.wait(async () => {
        const url = await driver.getCurrentUrl();
        return !url.includes("/login");
      }, SELENIUM_CONFIG.timeoutMs, "Đã đăng nhập nhưng truy cập /login không tự chuyển hướng ra ngoài");
    } catch (err) {
      await captureFailureScreenshot(driver, "login_TC_31");
      throw err;
    }
  });
});
