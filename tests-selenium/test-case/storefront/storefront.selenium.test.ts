/**
 * Selenium E2E Test Suite — Trang Khách hàng (Storefront: Home, Products, Detail, Deals, Explore, 404)
 *
 * Nguồn Test Case: TestCase_Storefront.xlsx (18 TCs)
 * Kiến trúc: Page Object Model (BasePage)
 *
 * Chạy riêng bộ này:
 *   npm run test:selenium -- storefront
 *   npm run test:selenium:headless -- storefront
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { By, Key, WebDriver } from "selenium-webdriver";
import { createChromeDriver, captureFailureScreenshot, clearAndType, dismissBlockingOverlays, ensureSeededBranchSelected } from "../../driver";
import { readExcelObjects } from "../../excelReader";
import { BasePage } from "../../pages/BasePage";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.join(__dirname, "TestCase_Storefront.xlsx");

interface StorefrontTC {
  id: string;
  name: string;
  route: string;
  action: string;
  input: string;
  type: "Valid" | "Invalid";
  expected: string;
}

async function loadTestCases(): Promise<StorefrontTC[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((r) => String(r["Mã TC"] ?? "").trim().startsWith("TC_"))
    .map((r) => ({
      id: String(r["Mã TC"] ?? "").trim(),
      name: String(r["Tên Test Case"] ?? "").trim(),
      route: String(r["Đường dẫn (Route)"] ?? "/").trim(),
      action: String(r["Hành động (Action)"] ?? "").trim(),
      input: String(r["Dữ liệu đầu vào"] ?? ""),
      type: String(r["Loại dữ liệu"] ?? "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: String(r["Kết quả mong đợi"] ?? "").trim(),
    }));
}

const TEST_CASES = await loadTestCases();

async function openFirstProductDetail(driver: WebDriver, page: BasePage): Promise<void> {
  await page.goto("/products");
  await ensureSeededBranchSelected(driver);
  // Chỉ mở món còn hàng: món hết hàng không có nút Thêm vào giỏ / Mua ngay
  const inStockOnly = await page.waitVisible(By.xpath('//aside//label[contains(normalize-space(), "Chỉ xem sản phẩm còn hàng")]'), 12_000);
  await page.scrollIntoView(inStockOnly);
  await inStockOnly.click();
  await driver.sleep(500);
  const firstLink = await page.waitVisible(By.css('main a[href^="/products/"]'), 12_000);
  await page.scrollIntoView(firstLink);
  await firstLink.click();
  await page.waitUrlIncludes("/products/", 10_000);
  await page.waitVisible(By.css("h1"), 10_000);
}

describe(`CSM Storefront (Home, Products, Deals, Explore, 404) — ${TEST_CASES.length} TCs`, () => {
  let driver: WebDriver;
  let page: BasePage;

  before(async () => {
    driver = await createChromeDriver();
    page = new BasePage(driver);
  });

  after(async () => {
    if (driver) await driver.quit();
  });

  for (const tc of TEST_CASES) {
    it(`${tc.id} [${tc.type}] - ${tc.name}`, async () => {
      try {
        await dismissBlockingOverlays(driver);
        switch (tc.action) {
          case "HOME_LOAD": {
            await page.goto("/");
            await page.waitVisible(By.css("header"), 10_000);
            await page.waitVisible(By.css("footer"), 10_000);
            const body = await page.getBodyText();
            assert.ok(body.length > 100, "Trang chủ phải hiển thị nội dung đầy đủ");
            break;
          }

          case "HEADER_SEARCH": {
            await page.goto("/");
            const searchInput = await page.waitVisible(
              By.css('header input[type="search"], header input[placeholder*="Tìm"]'),
              10_000
            );
            await clearAndType(searchInput, tc.input);
            await searchInput.sendKeys(Key.ENTER);
            await page.waitUrlIncludes("/products", 10_000);
            const url = decodeURIComponent(await page.getCurrentUrl());
            assert.ok(url.includes("q="), `URL phải chứa tham số tìm kiếm q=, hiện tại: ${url}`);
            break;
          }

          case "PRODUCTS_LOAD": {
            await page.goto("/products");
            const h1 = await page.waitVisible(By.css("main h1"), 10_000);
            assert.ok((await h1.getText()).includes("Tất cả sản phẩm"));
            const cards = await driver.findElements(By.css('main a[href^="/products/"]'));
            assert.ok(cards.length > 0, "Trang /products phải hiển thị ít nhất 1 sản phẩm");
            break;
          }

          case "PRODUCTS_SEARCH_EMPTY": {
            await page.goto(`/products?q=${encodeURIComponent(tc.input)}`);
            await page.waitVisible(By.css("main h1"), 10_000);
            await driver.sleep(600);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("0 trên tổng số 0") || body.includes("Không tìm thấy") || body.includes("chưa có"),
              "Tìm kiếm từ khoá không tồn tại phải hiển thị 0 kết quả"
            );
            break;
          }

          case "PRODUCTS_FILTER_PRICE": {
            await page.goto("/products");
            await page.waitVisible(By.css("aside"), 10_000);
            const priceBtn = await page.waitVisible(
              By.xpath(`//aside//button[contains(normalize-space(), "${tc.input}")]`)
            );
            await page.scrollIntoView(priceBtn);
            await priceBtn.click();
            await driver.sleep(400);
            const body = await page.getBodyText();
            assert.ok(body.includes("Đang lọc:"), "Phải hiển thị dải badge Đang lọc sau khi chọn mức giá");
            break;
          }

          case "PRODUCTS_FILTER_CATEGORY": {
            await page.goto("/products");
            await page.waitVisible(By.css("aside ul li button"), 10_000);
            const catBtns = await driver.findElements(By.css("aside ul li button"));
            assert.ok(catBtns.length > 1, "Cần có ít nhất 1 danh mục con để kiểm thử lọc");
            // Nút đầu tiên thường là "Tất cả", chọn nút thứ 2
            await page.scrollIntoView(catBtns[1]);
            await catBtns[1].click();
            await driver.wait(
              async () => (await (await driver.findElement(By.css("main h1"))).getText()).trim() !== "Tất cả sản phẩm",
              5_000,
              "Tiêu đề H1 phải đổi theo danh mục đã chọn"
            );
            break;
          }

          case "PRODUCTS_SORT": {
            await page.goto("/products");
            const selectEl = await page.waitVisible(By.css("main select"), 10_000);
            for (const optVal of tc.input.split("|")) {
              await selectEl.findElement(By.css(`option[value="${optVal}"]`)).click();
              await driver.sleep(300);
              const current = await selectEl.getAttribute("value");
              assert.equal(current, optVal, `Sort dropdown phải chuyển sang ${optVal}`);
            }
            break;
          }

          case "PRODUCTS_VIEW_MODE": {
            await page.goto("/products");
            const listBtn = await page.waitVisible(By.css('button[aria-label="Chế độ hiển thị danh sách"]'));
            const gridBtn = await page.waitVisible(By.css('button[aria-label="Chế độ hiển thị dạng lưới"]'));
            await listBtn.click();
            await driver.sleep(250);
            assert.ok((await listBtn.getAttribute("class") ?? "").includes("text-primary"));
            await gridBtn.click();
            await driver.sleep(250);
            assert.ok((await gridBtn.getAttribute("class") ?? "").includes("text-primary"));
            break;
          }

          case "PRODUCTS_RESET_FILTERS": {
            await page.goto("/products?q=Tra");
            await page.waitVisible(By.css("main h1"), 10_000);
            const resetBtn = await page.waitVisible(
              By.xpath('//aside//button[contains(normalize-space(), "Xoá tất cả bộ lọc")]'),
              10_000
            );
            await page.scrollIntoView(resetBtn);
            await resetBtn.click();
            await driver.sleep(500);
            const h1 = await (await driver.findElement(By.css("main h1"))).getText();
            assert.ok(h1.includes("Tất cả sản phẩm"));
            break;
          }

          case "PRODUCT_DETAIL_OPEN": {
            await openFirstProductDetail(driver, page);
            const body = await page.getBodyText();
            assert.ok(body.includes("₫") || body.includes("đ"), "Trang chi tiết phải hiển thị giá sản phẩm");
            assert.ok(
              body.includes("Thêm vào giỏ") || body.includes("Hết hàng"),
              "Trang chi tiết phải hiển thị nút Thêm vào giỏ hoặc trạng thái Hết hàng"
            );
            break;
          }

          case "PRODUCT_DETAIL_QTY": {
            await openFirstProductDetail(driver, page);
            const plusBtns = await driver.findElements(
              By.xpath('//button[@aria-label="Tăng số lượng" or .//*[name()="svg" and contains(@class,"lucide-plus")]]')
            );
            if (plusBtns.length > 0) {
              await page.scrollIntoView(plusBtns[0]);
              await plusBtns[0].click();
              await driver.sleep(200);
            }
            const minusBtns = await driver.findElements(
              By.xpath('//button[@aria-label="Giảm số lượng" or .//*[name()="svg" and contains(@class,"lucide-minus")]]')
            );
            if (minusBtns.length > 0) {
              await minusBtns[0].click();
              await minusBtns[0].click();
              await driver.sleep(200);
            }
            assert.ok((await page.getCurrentUrl()).includes("/products/"));
            break;
          }

          case "PRODUCT_DETAIL_ADD_CART": {
            await openFirstProductDetail(driver, page);
            const addBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Thêm vào giỏ")]'),
              10_000
            );
            await page.scrollIntoView(addBtn);
            await addBtn.click();
            await driver.sleep(600);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("Đã thêm") || body.includes("giỏ hàng"),
              "Phải hiển thị thông báo đã thêm sản phẩm vào giỏ hàng"
            );
            break;
          }

          case "DEALS_TABS": {
            await page.goto("/deals");
            await dismissBlockingOverlays(driver);
            await page.waitVisible(By.xpath('//button[contains(normalize-space(), "Flash Sale")]'), 10_000);
            await page.click(By.xpath('//button[contains(normalize-space(), "Combo Tiết Kiệm")]'));
            await page.waitUrlIncludes("tab=combo", 8_000);
            assert.ok((await page.getCurrentUrl()).includes("tab=combo"));
            break;
          }

          case "COMBOS_REDIRECT": {
            await page.goto("/combos");
            await page.waitUrlIncludes("tab=combo", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/deals?tab=combo"));
            break;
          }

          case "EXPLORE_FILTERS": {
            await page.goto("/explore");
            await page.waitVisible(By.css("h1"), 10_000);
            const [mood, budget] = tc.input.split("|");
            const moodBtn = await page.waitVisible(
              By.xpath(`//button[contains(normalize-space(), "${mood}")]`),
              8_000
            );
            await moodBtn.click();
            const budgetBtn = await page.waitVisible(
              By.xpath(`//button[contains(normalize-space(), "${budget}")]`),
              8_000
            );
            await budgetBtn.click();
            await driver.sleep(300);
            const body = await page.getBodyText();
            assert.ok(body.includes("Hôm Nay Bạn Muốn Ăn Gì?"));
            break;
          }

          case "NOT_FOUND_404": {
            await page.goto(tc.route);
            const h1 = await page.waitVisible(By.css("h1"), 10_000);
            assert.ok((await h1.getText()).includes("Không tìm thấy trang"));
            await page.click(By.css('a[href="/"]'));
            await driver.sleep(500);
            assert.ok(!(await page.getCurrentUrl()).includes("khong-ton-tai"));
            break;
          }

          case "PRODUCT_NOT_FOUND": {
            await page.goto(tc.route);
            await driver.sleep(1500);
            const body = await page.getBodyText();
            assert.ok(
              body.includes("Không tìm thấy") || body.includes("không tồn tại") || body.includes("Thử lại"),
              "Trang ID sản phẩm không tồn tại phải hiển thị thông báo lỗi/không tìm thấy"
            );
            break;
          }

          case "PRODUCT_DETAIL_BUY_NOW": {
            await openFirstProductDetail(driver, page);
            const buyBtn = await page.waitVisible(
              By.xpath('//button[contains(normalize-space(), "Mua ngay")]'),
              10_000
            );
            await page.scrollIntoView(buyBtn);
            await buyBtn.click();
            await page.waitUrlIncludes("/checkout", 10_000);
            assert.ok((await page.getCurrentUrl()).includes("/checkout"));
            break;
          }

          default:
            assert.fail(`Action chưa được hỗ trợ: ${tc.action}`);
        }
      } catch (err) {
        await captureFailureScreenshot(driver, `storefront_${tc.id}`);
        throw err;
      }
    });
  }
});
