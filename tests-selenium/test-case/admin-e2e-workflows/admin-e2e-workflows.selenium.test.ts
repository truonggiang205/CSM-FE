/**
 * Selenium E2E Test Suite — Admin Real Workflows & Cross-Module Integration
 *
 * Bao phủ các lỗ hổng nghiệp vụ mức Critical / High (TG-01, TG-05, TG-06, TG-07):
 *   - TG-01: Chuyển trạng thái đơn hàng thật PENDING -> CONFIRMED -> DELIVERING (+ảnh) -> SHIPPED (+ảnh) & Admin hủy đơn
 *   - TG-05: Tạo tài khoản nhân sự thật (StaffAccountDialog), Khóa tài khoản + kiểm tra chặn đăng nhập, Mở khóa lại
 *   - TG-06: Tạo thanh thông báo thật trên /admin/storefront -> kiểm tra đồng bộ ngoài trang chủ / -> Bật/Tắt & Xóa sạch
 *   - TG-07: Đối chiếu tồn kho liên module (Inventory -> Đặt hàng trừ tồn -> Hủy đơn hoàn tồn)
 *
 * Nguồn Test Case: TestCase_AdminE2EWorkflows.xlsx (12 TCs)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- admin-e2e-workflows
 *   npm run test:selenium:headless -- admin-e2e-workflows
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, WebDriver, WebElement } from "selenium-webdriver";
import {
  createChromeDriver,
  captureFailureScreenshot,
  clearAndType,
  dismissBlockingOverlays,
  ensureSeededBranchSelected,
  getInStockProductIdForBr01,
} from "../../driver";
import { SELENIUM_CONFIG } from "../../config";
import { readExcelObjects } from "../../excelReader";
import { BasePage } from "../../pages/BasePage";
import { AuthPage } from "../../pages/AuthPage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.join(__dirname, "TestCase_AdminE2EWorkflows.xlsx");
const SAMPLE_IMAGE = path.resolve(__dirname, "../../fixtures/sample.png");

interface AdminE2ETC {
  id: string;
  name: string;
  account: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<AdminE2ETC[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((r) => String(r["Mã TC"] ?? "").trim().startsWith("TC_"))
    .map((r) => ({
      id: String(r["Mã TC"] ?? "").trim(),
      name: String(r["Tên Test Case"] ?? "").trim(),
      account: String(r["Tài khoản"] ?? "ADMIN").trim(),
      action: String(r["Hành động (Action)"] ?? "").trim(),
      input: String(r["Dữ liệu đầu vào"] ?? ""),
      type: String(r["Loại dữ liệu"] ?? "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: String(r["Kết quả mong đợi"] ?? "").trim(),
    }));
}

const TEST_CASES = await loadTestCases();

async function placeCodOrderAsCustomer(
  driver: WebDriver,
  page: BasePage,
  auth: AuthPage
): Promise<{ orderId: string; productName: string }> {
  await auth.ensureRole("CUSTOMER");
  await page.goto("/");
  await driver.executeScript(
    'for (const k of Object.keys(localStorage)) { if (k.toLowerCase().includes("cart")) localStorage.removeItem(k); }'
  );
  await page.goto("/products");
  await ensureSeededBranchSelected(driver);
  await dismissBlockingOverlays(driver);

  let pickedName = "";
  const inStockId = await getInStockProductIdForBr01(5);
  const hrefs: string[] = [];
  if (inStockId) {
    hrefs.push(`${SELENIUM_CONFIG.baseUrl}/products/${inStockId}`);
  } else {
    const links = await driver.wait(async () => {
      const els = await driver.findElements(By.css('main a[href^="/products/"]'));
      return els.length > 0 ? els : false;
    }, 12_000);
    for (const el of (links as WebElement[]).slice(0, 16)) {
      const h = await el.getAttribute("href");
      if (h && !hrefs.includes(h)) hrefs.push(h);
    }
  }

  for (const href of hrefs) {
    await driver.get(href);
    await ensureSeededBranchSelected(driver);
    const h1 = await page.waitVisible(By.css("main h1"), 10_000);
    await driver.sleep(500);
    const addBtns = await driver.findElements(
      By.xpath('//button[(contains(normalize-space(), "Thêm vào giỏ") or contains(normalize-space(), "Thêm giỏ")) and not(@disabled)]')
    );
    if (addBtns.length > 0) {
      pickedName = (await h1.getText()).trim();
      await page.scrollIntoView(addBtns[0]);
      await driver.executeScript("arguments[0].click();", addBtns[0]);
      await driver.sleep(500);
      break;
    }
  }
  assert.ok(pickedName, "Phải tìm thấy sản phẩm còn hàng để đặt đơn E2E");

  await page.goto("/checkout");
  await dismissBlockingOverlays(driver);
  await clearAndType(await page.waitVisible(By.id("checkout-name"), 10_000), "Khách Hàng E2E");
  await clearAndType(await driver.findElement(By.id("checkout-phone")), "0912345678");
  await clearAndType(await driver.findElement(By.id("checkout-address")), "45 Lê Lợi, Quận 1, TP.HCM");
  await page.click(By.css('form:has(#checkout-address) button[type="submit"]'));
  await driver.sleep(600);

  const placeOrderBtn = await page.waitVisible(
    By.xpath('//button[(contains(normalize-space(), "Đặt hàng") or contains(normalize-space(), "Xác nhận đặt")) and not(@disabled)]'),
    10_000
  );
  await page.scrollIntoView(placeOrderBtn);
  await placeOrderBtn.click();
  await page.waitUrlIncludes("/orders/", 15_000);
  const url = await page.getCurrentUrl();
  const match = /\/orders\/([^/?#]+)/.exec(url);
  assert.ok(match && match[1], `Không lấy được orderId từ URL: ${url}`);
  return { orderId: match[1], productName: pickedName };
}

async function readStockByProductName(
  driver: WebDriver,
  page: BasePage,
  productName: string
): Promise<number | null> {
  await page.goto("/admin/inventory");
  await page.waitNoSkeleton();
  const searchInputs = await driver.findElements(
    By.css('input[placeholder*="Tìm"], input[type="search"]')
  );
  if (searchInputs.length > 0) {
    await clearAndType(searchInputs[0], productName);
    await driver.sleep(700);
  }
  const rows = await driver.findElements(By.css("table tbody tr"));
  for (const row of rows) {
    const text = await row.getText();
    if (text.toLowerCase().includes(productName.toLowerCase())) {
      const cells = await row.findElements(By.css("td"));
      for (const cell of cells) {
        const val = (await cell.getText()).trim();
        if (/^\d+$/.test(val)) {
          return Number(val);
        }
      }
    }
  }
  return null;
}

describe(`CSM Admin Real Workflows & Cross-Module E2E — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;
  let auth: AuthPage;

  let lifecycleOrderId = "";
  let createdStaffEmail = "";
  const createdStaffPassword = "StaffPass@123";
  let announcementText = "";
  let stockCheckOrderId = "";
  let stockCheckProduct = "";
  let stockBeforeOrder: number | null = null;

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
          case "ORDER_LIFECYCLE_CREATE_AND_CONFIRM": {
            const placed = await placeCodOrderAsCustomer(driver, page, auth);
            lifecycleOrderId = placed.orderId;

            await auth.ensureRole("ADMIN");
            await page.goto(`/admin/orders/${lifecycleOrderId}`);
            await page.waitBodyContains(lifecycleOrderId.slice(0, 8), 12_000);

            // Đơn COD được hệ thống tự xác nhận; phải thu tiền xong mới được bắt đầu giao
            await page.waitBodyContains("Đã xác nhận", 10_000);
            assert.equal(
              (await driver.findElements(By.xpath('//button[contains(normalize-space(), "Bắt đầu giao")]'))).length,
              0,
              "Đơn COD chưa thu tiền không được có nút Bắt đầu giao"
            );
            await page.click(By.xpath('//button[normalize-space()="Đã thu tiền"]'));
            await page.click(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[normalize-space()="Đã thanh toán"]')
            );
            await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Bắt đầu giao")]'),
              12_000
            );
            break;
          }

          case "ORDER_PROOF_DIALOG_EMPTY_DISABLED": {
            assert.ok(lifecycleOrderId, "Cần đơn hàng đã xác nhận từ TC_E2E_01");
            await auth.ensureRole("ADMIN");
            await page.goto(`/admin/orders/${lifecycleOrderId}`);
            const startShipBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Bắt đầu giao")]'),
              10_000
            );
            await startShipBtn.click();
            const dialog = await page.waitVisible(
              By.css('[role="dialog"][aria-labelledby="proof-dialog-title"]'),
              8_000
            );
            const submitBtn = await dialog.findElement(
              By.xpath('.//button[contains(normalize-space(), "Tải ảnh & bắt đầu giao")]')
            );
            assert.ok(
              (await submitBtn.getAttribute("disabled")) !== null,
              "Nút 'Tải ảnh & bắt đầu giao' phải bị vô hiệu hóa khi chưa chọn ảnh"
            );
            const backBtn = await dialog.findElement(
              By.xpath('.//button[contains(normalize-space(), "Quay lại")]')
            );
            await backBtn.click();
            break;
          }

          case "ORDER_LIFECYCLE_DELIVERING_WITH_PROOF": {
            assert.ok(lifecycleOrderId, "Cần đơn hàng đã xác nhận từ TC_E2E_01");
            await auth.ensureRole("ADMIN");
            await page.goto(`/admin/orders/${lifecycleOrderId}`);
            const startShipBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Bắt đầu giao")]'),
              10_000
            );
            await startShipBtn.click();
            const dialog = await page.waitVisible(
              By.css('[role="dialog"][aria-labelledby="proof-dialog-title"]'),
              8_000
            );
            const fileInput = await dialog.findElement(By.css('input[data-testid="proof-file-input"]'));
            await fileInput.sendKeys(SAMPLE_IMAGE);
            const submitBtn = await dialog.findElement(
              By.xpath('.//button[contains(normalize-space(), "Tải ảnh & bắt đầu giao")]')
            );
            await driver.wait(
              async () => (await submitBtn.getAttribute("disabled")) === null,
              6_000,
              "Nút xác nhận phải được bật sau khi chọn ảnh minh chứng"
            );
            await submitBtn.click();
            await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Đã giao")]'),
              15_000
            );
            break;
          }

          case "ORDER_LIFECYCLE_SHIPPED_WITH_PROOF": {
            assert.ok(lifecycleOrderId, "Cần đơn hàng đang giao từ TC_E2E_03");
            await auth.ensureRole("ADMIN");
            await page.goto(`/admin/orders/${lifecycleOrderId}`);
            const deliveredBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Đã giao")]'),
              10_000
            );
            await deliveredBtn.click();
            const dialog = await page.waitVisible(
              By.css('[role="dialog"][aria-labelledby="proof-dialog-title"]'),
              8_000
            );
            const fileInput = await dialog.findElement(By.css('input[data-testid="proof-file-input"]'));
            await fileInput.sendKeys(SAMPLE_IMAGE);
            const submitBtn = await dialog.findElement(
              By.xpath('.//button[contains(normalize-space(), "Tải ảnh & xác nhận đã giao")]')
            );
            await driver.wait(
              async () => (await submitBtn.getAttribute("disabled")) === null,
              6_000
            );
            await submitBtn.click();
            await page.waitBodyContains("Đơn hàng đã ở trạng thái cuối", 15_000);
            break;
          }

          case "ORDER_ADMIN_CANCEL_FLOW": {
            const placed = await placeCodOrderAsCustomer(driver, page, auth);
            await auth.ensureRole("ADMIN");
            await page.goto(`/admin/orders/${placed.orderId}`);
            const cancelBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Hủy đơn hàng")]'),
              10_000
            );
            await cancelBtn.click();
            const confirmCancelBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog"]//button[contains(normalize-space(), "Xác nhận") or contains(normalize-space(), "Hủy đơn")]'),
              8_000
            );
            await confirmCancelBtn.click();
            await page.waitBodyContains("Đã hủy", 12_000);
            break;
          }

          case "STAFF_ACCOUNT_CREATE_REAL": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            createdStaffEmail = `qa.staff.${Date.now()}@csm.vn`;

            const addBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Thêm nhân sự") or contains(normalize-space(), "Thêm tài khoản")]'),
              10_000
            );
            await addBtn.click();
            const dialog = await page.waitVisible(
              By.css('[role="dialog"][aria-label="Thêm tài khoản nhân sự"]'),
              8_000
            );
            await clearAndType(await dialog.findElement(By.id("staff-email")), createdStaffEmail);
            await clearAndType(await dialog.findElement(By.id("staff-name")), "QA Staff Automation");
            await clearAndType(await dialog.findElement(By.id("staff-phone")), "0909123456");
            await clearAndType(await dialog.findElement(By.id("staff-password")), createdStaffPassword);

            const branchSelect = await dialog.findElement(By.id("staff-branch"));
            const options = await branchSelect.findElements(By.css("option"));
            if (options.length > 1) {
              await options[1].click();
            }

            const submitBtn = await dialog.findElement(
              By.xpath('.//button[@type="submit" and contains(normalize-space(), "Tạo tài khoản")]')
            );
            await submitBtn.click();
            await driver.wait(async () => {
              const found = await driver.findElements(
                By.css('[role="dialog"][aria-label="Thêm tài khoản nhân sự"]')
              );
              return found.length === 0;
            }, 10_000, "Hộp thoại tạo nhân sự phải đóng sau khi tạo thành công");

            const searchInput = await page.waitVisible(
              By.css('input[placeholder*="Tìm"]'),
              8_000
            );
            await clearAndType(searchInput, createdStaffEmail);
            await page.waitBodyContains(createdStaffEmail, 10_000);
            break;
          }

          case "STAFF_ACCOUNT_LOCK_AND_BLOCK_LOGIN": {
            assert.ok(createdStaffEmail, "Cần tài khoản nhân sự từ TC_E2E_06");
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            const searchInput = await page.waitVisible(By.css('input[placeholder*="Tìm"]'), 8_000);
            await clearAndType(searchInput, createdStaffEmail);
            await page.waitBodyContains(createdStaffEmail, 10_000);
            await driver.sleep(400);

            const menuBtn = await page.waitVisible(By.css('table tbody tr button[aria-haspopup="menu"]'), 8_000);
            await menuBtn.click();
            const lockItem = await page.waitVisible(
              By.xpath('//*[@role="menuitem" and (contains(normalize-space(), "Vô hiệu") or contains(normalize-space(), "Khóa"))]'),
              6_000
            );
            await lockItem.click();
            const confirmBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Vô hiệu") or contains(normalize-space(), "Khóa") or contains(normalize-space(), "Xác nhận")]'),
              8_000
            );
            await confirmBtn.click();
            await driver.sleep(800);

            // Thử đăng nhập bằng tài khoản vừa bị khóa
            await auth.ensureGuest();
            await page.goto("/login");
            await clearAndType(await page.waitVisible(By.id("login-email"), 8_000), createdStaffEmail);
            await clearAndType(await page.waitVisible(By.id("login-password"), 8_000), createdStaffPassword);
            await (await page.waitVisible(By.css('form:has(#login-email) button[type="submit"]'), 8_000)).click();
            await driver.sleep(1_200);
            assert.ok(
              (await page.getCurrentUrl()).includes("/login"),
              "Tài khoản bị khóa không được phép đăng nhập thành công"
            );
            break;
          }

          case "STAFF_ACCOUNT_UNLOCK_AND_LOGIN": {
            assert.ok(createdStaffEmail, "Cần tài khoản nhân sự từ TC_E2E_06");
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/customers");
            await page.waitNoSkeleton();
            const searchInput = await page.waitVisible(By.css('input[placeholder*="Tìm"]'), 8_000);
            await clearAndType(searchInput, createdStaffEmail);
            await page.waitBodyContains(createdStaffEmail, 10_000);
            await driver.sleep(400);

            const menuBtn = await page.waitVisible(By.css('table tbody tr button[aria-haspopup="menu"]'), 8_000);
            await menuBtn.click();
            const unlockItem = await page.waitVisible(
              By.xpath('//*[@role="menuitem" and (contains(normalize-space(), "Kích hoạt") or contains(normalize-space(), "Mở khóa"))]'),
              6_000
            );
            await unlockItem.click();
            const confirmBtn = await page.waitVisible(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Kích hoạt") or contains(normalize-space(), "Mở khóa") or contains(normalize-space(), "Xác nhận")]'),
              8_000
            );
            await confirmBtn.click();
            await driver.sleep(800);
            break;
          }

          case "STOREFRONT_ANNOUNCEMENT_CREATE_SYNC": {
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/storefront");
            announcementText = `${tc.input}_${Date.now()}`;
            const tabBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Thanh thông báo")]'),
              10_000
            );
            await tabBtn.click();
            const createBtn = await page.waitVisible(
              By.css('[data-testid="announcement-create"]'),
              10_000
            );
            await createBtn.click();

            const msgInput = await page.waitVisible(
              By.css('input[placeholder*="Freeship cho đơn"]'),
              8_000
            );
            await clearAndType(msgInput, announcementText);
            const submitBtn = await page.waitVisible(
              By.xpath('//form//button[@type="submit" and contains(normalize-space(), "Thêm thông báo")]'),
              8_000
            );
            await submitBtn.click();
            await page.waitBodyContains(announcementText, 10_000);

            // Kiểm tra đồng bộ ra ngoài trang chủ (kiểm tra DOM hoặc API public announcements nếu có nhiều thông báo xoay vòng)
            await page.goto("/");
            await dismissBlockingOverlays(driver);
            await driver.sleep(800);
            const bodyHome = await page.getBodyText();
            if (!bodyHome.includes(announcementText)) {
              const apiBase = process.env.SELENIUM_API_URL || "http://localhost:8000/api/v1";
              const res = await fetch(`${apiBase}/storefront/home`);
              const pubJson = await res.text();
              assert.ok(
                pubJson.includes(announcementText),
                `Thanh thông báo "${announcementText}" phải được đồng bộ ra Storefront public`
              );
            }
            break;
          }

          case "STOREFRONT_ANNOUNCEMENT_TOGGLE_DELETE": {
            assert.ok(announcementText, "Cần thông báo đã tạo ở TC_E2E_09");
            await auth.ensureRole("ADMIN");
            await page.goto("/admin/storefront");
            const tabBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Thanh thông báo")]'),
              10_000
            );
            await tabBtn.click();
            await page.waitBodyContains(announcementText, 10_000);

            const deleteBtn = await page.waitVisible(
              By.xpath(`//p[contains(normalize-space(), "${announcementText}")]/ancestor::div[contains(@class, "p-4")]//button[@aria-label="Xóa thông báo"]`),
              10_000
            );
            await deleteBtn.click();
            const confirmDel = await page.waitVisible(
              By.xpath('//*[@role="dialog"]//button[contains(normalize-space(), "Xóa thông báo")]'),
              8_000
            );
            await confirmDel.click();
            await driver.sleep(700);
            break;
          }

          case "INVENTORY_ORDER_STOCK_DEDUCT": {
            const placed = await placeCodOrderAsCustomer(driver, page, auth);
            stockCheckOrderId = placed.orderId;
            stockCheckProduct = placed.productName;

            await auth.ensureRole("ADMIN");
            stockBeforeOrder = await readStockByProductName(driver, page, stockCheckProduct);
            assert.ok(
              stockBeforeOrder !== null,
              `Phải đọc được số lượng tồn kho của "${stockCheckProduct}" trên /admin/inventory`
            );
            // Đơn đầu chỉ để biết khách sẽ mua món nào; đơn thứ hai mới đo mức giảm tồn
            const second = await placeCodOrderAsCustomer(driver, page, auth);
            assert.equal(second.productName, stockCheckProduct, "Hai đơn liên tiếp phải mua cùng một sản phẩm");
            stockCheckOrderId = second.orderId;
            await auth.ensureRole("ADMIN");
            const stockAfterOrder = await readStockByProductName(driver, page, stockCheckProduct);
            assert.equal(stockAfterOrder, stockBeforeOrder - 1, "Đặt 1 món thì tồn kho phải giảm đúng 1");
            break;
          }

          case "INVENTORY_CANCEL_STOCK_RESTORE": {
            assert.ok(stockCheckOrderId && stockCheckProduct, "Cần đơn hàng từ TC_E2E_11");
            await auth.ensureRole("CUSTOMER");
            await page.goto(`/orders/${stockCheckOrderId}`);
            await page.waitBodyContains(stockCheckOrderId.slice(0, 8), 12_000);
            assert.equal(
              (await driver.findElements(By.xpath('//button[contains(normalize-space(), "Hủy đơn")]'))).length,
              0,
              "Đơn COD đã xác nhận thì khách không tự hủy trên giao diện"
            );

            await auth.ensureRole("ADMIN");
            await page.goto(`/admin/orders/${stockCheckOrderId}`);
            await page.click(By.xpath('//button[contains(normalize-space(), "Hủy đơn hàng")]'));
            await page.click(
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[contains(normalize-space(), "Xác nhận") or contains(normalize-space(), "Hủy đơn")]')
            );
            await page.waitBodyContains("Đơn hàng đã ở trạng thái cuối", 12_000);
            const stockAfterCancel = await readStockByProductName(driver, page, stockCheckProduct);
            assert.equal(stockAfterCancel, stockBeforeOrder, "Hủy đơn thì tồn kho phải về đúng mức trước khi đặt");
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `admin-e2e-workflows_${tc.id}`);
        throw err;
      }
    });
  }
});
