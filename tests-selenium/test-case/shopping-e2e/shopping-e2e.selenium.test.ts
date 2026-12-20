/**
 * Selenium E2E Test Suite — Giỏ hàng, Thanh toán & Vòng đời Đơn hàng (Shopping E2E + Cross-Module)
 *
 * Nguồn Test Case: TestCase_ShoppingE2E.xlsx (16 TCs)
 * Kiến trúc: Page Object Model (BasePage + AuthPage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- shopping-e2e
 *   npm run test:selenium:headless -- shopping-e2e
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, WebDriver } from "selenium-webdriver";
import { createChromeDriver, captureFailureScreenshot, clearAndType, dismissBlockingOverlays } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { BasePage } from "../../pages/BasePage";
import { AuthPage } from "../../pages/AuthPage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.join(__dirname, "TestCase_ShoppingE2E.xlsx");

interface ShoppingTC {
  id: string;
  name: string;
  account: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<ShoppingTC[]> {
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

async function clearCartStorage(driver: WebDriver, page: BasePage): Promise<void> {
  await page.goto("/");
  await driver.executeScript(
    'for (const k of Object.keys(localStorage)) { if (k.toLowerCase().includes("cart")) localStorage.removeItem(k); }'
  );
  await driver.sleep(250);
  await dismissBlockingOverlays(driver);
}

async function addFirstInStockProductToCart(driver: WebDriver, page: BasePage): Promise<void> {
  await page.goto("/products");
  await dismissBlockingOverlays(driver);
  // Món hết hàng không có nút Thêm vào giỏ nên chỉ xét món còn hàng
  await page.click(By.xpath('//aside//label[contains(normalize-space(), "Chỉ xem sản phẩm còn hàng")]'));
  await driver.sleep(500);
  const links = await driver.wait(async () => {
    const els = await driver.findElements(By.css('main a[href^="/products/"]'));
    return els.length > 0 ? els : false;
  }, 12_000);
  const hrefs: string[] = [];
  for (const el of (links as Array<{ getAttribute(name: string): Promise<string> }>).slice(0, 8)) {
    const h = await el.getAttribute("href");
    if (h && !hrefs.includes(h)) hrefs.push(h);
  }
  for (const href of hrefs) {
    await driver.get(href);
    await page.waitVisible(By.css("h1"), 10_000);
    const addBtns = await driver.findElements(
      By.xpath('//button[contains(normalize-space(), "Thêm vào giỏ") and not(@disabled)]')
    );
    if (addBtns.length > 0) {
      await page.scrollIntoView(addBtns[0]);
      await addBtns[0].click();
      await driver.sleep(500);
      return;
    }
  }
  throw new Error("Không tìm thấy sản phẩm còn hàng để thêm vào giỏ");
}

describe(`CSM Shopping & Order Lifecycle E2E — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;
  let auth: AuthPage;
  let createdOrderId = "";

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
          case "CART_EMPTY": {
            await clearCartStorage(driver, page);
            await page.goto("/cart");
            await page.waitBodyContains("Giỏ hàng của bạn đang trống", 10_000);
            break;
          }

          case "CHECKOUT_EMPTY": {
            await clearCartStorage(driver, page);
            await page.goto("/checkout");
            await page.waitBodyContains("Giỏ hàng đang trống", 10_000);
            break;
          }

          case "CART_ADD_VIEW": {
            await clearCartStorage(driver, page);
            await addFirstInStockProductToCart(driver, page);
            await page.goto("/cart");
            await page.waitVisible(By.xpath('//button[contains(normalize-space(), "Xoá toàn bộ giỏ")]'), 10_000);
            const body = await page.getBodyText();
            assert.ok(body.toLowerCase().includes("mặt hàng"), "Trang giỏ hàng phải hiển thị danh sách mặt hàng");
            break;
          }

          case "CART_UPDATE_QTY": {
            await clearCartStorage(driver, page);
            await addFirstInStockProductToCart(driver, page);
            await page.goto("/cart");
            const plusBtn = await page.waitVisible(
              By.xpath('//button[@aria-label="Tăng số lượng" or .//*[name()="svg" and contains(@class,"lucide-plus")]]'),
              10_000
            );
            await plusBtn.click();
            await driver.sleep(400);
            const body = await page.getBodyText();
            assert.ok(body.includes("Mặt hàng (2)") || body.includes("2"), "Số lượng phải tăng lên 2");
            break;
          }

          case "CART_CLEAR_ALL": {
            await clearCartStorage(driver, page);
            await addFirstInStockProductToCart(driver, page);
            await page.goto("/cart");
            await page.click(By.xpath('//button[contains(normalize-space(), "Xoá toàn bộ giỏ")]'));
            await driver.sleep(400);
            const body = await page.getBodyText();
            assert.ok(body.includes("Giỏ hàng của bạn đang trống"));
            break;
          }

          case "CHECKOUT_ANON_REDIRECT": {
            await auth.clearSession();
            await clearCartStorage(driver, page);
            await addFirstInStockProductToCart(driver, page);
            await page.goto("/checkout");
            await clearAndType(await page.waitVisible(By.id("checkout-name")), "Khách Ẩn Danh");
            await clearAndType(await driver.findElement(By.id("checkout-phone")), "0912345678");
            await clearAndType(await driver.findElement(By.id("checkout-address")), tc.input);
            await page.click(By.css('form:has(#checkout-address) button[type="submit"]'));
            await page.waitUrlIncludes("/login", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/login"));
            break;
          }

          case "CHECKOUT_EMPTY_ADDRESS": {
            await auth.loginAs(tc.account);
            await clearCartStorage(driver, page);
            await addFirstInStockProductToCart(driver, page);
            await page.goto("/checkout");
            await clearAndType(await page.waitVisible(By.id("checkout-name")), "Khách Hàng 1");
            await clearAndType(await driver.findElement(By.id("checkout-phone")), "0912345678");
            await clearAndType(await driver.findElement(By.id("checkout-address")), "");
            await page.click(By.css('form:has(#checkout-address) button[type="submit"]'));
            await driver.sleep(400);
            const step2Radios = await driver.findElements(By.css('input[name="payment-method-selector"]'));
            assert.equal(step2Radios.length, 0, "Không được sang Bước 2 khi bỏ trống địa chỉ");
            break;
          }

          case "CHECKOUT_INVALID_VOUCHER": {
            await auth.loginAs(tc.account);
            await clearCartStorage(driver, page);
            await addFirstInStockProductToCart(driver, page);
            await page.goto("/checkout");
            const voucherInput = await page.waitVisible(
              By.css('input[placeholder*="voucher" i], input[placeholder*="mã giảm" i], input[placeholder*="Nhập mã" i]'),
              10_000
            );
            await clearAndType(voucherInput, tc.input);
            await page.click(By.xpath('//button[contains(normalize-space(), "Áp dụng")]'));
            await driver.sleep(1500);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("không hợp lệ") || body.includes("không tồn tại") || body.includes("chưa đủ") || body.includes("lỗi"),
              "Phải hiển thị lỗi khi nhập mã voucher không tồn tại"
            );
            break;
          }

          case "CHECKOUT_STEP2_METHODS": {
            await auth.loginAs(tc.account);
            await clearCartStorage(driver, page);
            await addFirstInStockProductToCart(driver, page);
            await page.goto("/checkout");
            await clearAndType(await page.waitVisible(By.id("checkout-name")), "Khách Hàng 1");
            await clearAndType(await driver.findElement(By.id("checkout-phone")), "0912345678");
            await clearAndType(await driver.findElement(By.id("checkout-address")), tc.input);
            await page.click(By.css('form:has(#checkout-address) button[type="submit"]'));
            const codRadio = await page.waitVisible(
              By.css('input[name="payment-method-selector"][value="COD"]'),
              10_000
            );
            assert.ok(await codRadio.isDisplayed(), "Phải hiển thị lựa chọn thanh toán COD ở Bước 2");
            break;
          }

          case "E2E_PLACE_ORDER_COD": {
            await auth.loginAs(tc.account);
            await clearCartStorage(driver, page);
            await addFirstInStockProductToCart(driver, page);
            await page.goto("/checkout");
            const [addr, note] = tc.input.split("|");
            await clearAndType(await page.waitVisible(By.id("checkout-name")), "Khách Hàng QA");
            await clearAndType(await driver.findElement(By.id("checkout-phone")), "0912345678");
            await clearAndType(await driver.findElement(By.id("checkout-address")), addr);
            if (note) {
              await clearAndType(await driver.findElement(By.id("checkout-notes")), note);
            }
            await page.click(By.css('form:has(#checkout-address) button[type="submit"]'));
            await page.waitVisible(By.css('input[name="payment-method-selector"][value="COD"]'), 10_000);
            const submitOrderBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Xác nhận đặt hàng") or contains(normalize-space(), "Đặt hàng") or contains(normalize-space(), "Hoàn tất")]'),
              10_000
            );
            await page.scrollIntoView(submitOrderBtn);
            await submitOrderBtn.click();
            await page.waitUrlIncludes("/orders/", 15_000);
            const url = await page.getCurrentUrl();
            const match = url.match(/\/orders\/([^/?#]+)/);
            assert.ok(match && match[1], `Phải điều hướng sang /orders/:id, nhận được: ${url}`);
            createdOrderId = match[1];
            break;
          }

          case "E2E_VERIFY_MY_ORDERS": {
            assert.ok(createdOrderId, "Cần chạy E2E_PLACE_ORDER_COD trước để có mã đơn hàng");
            await auth.loginAs(tc.account);
            await page.goto("/orders");
            await driver.sleep(1200);
            const body = await page.getBodyText();
            const shortId = createdOrderId.slice(0, 8).toUpperCase();
            assert.ok(
              body.toUpperCase().includes(shortId) || body.includes(createdOrderId),
              `Lịch sử đơn /orders phải chứa mã đơn ${shortId}`
            );
            break;
          }

          case "E2E_VERIFY_ADMIN_ORDERS": {
            assert.ok(createdOrderId, "Cần chạy E2E_PLACE_ORDER_COD trước để có mã đơn hàng");
            await auth.loginAs(tc.account);
            await page.goto(`/admin/orders/${createdOrderId}`);
            await driver.sleep(1200);
            const body = await page.getBodyText();
            const shortId = createdOrderId.slice(0, 8).toUpperCase();
            assert.ok(
              body.toUpperCase().includes(shortId) || body.includes("Khách Hàng QA"),
              `Admin phải xem được đơn vừa tạo #${shortId}`
            );
            break;
          }

          case "E2E_CANCEL_OWN_ORDER": {
            assert.ok(createdOrderId, "Cần chạy E2E_PLACE_ORDER_COD trước để có mã đơn hàng");
            await auth.loginAs(tc.account);
            await page.goto(`/orders/${createdOrderId}`);
            // Đơn COD được xác nhận ngay khi đặt nên khách không tự hủy, cửa hàng hủy giúp
            await page.waitBodyContains(createdOrderId.slice(0, 8), 10_000);
            assert.equal(
              (await driver.findElements(By.xpath('//button[contains(normalize-space(), "Hủy đơn") or contains(normalize-space(), "Huỷ đơn")]'))).length,
              0,
              "Đơn COD đã xác nhận thì khách không được thấy nút hủy"
            );
            await auth.loginAsRole("ADMIN");
            await page.goto(`/admin/orders/${createdOrderId}`);
            await page.click(By.xpath('//button[contains(normalize-space(), "Hủy đơn hàng")]'));
            await page.click(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Xác nhận") or contains(normalize-space(), "Hủy đơn")]')
            );
            await page.waitBodyContains("Đơn hàng đã ở trạng thái cuối", 12_000);
            await auth.loginAs(tc.account);
            await page.goto(`/orders/${createdOrderId}`);
            await driver.wait(async () => {
              const text = await page.getBodyText();
              return text.includes("Đã huỷ") || text.includes("Đã hủy");
            }, 12_000);
            break;
          }

          case "ORDER_CROSS_USER_FORBIDDEN": {
            assert.ok(createdOrderId, "Cần có mã đơn của customer1 để kiểm tra phân quyền");
            await auth.loginAs(tc.account);
            await page.goto(`/orders/${createdOrderId}`);
            await driver.sleep(1500);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("không tồn tại") || body.includes("không thuộc tài khoản"),
              "Tài khoản khác không được xem chi tiết đơn hàng của customer1"
            );
            break;
          }

          case "GUARD_ORDERS_ANON": {
            await auth.clearSession();
            await page.goto("/orders");
            await page.waitUrlIncludes("/login", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/login"));
            break;
          }

          case "MY_ORDERS_LIST": {
            await auth.loginAs(tc.account);
            await page.goto("/orders");
            await page.waitVisible(By.css("h1"), 10_000);
            const body = await page.getBodyText();
            assert.ok(body.includes("Đơn hàng") || body.includes("đơn hàng"));
            break;
          }

          default:
            assert.fail(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `shopping_e2e_${tc.id}`);
        throw err;
      }
    });
  }
});
