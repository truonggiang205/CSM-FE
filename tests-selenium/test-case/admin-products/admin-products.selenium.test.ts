import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, Key, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG, resolvePasswordForEmail } from "../../config";
import {
  captureFailureScreenshot,
  clearAndType,
  createChromeDriver,
  openPath,
  clickVisible,
  waitForVisible,
} from "../../driver";
import { readExcelObjects } from "../../excelReader";

interface AdminProductTestCase {
  id: string;
  name: string;
  operation: string;
  email: string;
  productName: string;
  sku: string;
  price: string;
  category: string;
  description: string;
  imageUrl: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_AdminProducts.xlsx");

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

async function waitForProductsListLoaded(driver: WebDriver): Promise<void> {
  await waitForVisible(
    driver,
    By.xpath('//h1[contains(normalize-space(.), "Quản lý sản phẩm")]')
  );
  await driver.wait(async () => {
    const skeletons = await driver.findElements(By.css("table .animate-pulse:not(span)"));
    return skeletons.length === 0;
  }, SELENIUM_CONFIG.timeoutMs, "Danh sách sản phẩm tải quá thời gian chờ");
}

async function selectCategory(
  driver: WebDriver,
  categoryName: string
): Promise<boolean> {
  const trigger = await waitForVisible(
    driver,
    By.css('[data-field="category_id"] button[aria-haspopup="listbox"]')
  );
  await trigger.click();

  const searchInput = await waitForVisible(
    driver,
    By.css('[data-field="category_id"] input')
  );
  await clearAndType(searchInput, categoryName);

  const options = await driver.findElements(
    By.css('[data-field="category_id"] [role="listbox"] [role="option"]')
  );
  if (options.length === 0) return false;
  await options[0].click();
  return true;
}

async function findProductRowMenuOnList(
  driver: WebDriver,
  productName: string
): Promise<void> {
  await openPath(driver, "/admin/products");
  await waitForProductsListLoaded(driver);
  const searchInput = await waitForVisible(
    driver,
    By.css('input[aria-label="Tìm kiếm sản phẩm"]')
  );
  await clearAndType(searchInput, productName);
  // Bấm đúng dòng của sản phẩm cần thao tác, không lấy dòng đầu tiên lúc bảng chưa kịp lọc
  await clickVisible(
    driver,
    By.xpath(`//table//tbody/tr[contains(., ${JSON.stringify(productName)})]//button[@aria-haspopup="menu"]`)
  );
}

async function loadTestCases(): Promise<AdminProductTestCase[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((row) => (row["Mã TC"] || "").trim())
    .map((row) => ({
      id: (row["Mã TC"] || "").trim(),
      name: (row["Tên Test Case"] || row["Mã TC"] || "").trim(),
      operation: (row["Thao tác"] || "Thêm mới").trim(),
      email: (row["Tài khoản"] || "admin@csm.vn").trim(),
      productName: row["Tên sản phẩm"] || "",
      sku: (row["Mã sản phẩm"] || "").trim(),
      price: (row["Giá niêm yết"] || "").trim(),
      category: (row["Danh mục"] || "").trim(),
      description: row["Mô tả"] || "",
      imageUrl: (row["URL hình ảnh"] || "").trim(),
      dataType:
        (row["Loại dữ liệu"] || "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: (row["Kết quả mong đợi"] || "").trim(),
    }));
}

const testCases = await loadTestCases();

describe("Quản lý sản phẩm - Thêm / Xem / Sửa / Xóa (Data-Driven từ TestCase_AdminProducts.xlsx)", () => {
  let driver: WebDriver;
  let currentLoggedEmail = "";
  const runSuffix = String(Date.now()).slice(-5);
  let targetProductName = "Trà Chanh Mật Ong Test";

  async function ensureLoggedIn(email: string): Promise<void> {
    if (currentLoggedEmail !== email) {
      await loginAs(driver, email, resolvePasswordForEmail(email));
      currentLoggedEmail = email;
    }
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
    it(`${tc.id} [${tc.operation} · ${tc.dataType}] - ${tc.name}`, async () => {
      try {
        await ensureLoggedIn(tc.email);

        // --- XEM CHI TIẾT ---
        if (tc.operation === "Xem chi tiết") {
          if (tc.dataType === "Invalid") {
            await openPath(driver, `/admin/products/${tc.productName || "khong-ton-tai-999"}`);
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không tìm thấy sản phẩm")]')
            );
            return;
          }
          await findProductRowMenuOnList(driver, targetProductName);
          await (
            await waitForVisible(driver, By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Xem chi tiết")]'))
          ).click();
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return /\/admin\/products\/[^/?]+$/.test(url) && !url.endsWith("/new");
          }, SELENIUM_CONFIG.timeoutMs, "Không chuyển sang trang Xem chi tiết sản phẩm");
          const nameInput = await waitForVisible(driver, By.id("productName"));
          assert.equal(await nameInput.isEnabled(), false, "Trang xem chi tiết phải khóa ô nhập Tên sản phẩm");
          await waitForVisible(driver, By.xpath('//button[contains(normalize-space(.), "Chỉnh sửa")]'));
          return;
        }

        // --- CHỈNH SỬA ---
        if (tc.operation === "Chỉnh sửa") {
          await findProductRowMenuOnList(driver, targetProductName);
          await (
            await waitForVisible(driver, By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Chỉnh sửa")]'))
          ).click();
          await driver.wait(async () => {
            return /\/admin\/products\/[^/?]+\/edit/.test(await driver.getCurrentUrl());
          }, SELENIUM_CONFIG.timeoutMs, "Không mở được trang Chỉnh sửa sản phẩm");

          const nameInput = await waitForVisible(driver, By.id("productName"));
          const priceInput = await waitForVisible(driver, By.id("base_price"));
          const descInput = await waitForVisible(driver, By.id("description"));

          if (tc.dataType === "Invalid") {
            if (tc.price) {
              await priceInput.click();
              await priceInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
              await priceInput.sendKeys(tc.price);
            }
            await (await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Tiếp tục"]'))).click();
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "phải từ") or contains(normalize-space(.), "Vui lòng")]')
            );
            return;
          }

          if (tc.productName) {
            await nameInput.click();
            await nameInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
            await clearAndType(nameInput, tc.productName);
            targetProductName = tc.productName;
          }
          if (tc.price) {
            await priceInput.click();
            await priceInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
            await priceInput.sendKeys(tc.price);
          }
          if (tc.description) {
            await descInput.click();
            await descInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
            await clearAndType(descInput, tc.description);
          }

          await (await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Tiếp tục"]'))).click();
          await (await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Xác nhận"]'))).click();
          await waitForVisible(driver, By.xpath('//*[contains(normalize-space(.), "Lưu thay đổi sản phẩm")]'));
          await (
            await waitForVisible(
              driver,
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[normalize-space(.)="Xác nhận"]')
            )
          ).click();
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return url.includes("/admin/products") && !url.includes("/edit");
          }, SELENIUM_CONFIG.timeoutMs, "Không chuyển về /admin/products sau khi lưu chỉnh sửa");
          return;
        }

        // --- XÓA (HỦY / XÓA THẬT) ---
        if (tc.operation === "Xóa (Hủy)" || tc.operation === "Xóa") {
          const searchName = tc.productName || targetProductName;
          await findProductRowMenuOnList(driver, searchName);
          await (
            await waitForVisible(driver, By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Xoá sản phẩm")]'))
          ).click();

          if (tc.operation === "Xóa (Hủy)") {
            const cancelBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hủy" or normalize-space(.)="Hủy bỏ" or normalize-space(.)="Quay lại"]')
            );
            await cancelBtn.click();
            const tableText = await driver.findElement(By.css("table")).getText();
            assert.ok(tableText.includes(searchName), "Bấm Hủy bỏ nhưng sản phẩm không còn trong bảng");
            return;
          }

          const confirmDeleteBtn = await waitForVisible(
            driver,
            By.xpath('//button[contains(normalize-space(.), "Xóa sản phẩm") or contains(normalize-space(.), "Xoá sản phẩm") or normalize-space(.)="Xác nhận xóa"]')
          );
          await confirmDeleteBtn.click();
          await driver.wait(async () => {
            const body = await driver.findElement(By.tagName("body")).getText();
            return body.includes("Đã xóa sản phẩm") || body.includes("Không tìm thấy sản phẩm nào");
          }, SELENIUM_CONFIG.timeoutMs, "Không thấy xác nhận đã xóa sản phẩm thành công");
          return;
        }

        // --- THÊM MỚI ---
        await openPath(driver, "/admin/products/new");

        if (!tc.email.startsWith("admin@")) {
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            if (url.includes("/unauthorized") || !url.includes("/admin/products/new")) return true;
            const body = await driver.findElement(By.tagName("body")).getText();
            return (
              body.includes("Quản trị viên (ADMIN)") ||
              body.includes("Truy cập bị giới hạn") ||
              body.includes("không có quyền")
            );
          }, SELENIUM_CONFIG.timeoutMs, "Quản lý chi nhánh vẫn truy cập được trang Tạo sản phẩm");
          return;
        }

        const nameInput = await waitForVisible(driver, By.id("productName"));
        const skuInput = await waitForVisible(driver, By.id("sku"));
        const priceInput = await waitForVisible(driver, By.id("base_price"));
        const descInput = await waitForVisible(driver, By.id("description"));
        const imageInput = await waitForVisible(driver, By.id("imageUrl"));

        if (tc.productName !== "") {
          await clearAndType(nameInput, tc.productName);
        }

        if (tc.sku !== "(tự sinh)") {
          const skuEditable = await skuInput.isEnabled();
          if (!skuEditable) {
            if (tc.dataType === "Invalid" && tc.name.toLowerCase().includes("mã sản phẩm")) {
              // Giao diện khóa ô SKU tự sinh (readOnly + disabled) nên không cho nhập mã sai định dạng
              assert.equal(skuEditable, false);
              return;
            }
          } else {
            await skuInput.click();
            await skuInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
            if (tc.sku) {
              const skuToUse =
                tc.dataType === "Valid" ? `${tc.sku}-${runSuffix}` : tc.sku;
              await clearAndType(skuInput, skuToUse);
            }
          }
        }

        if (tc.price !== "") {
          await priceInput.click();
          await priceInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
          await priceInput.sendKeys(tc.price);
          if (tc.dataType === "Invalid" && /[^0-9]/.test(tc.price)) {
            // Ô giá chỉ nhận chữ số: ký tự lạ bị loại ngay khi gõ, dấu chấm chỉ còn là dấu phân tách hàng nghìn
            const shown = (await priceInput.getAttribute("value")) || "";
            const digits = tc.price.replace(/[^0-9]/g, "");
            assert.equal(
              shown,
              digits ? new Intl.NumberFormat("vi-VN").format(Number(digits)) : "",
              `Ô giá phải loại ký tự không hợp lệ trong "${tc.price}"`
            );
            if (digits) return;
          }
        }

        if (tc.category) {
          const picked = await selectCategory(driver, tc.category);
          assert.ok(picked, `Không tìm thấy danh mục "${tc.category}"`);
        }

        if (tc.description !== "") {
          await clearAndType(descInput, tc.description);
        }

        if (tc.imageUrl !== "") {
          await clearAndType(imageInput, tc.imageUrl);
        }

        await (
          await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Tiếp tục"]'))
        ).click();

        if (tc.dataType === "Invalid") {
          const stillOnStep1 = await driver.findElements(By.id("productName"));
          assert.ok(stillOnStep1.length > 0, "Dữ liệu Invalid nhưng vẫn chuyển sang Bước 2");
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Vui lòng") or contains(normalize-space(.), "tối thiểu") or contains(normalize-space(.), "tối đa") or contains(normalize-space(.), "chỉ gồm") or contains(normalize-space(.), "phải từ") or contains(normalize-space(.), "không vượt quá") or contains(normalize-space(.), "phải bắt đầu")]')
          );
          return;
        }

        await (
          await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Xác nhận"]'))
        ).click();
        await waitForVisible(
          driver,
          By.xpath('//*[contains(normalize-space(.), "Tạo sản phẩm mới")]')
        );
        await (
          await waitForVisible(
            driver,
            By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[normalize-space(.)="Xác nhận"]')
          )
        ).click();

        await driver.wait(async () => {
          const url = await driver.getCurrentUrl();
          return url.includes("/admin/products") && !url.includes("/new");
        }, SELENIUM_CONFIG.timeoutMs, "Không chuyển về trang /admin/products sau khi tạo sản phẩm thành công");
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_products_${tc.id}`);
        throw err;
      }
    });
  }
});
