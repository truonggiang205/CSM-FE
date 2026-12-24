import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG, resolvePasswordForEmail } from "../../config";
import {
  captureFailureScreenshot,
  clearAndType,
  createChromeDriver,
  openPath,
  waitForVisible,
} from "../../driver";
import { readExcelObjects } from "../../excelReader";

interface AdminRestockTestCase {
  id: string;
  name: string;
  email: string;
  branchName: string;
  productName: string;
  quantity: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_AdminRestock.xlsx");

async function resetBrowserSession(driver: WebDriver): Promise<void> {
  await driver.manage().deleteAllCookies();
  await driver.executeScript(`
    try { window.localStorage.clear(); } catch {}
    try { window.sessionStorage.clear(); } catch {}
  `);
}

async function loginAs(
  driver: WebDriver,
  email: string,
  password: string
): Promise<void> {
  await openPath(driver, "/login");
  await resetBrowserSession(driver);
  await openPath(driver, "/login");

  const emailInput = await waitForVisible(driver, By.id("login-email"));
  const passInput = await waitForVisible(driver, By.id("login-password"));
  await clearAndType(emailInput, email);
  await clearAndType(passInput, password);

  const submitBtn = await waitForVisible(
    driver,
    By.css('form:has(#login-email) button[type="submit"]')
  );
  await submitBtn.click();

  await driver.wait(async () => {
    const url = await driver.getCurrentUrl();
    return !url.includes("/login");
  }, SELENIUM_CONFIG.timeoutMs, `Đăng nhập thất bại cho tài khoản ${email}`);
}

async function waitForRestockLoaded(driver: WebDriver): Promise<void> {
  await waitForVisible(
    driver,
    By.xpath('//h1[contains(normalize-space(.), "Nhập Hàng Vào Kho")]')
  );
  await waitForVisible(driver, By.id("restock-quantity-input"));
}

/**
 * Tìm và chọn đúng mục theo tên trong ProductSearchSelect (trả về false nếu không tìm thấy).
 */
async function searchAndSelectOption(
  driver: WebDriver,
  fieldName: "branchId" | "productId",
  targetLabel: string
): Promise<boolean> {
  const trigger = await waitForVisible(
    driver,
    By.css(`[data-field="${fieldName}"] button[aria-haspopup="listbox"]`)
  );
  await trigger.click();

  const searchInput = await waitForVisible(
    driver,
    By.css(`[data-field="${fieldName}"] input`)
  );
  await clearAndType(searchInput, targetLabel);

  const options = await driver.findElements(
    By.css(`[data-field="${fieldName}"] [role="listbox"] [role="option"]`)
  );
  if (options.length === 0) {
    return false;
  }
  await options[0].click();
  return true;
}

async function loadTestCases(): Promise<AdminRestockTestCase[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((row) => (row["Mã TC"] || "").trim())
    .map((row) => ({
      id: (row["Mã TC"] || "").trim(),
      name: (row["Tên Test Case"] || row["Mã TC"] || "").trim(),
      email: (row["Tài khoản"] || "admin@csm.vn").trim(),
      branchName: (row["Chọn chi nhánh"] || "").trim(),
      productName: (row["Chọn sản phẩm"] || "").trim(),
      quantity: row["Số lượng thêm"] || "",
      dataType:
        (row["Loại dữ liệu"] || "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: (row["Kết quả mong đợi"] || "").trim(),
    }));
}

const testCases = await loadTestCases();

describe("Nhập hàng vào kho (/admin/inventory/restock) (Data-Driven từ TestCase_AdminRestock.xlsx)", () => {
  let driver: WebDriver;
  let currentLoggedEmail = "";

  async function ensureOnRestock(email: string): Promise<void> {
    if (currentLoggedEmail !== email) {
      await loginAs(driver, email, resolvePasswordForEmail(email));
      currentLoggedEmail = email;
    }
    await openPath(driver, "/admin/inventory/restock");
  }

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
        await ensureOnRestock(tc.email);

        // Chỉ công ty (admin) nhập hàng: khách hàng và quản lý chi nhánh đều bị chặn
        if (!tc.email.startsWith("admin")) {
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return !url.includes("/admin/inventory/restock");
          }, SELENIUM_CONFIG.timeoutMs, `${tc.email} vẫn truy cập được vào /admin/inventory/restock`);
          return;
        }

        await waitForRestockLoaded(driver);

        // 1. Chọn chi nhánh (nếu không phải Quản lý chi nhánh bị khóa cố định)
        if (tc.branchName && !tc.branchName.startsWith("(")) {
          const foundBranch = await searchAndSelectOption(
            driver,
            "branchId",
            tc.branchName
          );
          if (!foundBranch) {
            assert.equal(
              tc.dataType,
              "Invalid",
              `Không tìm thấy chi nhánh "${tc.branchName}" cho case Valid`
            );
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không tìm thấy")]')
            );
            return;
          }
        }

