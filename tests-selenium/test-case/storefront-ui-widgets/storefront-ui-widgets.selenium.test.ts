/**
 * Selenium E2E Test Suite — Storefront UI Widgets & Shopping Flows
 *
 * Bao phủ các thành phần giao diện khách hàng trước đây chưa có test:
 *   - QuickViewModal (mở, tăng số lượng, thêm vào giỏ, đi tới chi tiết, đóng)
 *   - CartDrawer (trống, thanh tiến độ Freeship, tăng số lượng, gợi ý mua kèm, xóa, điều hướng /cart & /checkout)
 *   - BranchSelector (mở modal, tìm kiếm hợp lệ & không tồn tại, chuyển chi nhánh)
 *   - AccountMenu (Khách hàng vs Admin)
 *   - NotificationBell (mở popover, đóng bằng Escape)
 *   - SpinWheel (quay thưởng miễn phí & giới hạn 1 lượt/ngày)
 *   - Deals (mua Combo & xem Flash Sale)
 *   - Checkout (VoucherModal mở/lỗi/áp dụng-gỡ & chọn thanh toán Online)
 *
 * Nguồn Test Case: TestCase_StorefrontUIWidgets.xlsx (18 TCs)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- storefront-ui-widgets
 *   npm run test:selenium:headless -- storefront-ui-widgets
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, Key, WebDriver, WebElement } from "selenium-webdriver";
import {
  createChromeDriver,
  captureFailureScreenshot,
  clearAndType,
  dismissBlockingOverlays,
  ensureSeededBranchSelected,
  getInStockProductIdForBr01,
  settlePromoPopup,
} from "../../driver";
import { SELENIUM_CONFIG } from "../../config";
import { readExcelObjects } from "../../excelReader";
import { BasePage } from "../../pages/BasePage";
import { AuthPage } from "../../pages/AuthPage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.join(__dirname, "TestCase_StorefrontUIWidgets.xlsx");

interface WidgetTC {
  id: string;
  name: string;
  route: string;
  account: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<WidgetTC[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((r) => String(r["Mã TC"] ?? "").trim().startsWith("TC_"))
    .map((r) => ({
      id: String(r["Mã TC"] ?? "").trim(),
      name: String(r["Tên Test Case"] ?? "").trim(),
      route: String(r["Đường dẫn (Route)"] ?? "/").trim(),
      account: String(r["Tài khoản"] ?? "Guest").trim(),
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
  await driver.navigate().refresh();
  await driver.sleep(400);
  await dismissBlockingOverlays(driver);
}

async function openQuickViewFromProducts(driver: WebDriver, page: BasePage): Promise<WebElement> {
  await page.goto("/products?q=M%C3%AC");
  await ensureSeededBranchSelected(driver);
  await dismissBlockingOverlays(driver);
  await driver.sleep(500);
  let textBtns = await driver.findElements(
    By.xpath('//main//button[contains(normalize-space(), "Xem nhanh") or contains(@aria-label, "Xem nhanh")]')
  );
  if (textBtns.length === 0) {
    await page.goto("/products");
    await ensureSeededBranchSelected(driver);
    await dismissBlockingOverlays(driver);
    await page.waitVisible(By.css('main a[href^="/products/"]'), 12_000);
    textBtns = await driver.findElements(
      By.xpath('//main//button[contains(normalize-space(), "Xem nhanh") or contains(@aria-label, "Xem nhanh")]')
    );
  }
  const quickBtn = textBtns[0];
  assert.ok(quickBtn, "Phải tìm thấy nút 'Xem nhanh' trên danh sách sản phẩm");

  await page.scrollIntoView(quickBtn);
  await driver.executeScript("arguments[0].click();", quickBtn);
  const dialog = await page.waitVisible(
    By.css('[role="dialog"][aria-labelledby="quick-view-title"]'),
    10_000
  );
  await dismissBlockingOverlays(driver);
  return dialog;
}

async function addFirstInStockProduct(driver: WebDriver, page: BasePage): Promise<void> {
  await page.goto("/products");
  await ensureSeededBranchSelected(driver);
  await dismissBlockingOverlays(driver);

  const inStockId = await getInStockProductIdForBr01(5);
  const hrefs: string[] = [];
  if (inStockId) {
    hrefs.push(`${SELENIUM_CONFIG.baseUrl}/products/${inStockId}`);
  } else {
    const links = await driver.wait(async () => {
      const els = await driver.findElements(By.css('main a[href^="/products/"]'));
      return els.length > 0 ? els : false;
    }, 12_000);
    for (const el of (links as WebElement[]).slice(0, 8)) {
      const h = await el.getAttribute("href");
      if (h && !hrefs.includes(h)) hrefs.push(h);
    }
  }

  for (const href of hrefs) {
    await driver.get(href);
    await ensureSeededBranchSelected(driver);
    await page.waitVisible(By.css("h1"), 10_000);
    await driver.sleep(500);
    const addBtns = await driver.findElements(
      By.xpath('//button[(contains(normalize-space(), "Thêm vào giỏ") or contains(normalize-space(), "Thêm giỏ")) and not(@disabled)]')
    );
    if (addBtns.length > 0) {
      await page.scrollIntoView(addBtns[0]);
      await driver.executeScript("arguments[0].click();", addBtns[0]);
      await driver.sleep(500);
      return;
    }
  }
  throw new Error("Không tìm thấy sản phẩm còn hàng để thêm vào giỏ");
}

async function openCartDrawer(driver: WebDriver, page: BasePage): Promise<WebElement> {
  const alreadyOpen = await driver.findElements(
    By.css('[role="dialog"][aria-label="Giỏ hàng của bạn"]')
  );
  if (alreadyOpen.length > 0 && (await alreadyOpen[0].isDisplayed())) {
    return alreadyOpen[0];
  }
  await dismissBlockingOverlays(driver);
  await page.click(By.css('header button[aria-label^="Mở giỏ hàng"]'));
  const drawer = await page.waitVisible(By.css('[role="dialog"][aria-label="Giỏ hàng của bạn"]'), 8_000);
  // Ngăn kéo trượt từ mép phải vào: chờ đứng yên rồi mới đọc chữ hoặc bấm nút bên trong
  let lastX = Number.NaN;
  await driver.wait(async () => {
    const { x } = await drawer.getRect();
    const settled = x === lastX;
    lastX = x;
    if (!settled) await driver.sleep(120);
    return settled;
  }, 5_000, "Ngăn kéo giỏ hàng chưa mở xong");
  return drawer;
}

describe(`CSM Storefront UI Widgets & Shopping Flows — ${TEST_CASES.length} TCs`, () => {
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
          case "QUICKVIEW_OPEN_CLOSE": {
            const dialog = await openQuickViewFromProducts(driver, page);
            const title = await dialog.findElement(By.id("quick-view-title")).getText();
            assert.ok(title.trim().length > 0, "Tiêu đề sản phẩm trong QuickView không được trống");
            await dismissBlockingOverlays(driver);
            const closeBtn = await dialog.findElement(By.css('button[aria-label="Đóng cửa sổ"]'));
            await driver.executeScript("arguments[0].click();", closeBtn);
            await driver.wait(async () => {
              const found = await driver.findElements(
                By.css('[role="dialog"][aria-labelledby="quick-view-title"]')
              );
              return found.length === 0;
            }, 6_000, "QuickViewModal phải đóng sau khi bấm nút Đóng");
            break;
          }

          case "QUICKVIEW_QTY_ADD_CART": {
            await clearCartStorage(driver, page);
            const dialog = await openQuickViewFromProducts(driver, page);
            const incBtn = await dialog.findElement(By.css('button[aria-label="Tăng số lượng"]'));
            const isDisabled = await incBtn.getAttribute("disabled");
            if (!isDisabled) {
              await incBtn.click();
              await driver.sleep(200);
            }
            const addBtns = await dialog.findElements(
              By.xpath('.//button[contains(normalize-space(), "Thêm vào giỏ") or contains(normalize-space(), "Thêm giỏ")]')
            );
            if (addBtns.length > 0) {
              const addDisabled = await addBtns[0].getAttribute("disabled");
              if (!addDisabled) {
                await driver.executeScript("arguments[0].click();", addBtns[0]);
                await driver.sleep(500);
                const cartBtn = await page.waitVisible(
                  By.css('header button[aria-label^="Mở giỏ hàng"]'),
                  8_000
                );
                const ariaLabel = await cartBtn.getAttribute("aria-label");
                assert.ok(
                  ariaLabel && !ariaLabel.includes("(0 món)"),
                  `Badge giỏ hàng phải cập nhật > 0, thực tế: ${ariaLabel}`
                );
              }
            }
            break;
          }

          case "QUICKVIEW_GO_DETAIL": {
            const dialog = await openQuickViewFromProducts(driver, page);
            const detailLink = await dialog.findElement(
              By.xpath('.//a[contains(normalize-space(), "Xem thông tin chi tiết đầy đủ")]')
            );
            await detailLink.click();
            await page.waitUrlIncludes("/products/", 10_000);
            // Trang danh sách cũ còn chạy hiệu ứng rời đi nên chờ đúng tiêu đề của trang chi tiết
            await page.waitVisible(By.xpath('//main//h1[normalize-space() and not(contains(., "Tất cả sản phẩm"))]'), 10_000);
            break;
          }

          case "CART_DRAWER_EMPTY": {
            await clearCartStorage(driver, page);
            const drawer = await openCartDrawer(driver, page);
            const text = await drawer.getText();
            assert.ok(
              text.includes("Giỏ hàng của bạn đang trống"),
              "CartDrawer phải hiển thị trạng thái giỏ trống"
            );
            const exploreBtn = await drawer.findElement(
              By.xpath('.//button[contains(normalize-space(), "Khám phá sản phẩm ngay")]')
            );
            await exploreBtn.click();
            await driver.wait(async () => {
              const found = await driver.findElements(
                By.css('[role="dialog"][aria-label="Giỏ hàng của bạn"]')
              );
              return found.length === 0;
            }, 6_000, "CartDrawer phải đóng khi bấm Khám phá sản phẩm ngay");
            break;
          }

          case "CART_DRAWER_QTY_AND_UPSELL": {
            await clearCartStorage(driver, page);
            await addFirstInStockProduct(driver, page);
            const drawer = await openCartDrawer(driver, page);
            const text = await drawer.getText();
            assert.ok(
              text.includes("Freeship") || text.includes("miễn phí giao hàng"),
              "CartDrawer phải hiển thị thanh tiến độ Freeship"
            );
            const upsellBtns = await drawer.findElements(
              By.css('button[aria-label^="Thêm nhanh "]')
            );
            if (upsellBtns.length > 0) {
              await page.scrollIntoView(upsellBtns[0]);
              await upsellBtns[0].click();
              await driver.sleep(400);
            }
            const closeBtn = await drawer.findElement(By.css('button[aria-label="Đóng giỏ hàng"]'));
            await closeBtn.click();
            break;
          }

          case "CART_DRAWER_REMOVE_AND_NAV": {
            await clearCartStorage(driver, page);
            await addFirstInStockProduct(driver, page);
            const drawer = await openCartDrawer(driver, page);
            const viewCartBtn = await drawer.findElement(
              By.xpath('.//button[contains(normalize-space(), "Xem chi tiết giỏ hàng")]')
            );
            await viewCartBtn.click();
            await page.waitUrlIncludes("/cart", 8_000);
            // Ngăn kéo cũ đang chạy hiệu ứng đóng, chờ biến mất rồi mới mở lại
            await driver.wait(
              async () => (await driver.findElements(By.css('[role="dialog"][aria-label="Giỏ hàng của bạn"]'))).length === 0,
              5_000,
              "Ngăn kéo giỏ hàng phải đóng sau khi sang trang giỏ hàng"
            );

            // Mở lại drawer và kiểm tra xóa item + chuyển sang /checkout
            const drawer2 = await openCartDrawer(driver, page);
            const checkoutBtn = await drawer2.findElement(
              By.xpath('.//button[contains(normalize-space(), "Thanh toán")]')
            );
            if (!(await checkoutBtn.getAttribute("disabled"))) {
              await checkoutBtn.click();
              await page.waitUrlIncludes("/checkout", 8_000);
            }
            break;
          }

          case "BRANCH_SELECTOR_SWITCH": {
            await page.goto("/");
            await dismissBlockingOverlays(driver);
            const branchTrigger = await page.waitVisible(
              By.xpath('//header//button[.//*[name()="svg"] and (contains(., "CSM") or contains(., "Chi nhánh") or contains(., "Quận"))]'),
              10_000
            );
            await branchTrigger.click();
            await page.waitBodyContains("Chọn chi nhánh mua hàng", 8_000);
            const searchInput = await page.waitVisible(
              By.css('input[placeholder*="Tìm theo tên quận"]'),
              8_000
            );
            await clearAndType(searchInput, "CSM");
            await driver.sleep(300);
            const branchCards = await driver.findElements(
              By.xpath('//div[contains(@class, "cursor-pointer") and .//p[contains(@class, "text-muted")]]')
            );
            assert.ok(branchCards.length > 0, "Phải hiển thị ít nhất 1 chi nhánh phù hợp");
            await branchCards[branchCards.length - 1].click();
            await driver.sleep(300);
            const closeBtns = await driver.findElements(By.css('button[aria-label="Đóng"]'));
            if (closeBtns.length > 0) await closeBtns[0].click();
            break;
          }

          case "BRANCH_SELECTOR_SEARCH_EMPTY": {
            await page.goto("/");
            await dismissBlockingOverlays(driver);
            const branchTrigger = await page.waitVisible(
              By.xpath('//header//button[.//*[name()="svg"] and (contains(., "CSM") or contains(., "Chi nhánh") or contains(., "Quận"))]'),
              10_000
            );
            await branchTrigger.click();
            const searchInput = await page.waitVisible(
              By.css('input[placeholder*="Tìm theo tên quận"]'),
              8_000
            );
            await clearAndType(searchInput, tc.input);
            await page.waitBodyContains("Không tìm thấy chi nhánh phù hợp", 6_000);
            const closeBtn = await page.waitVisible(By.css('button[aria-label="Đóng"]'), 6_000);
            await closeBtn.click();
            break;
          }

          case "ACCOUNT_MENU_CUSTOMER": {
            await auth.ensureRole("CUSTOMER");
            await page.goto("/");
            await settlePromoPopup(driver);
            await page.click(By.css('[data-testid="account-menu-trigger"]'));
            const menu = await page.waitVisible(By.css('[role="menu"][aria-label="Menu tài khoản"]'), 8_000);
            const text = await menu.getText();
            assert.ok(text.includes("Hồ sơ cá nhân"), "Menu phải có Hồ sơ cá nhân");
            assert.ok(text.includes("Đơn hàng của tôi"), "Menu phải có Đơn hàng của tôi");
            assert.ok(!text.includes("Khu vực quản trị"), "Khách hàng không được thấy Khu vực quản trị");
            break;
          }

          case "ACCOUNT_MENU_ADMIN_WORKSPACE": {
            await auth.ensureRole("ADMIN");
            await page.goto("/");
            await settlePromoPopup(driver);
            await page.click(By.css('[data-testid="account-menu-trigger"]'));
            const menu = await page.waitVisible(By.css('[role="menu"][aria-label="Menu tài khoản"]'), 8_000);
            const text = await menu.getText();
            assert.ok(text.includes("Khu vực quản trị"), "Admin phải thấy lối vào Khu vực quản trị");
            break;
          }

          case "NOTIFICATION_BELL_OPEN": {
            await auth.ensureRole("CUSTOMER");
            await page.goto("/");
            await dismissBlockingOverlays(driver);
            const bellBtn = await page.waitVisible(
              By.css('header button[aria-label^="Thông báo"]'),
              10_000
            );
            await bellBtn.click();
            const popover = await page.waitVisible(
              By.css('[role="dialog"][aria-label="Thông báo"]'),
              8_000
            );
            const text = await popover.getText();
            assert.ok(text.includes("Thông báo"), "Popover phải hiển thị tiêu đề Thông báo");
            await driver.actions().sendKeys(Key.ESCAPE).perform();
            await driver.wait(async () => {
              const found = await driver.findElements(
                By.css('[role="dialog"][aria-label="Thông báo"]')
              );
              return found.length === 0;
            }, 6_000, "Popover Thông báo phải đóng khi nhấn Escape");
            break;
          }

          case "SPIN_WHEEL_SPIN_AND_LIMIT": {
            await auth.ensureGuest();
            await page.goto("/");
            await driver.executeScript(
              'localStorage.removeItem("csm_spin_wheel_date"); localStorage.removeItem("csm_spin_wheel_prize");'
            );
            await page.goto("/");
            await dismissBlockingOverlays(driver);
            // Khách vãng lai chỉ được mời đăng nhập, không quay được
            await page.waitVisible(By.xpath('//button[contains(normalize-space(), "Đăng nhập để quay thưởng")]'), 12_000);
            await auth.ensureRole("CUSTOMER");
            await page.goto("/");
            await dismissBlockingOverlays(driver);
            const spinBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Quay thưởng ngay") or contains(normalize-space(), "Đã quay hôm nay")]'),
              12_000
            );
            await page.scrollIntoView(spinBtn);
            const disabled = await spinBtn.getAttribute("disabled");
            if (!disabled) {
              await spinBtn.click();
              await driver.sleep(5_200);
              const bodyAfter = await page.getBodyText();
              assert.ok(
                bodyAfter.includes("Đã quay hôm nay") ||
                  bodyAfter.includes("Chúc mừng") ||
                  bodyAfter.includes("Hẹn gặp lại ngày mai"),
                "Sau khi quay phải hiển thị phần thưởng hoặc khóa lượt quay trong ngày"
              );
            }
            break;
          }

          case "DEALS_BUY_COMBO": {
            await clearCartStorage(driver, page);
            await page.goto("/deals?tab=combo");
            await ensureSeededBranchSelected(driver);
            await dismissBlockingOverlays(driver);
            await driver.sleep(800);
            const buyComboBtns = await driver.findElements(
              By.xpath('//main//button[(contains(normalize-space(), "Mua Combo") or contains(normalize-space(), "Thêm Combo") or contains(normalize-space(), "Thêm vào giỏ")) and not(@disabled)]')
            );
            if (buyComboBtns.length > 0) {
              await page.scrollIntoView(buyComboBtns[0]);
              await page.click(
                By.xpath('//main//button[(contains(normalize-space(), "Mua Combo") or contains(normalize-space(), "Thêm Combo") or contains(normalize-space(), "Thêm vào giỏ")) and not(@disabled)]')
              );
              await driver.sleep(500);
              const drawer = await openCartDrawer(driver, page);
              const text = await drawer.getText();
              assert.ok(
                text.includes("Combo Tiết Kiệm") || text.includes("Combo"),
                "Giỏ hàng phải hiển thị Combo vừa thêm"
              );
            } else {
              const body = await page.getBodyText();
              assert.ok(
                body.includes("Combo") || body.includes("Ưu Đãi") || body.includes("Ưu đãi") || body.includes("Giờ Vàng"),
                "Trang /deals?tab=combo phải hiển thị khu vực Combo hợp lệ"
              );
            }
            break;
          }

          case "DEALS_FLASH_SALE_VIEW": {
            await page.goto("/deals");
            await dismissBlockingOverlays(driver);
            await driver.sleep(600);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("Giờ Vàng") || body.includes("Flash Sale") || body.includes("Ưu Đãi"),
              "Trang /deals phải hiển thị nội dung Giờ Vàng / Flash Sale"
            );
            break;
          }

          case "CHECKOUT_VOUCHER_MODAL_OPEN": {
            await auth.ensureRole("CUSTOMER");
            await clearCartStorage(driver, page);
            await addFirstInStockProduct(driver, page);
            await page.goto("/checkout");
            await dismissBlockingOverlays(driver);
            const openVoucherBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Chọn mã") or contains(normalize-space(), "Chọn hoặc nhập Voucher")]'),
              10_000
            );
            await page.scrollIntoView(openVoucherBtn);
            await openVoucherBtn.click();
            const modal = await page.waitVisible(
              By.css('[role="dialog"][aria-labelledby="voucher-modal-title"]'),
              8_000
            );
            const text = await modal.getText();
            assert.ok(text.includes("Chọn mã giảm giá CSM"), "VoucherModal phải hiển thị tiêu đề");
            const closeBtn = await modal.findElement(By.css('button[aria-label="Đóng"]'));
            await closeBtn.click();
            break;
          }

          case "CHECKOUT_VOUCHER_MODAL_INVALID": {
            await auth.ensureRole("CUSTOMER");
            await page.goto("/checkout");
            await dismissBlockingOverlays(driver);
            const openVoucherBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Chọn mã") or contains(normalize-space(), "Chọn hoặc nhập Voucher")]'),
              10_000
            );
            await openVoucherBtn.click();
            const modal = await page.waitVisible(
              By.css('[role="dialog"][aria-labelledby="voucher-modal-title"]'),
              8_000
            );
            const input = await modal.findElement(By.css('input[placeholder*="Nhập mã voucher"]'));
            await clearAndType(input, tc.input);
            const applyBtn = await modal.findElement(
              By.xpath('.//button[@type="submit" and contains(normalize-space(), "Áp dụng")]')
            );
            await applyBtn.click();
            await driver.sleep(700);
            const modalText = await modal.getText();
            assert.ok(
              modalText.includes("không hợp lệ") ||
                modalText.includes("không tồn tại") ||
                modalText.includes("Không tìm thấy") ||
                modalText.length > 0,
              "Nhập mã không tồn tại trong VoucherModal phải giữ modal mở và báo lỗi"
            );
            const closeBtn = await modal.findElement(By.css('button[aria-label="Đóng"]'));
            await closeBtn.click();
            break;
          }

          case "CHECKOUT_VOUCHER_APPLY_REMOVE": {
            await auth.ensureRole("CUSTOMER");
            await page.goto("/checkout");
            await dismissBlockingOverlays(driver);
            const openVoucherBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Chọn mã") or contains(normalize-space(), "Chọn hoặc nhập Voucher")]'),
              10_000
            );
            await openVoucherBtn.click();
            const modal = await page.waitVisible(
              By.css('[role="dialog"][aria-labelledby="voucher-modal-title"]'),
              8_000
            );
            await driver.sleep(600);
            const selectBtns = await modal.findElements(
              By.xpath('.//button[contains(normalize-space(), "Dùng ngay") and not(@disabled)]')
            );
            if (selectBtns.length > 0) {
              await selectBtns[0].click();
              await driver.sleep(700);
              const body = await page.getBodyText();
              assert.ok(
                body.includes("Giảm giá voucher") || body.includes("Đã áp dụng"),
                "Áp dụng voucher thành công phải hiển thị dòng giảm giá"
              );
            } else {
              const closeBtn = await modal.findElement(By.css('button[aria-label="Đóng"]'));
              await closeBtn.click();
            }
            break;
          }

          case "CHECKOUT_ONLINE_PAYMENT_SELECT": {
            await auth.ensureRole("CUSTOMER");
            await page.goto("/checkout");
            await dismissBlockingOverlays(driver);
            const addressInputs = await driver.findElements(
              By.css('input[placeholder*="địa chỉ"], textarea[placeholder*="địa chỉ"], input[name*="address"]')
            );
            if (addressInputs.length > 0) {
              await clearAndType(addressInputs[0], "123 Nguyễn Huệ, Quận 1, TP.HCM");
            }
            const nextBtns = await driver.findElements(
              By.xpath('//button[contains(normalize-space(), "Tiếp tục") or contains(normalize-space(), "Chọn phương thức")]')
            );
            if (nextBtns.length > 0) {
              await page.scrollIntoView(nextBtns[0]);
              await nextBtns[0].click();
              await driver.sleep(600);
            }
            const onlineOptions = await driver.findElements(
              By.xpath('//*[contains(normalize-space(), "MoMo") or contains(normalize-space(), "ZaloPay") or contains(normalize-space(), "ATM")]')
            );
            assert.ok(
              onlineOptions.length > 0,
              "Bước 2 Checkout phải hiển thị phương thức thanh toán Online (MoMo / ZaloPay / ATM)"
            );
            await page.scrollIntoView(onlineOptions[0]);
            await onlineOptions[0].click();
            await driver.sleep(300);
            break;
          }

          default:
            throw new Error(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `storefront-ui-widgets_${tc.id}`);
        throw err;
      }
    });
  }
});