        // 2. Chọn sản phẩm
        if (tc.productName) {
          const foundProduct = await searchAndSelectOption(
            driver,
            "productId",
            tc.productName
          );
          if (!foundProduct) {
            assert.equal(
              tc.dataType,
              "Invalid",
              `Không tìm thấy sản phẩm "${tc.productName}" cho case Valid`
            );
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không tìm thấy")]')
            );
            return;
          }
        }

        // 3. Nhập số lượng thêm
        if (tc.quantity !== "") {
          const qtyInput = await waitForVisible(
            driver,
            By.id("restock-quantity-input")
          );
          await clearAndType(qtyInput, tc.quantity);
          if (tc.dataType === "Invalid" && /^\+\d+$|\//.test(tc.quantity)) {
            // Ô số của trình duyệt loại dấu "+" và "/" ngay khi gõ, giá trị gửi đi luôn là số nguyên
            const shown = (await qtyInput.getAttribute("value")) || "";
            assert.match(shown, /^\d*$/, `Ô số lượng phải loại ký tự không hợp lệ trong "${tc.quantity}"`);
            return;
          }
        }

        // 4. Bấm Tiếp tục sang Bước 2
        const nextBtn = await waitForVisible(
          driver,
          By.xpath('//button[normalize-space(.)="Tiếp tục"]')
        );
        await nextBtn.click();

        if (tc.dataType === "Invalid") {
          // Dữ liệu không hợp lệ: phải báo lỗi và vẫn ở lại Bước 1
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Vui lòng") or contains(normalize-space(.), "Số lượng thêm phải") or contains(normalize-space(.), "Số lượng thêm không vượt quá")]')
          );
          const qtyStillVisible = await driver.findElements(
            By.id("restock-quantity-input")
          );
          assert.ok(
            qtyStillVisible.length > 0,
            "Dữ liệu Invalid nhưng vẫn chuyển sang Bước 2"
          );
          return;
        }

        // 5. Case Valid: kiểm tra Bước 2 Xem lại -> Xác nhận -> Popup Xác nhận -> Nhập thành công
        await waitForVisible(
          driver,
          By.xpath('//*[contains(normalize-space(.), "Xem lại thông tin nhập kho")]')
        );
        await (
          await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Xác nhận"]'))
        ).click();

        await waitForVisible(
          driver,
          By.xpath('//*[contains(normalize-space(.), "Xác nhận nhập hàng vào kho")]')
        );
        await (
          await waitForVisible(
            driver,
            By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[normalize-space(.)="Xác nhận"]')
          )
        ).click();

        const trimmedQty = tc.quantity.trim();
        await waitForVisible(
          driver,
          By.xpath(`//*[contains(normalize-space(.), "Nhập thành công ${trimmedQty}")]`)
        );
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_restock_${tc.id}`);
        throw err;
      }
    });
  }
});
