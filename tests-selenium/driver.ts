import fs from "node:fs";
import path from "node:path";
import { Builder, By, until, WebDriver, WebElement } from "selenium-webdriver";
import chrome from "selenium-webdriver/chrome";
import { SELENIUM_CONFIG } from "./config";

/**
 * Khởi tạo Chrome WebDriver dùng Selenium Manager tích hợp sẵn của Selenium 4
 * (tự động tải ChromeDriver khớp với phiên bản Chrome trên máy).
 */
export async function createChromeDriver(): Promise<WebDriver> {
  const options = new chrome.Options();
  options.addArguments("--window-size=1366,900");
  options.addArguments("--disable-gpu");
  options.addArguments("--no-sandbox");
  options.addArguments("--disable-dev-shm-usage");

  if (SELENIUM_CONFIG.headless) {
    options.addArguments("--headless=new");
  }

  const driver = await new Builder()
    .forBrowser("chrome")
    .setChromeOptions(options)
    .build();

  await driver.manage().setTimeouts({
    implicit: 0,
    pageLoad: 30_000,
    script: 30_000,
  });

  return driver;
}

export async function openPath(driver: WebDriver, routePath: string): Promise<void> {
  const normalized = routePath.startsWith("/") ? routePath : `/${routePath}`;
  await driver.get(`${SELENIUM_CONFIG.baseUrl}${normalized}`);
}

export async function waitForVisible(
  driver: WebDriver,
  locator: By,
  timeout = SELENIUM_CONFIG.timeoutMs
): Promise<WebElement> {
  // Tìm lại phần tử ở mỗi nhịp: React có thể vẽ lại trang giữa lúc tìm và lúc kiểm tra hiển thị
  const el = await driver.wait(
    async () => {
      try {
        for (const found of await driver.findElements(locator)) {
          if (await found.isDisplayed()) return found;
        }
        return false;
      } catch (err: unknown) {
        if (isTransientLookupError(err)) return false;
        throw err;
      }
    },
    timeout,
    `Chờ phần tử hiển thị: ${locator.toString()}`
  );
  return el as WebElement;
}

function isTransientLookupError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : "";
  return name === "NoSuchElementError" || name === "StaleElementReferenceError";
}

/** Bấm một phần tử, tự tìm lại khi trang vừa vẽ lại làm tham chiếu cũ hết hiệu lực. */
export async function clickVisible(
  driver: WebDriver,
  locator: By,
  timeout = SELENIUM_CONFIG.timeoutMs
): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    const el = await waitForVisible(driver, locator, timeout);
    try {
      await el.click();
      return;
    } catch (err: unknown) {
      if (attempt >= 2 || !isTransientLookupError(err)) throw err;
    }
  }
}

export async function waitForUrlIncludes(
  driver: WebDriver,
  fragment: string,
  timeout = SELENIUM_CONFIG.timeoutMs
): Promise<void> {
  await driver.wait(until.urlContains(fragment), timeout);
}

export async function waitForBodyText(
  driver: WebDriver,
  expectedText: string,
  timeout = SELENIUM_CONFIG.timeoutMs
): Promise<void> {
  await driver.wait(async () => {
    const body = await driver.findElement(By.tagName("body")).getText();
    return body.includes(expectedText);
  }, timeout, `Không thấy nội dung "${expectedText}" trên trang sau ${timeout}ms`);
}

/** Popup khuyến mãi trang chủ hiện trễ hơn 1 giây: chờ nó xuất hiện (nếu có) rồi đóng, tránh bị nó cắt ngang thao tác. */
export async function settlePromoPopup(driver: WebDriver): Promise<void> {
  const popup = By.css('[data-testid="promo-popup"]');
  await driver.wait(async () => (await driver.findElements(popup)).length > 0, 2_500).catch(() => undefined);
  await dismissBlockingOverlays(driver);
}

export async function dismissBlockingOverlays(driver: WebDriver): Promise<void> {
  try {
    // 1. Modal Chọn chi nhánh mua hàng: chọn "CSM Bến Nghé - Quận 1" (có tồn kho seed) rồi bấm Xác nhận
    const branchHeadings = await driver.findElements(
      By.xpath('//h2[contains(normalize-space(), "Chọn chi nhánh mua hàng")]')
    );
    if (branchHeadings.length > 0 && (await branchHeadings[0].isDisplayed())) {
      const q1Els = await driver.findElements(
        By.xpath('//span[contains(normalize-space(), "CSM Bến Nghé") or contains(normalize-space(), "Quận 1")]')
      );
      if (q1Els.length > 0) {
        await driver.executeScript("arguments[0].click();", q1Els[0]);
        await driver.sleep(250);
      }
      const confirmBtns = await driver.findElements(
        By.xpath('//button[contains(normalize-space(), "Xác nhận")]')
      );
      if (confirmBtns.length > 0) {
        await driver.executeScript("arguments[0].click();", confirmBtns[0]);
        await driver.sleep(400);
      }
    }

    // 2. Promo popup overlay (chờ animation exit của Framer Motion)
    const promoCloses = await driver.findElements(
      By.css('[data-testid="promo-popup"] button[aria-label="Đóng"]')
    );
    for (const btn of promoCloses) {
      if (await btn.isDisplayed()) {
        await btn.click();
        await driver.sleep(350);
      }
    }

    // 3. Bất kỳ nút Đóng nào khác của modal fixed
    const otherCloses = await driver.findElements(
      By.css('button[aria-label="Đóng"]')
    );
    for (const btn of otherCloses) {
      if (await btn.isDisplayed()) {
        await btn.click();
        await driver.sleep(300);
      }
    }
  } catch {
    // ignore overlay dismissal error
  }
}

export async function ensureSeededBranchSelected(driver: WebDriver): Promise<void> {
  await dismissBlockingOverlays(driver);
  try {
    const needsReload = await driver.executeScript(`
      try {
        const raw = localStorage.getItem("csm-branch-storage");
        if (raw && raw.includes('"id":"br-01"')) return false;
        const payload = {
          state: {
            selectedBranch: {
              id: "br-01",
              name: "CSM Bến Nghé - Quận 1",
              address: "123 Lê Lợi, Phường Bến Nghé, Quận 1, TP.HCM",
              phone: "028.3822.0001",
              latitude: 10.77196,
              longitude: 106.70014,
              is_active: true
            }
          },
          version: 0
        };
        localStorage.setItem("csm-branch-storage", JSON.stringify(payload));
        return true;
      } catch {
        return false;
      }
    `);
    if (needsReload) {
      await driver.navigate().refresh();
      await driver.sleep(600);
      await dismissBlockingOverlays(driver);
    }
  } catch {
    // ignore
  }
}

/**
 * Truy vấn API tồn kho của chi nhánh seed br-01 để lấy ID sản phẩm chắc chắn còn hàng (>= minQty),
 * tránh bị kẹt bởi các sản phẩm test mới tạo chưa nhập kho ở đầu danh sách /products.
 */
export async function getInStockProductIdForBr01(minQty = 5): Promise<string | null> {
  try {
    const apiBase = process.env.SELENIUM_API_URL || "http://localhost:8000/api/v1";
    const res = await fetch(`${apiBase}/inventory/branch/br-01`);
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      product_id?: string;
      quantity?: number;
      reserved_quantity?: number;
    }>;
    const found = rows.find(
      (r) => r.product_id && Number(r.quantity || 0) - Number(r.reserved_quantity || 0) >= minQty
    );
    return found?.product_id || null;
  } catch {
    return null;
  }
}

export async function clearAndType(el: WebElement, value: string): Promise<void> {
  const driver = el.getDriver();
  try {
    await el.click();
  } catch (err: unknown) {
    const name = err instanceof Error ? err.name : "";
    if (name === "ElementClickInterceptedError") {
      await dismissBlockingOverlays(driver);
      await driver.executeScript(
        'arguments[0].scrollIntoView({ behavior: "instant", block: "center" });',
        el
      );
      await el.click();
    } else {
      throw err;
    }
  }
  await el.clear();
  // ChromeDriver sendKeys không hỗ trợ ký tự ngoài BMP (như emoji 📱), \n submit sớm và \t nhảy sang ô khác
  const needsJsInput = /[\uD800-\uDFFF\r\n\t]/.test(value);
  if (needsJsInput) {
    await driver.executeScript(
      `
        const input = arguments[0];
        const nextVal = arguments[1];
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        if (setter) {
          setter.call(input, nextVal);
        } else {
          input.value = nextVal;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      `,
      el,
      value
    );
    return;
  }
  await el.sendKeys(value);
}

export async function loginViaUi(
  driver: WebDriver,
  email: string,
  password: string
): Promise<void> {
  await openPath(driver, "/login");
  const emailInput = await waitForVisible(driver, By.css('#login-email, input[type="email"]'));
  const passInput = await waitForVisible(driver, By.css('#login-password, input[type="password"]'));
  await clearAndType(emailInput, email);
  await clearAndType(passInput, password);

  const submitBtn = await waitForVisible(driver, By.css('button[type="submit"]'));
  await submitBtn.click();
}

/** Chụp ảnh màn hình khi test lỗi để dễ đối chiếu */
export async function captureFailureScreenshot(
  driver: WebDriver,
  testName: string
): Promise<string | null> {
  try {
    const dir = path.resolve(process.cwd(), "logs", "selenium-screenshots");
    fs.mkdirSync(dir, { recursive: true });
    const safeName = testName.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60);
    const filePath = path.join(dir, `${Date.now()}_${safeName}.png`);
    const pngBase64 = await driver.takeScreenshot();
    fs.writeFileSync(filePath, pngBase64, "base64");
    return filePath;
  } catch {
    return null;
  }
}

export interface SelectDateTimeOptions {
  fieldId?: string;
  triggerLocator?: By;
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
  hour: number;  // 0-23
  minute: number;// 0-59
}

export function computeRelativeDate(
  monthsDelta: number,
  day: number
): { year: number; month: number; day: number } {
  const base = new Date();
  const target = new Date(base.getFullYear(), base.getMonth() + monthsDelta, 1);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return {
    year: target.getFullYear(),
    month: target.getMonth() + 1,
    day: Math.min(Math.max(1, day), maxDay),
  };
}

export function parseScheduleFromExcel(rule: string): {
  monthsDelta?: number;
  startHour?: number;
  startMinute?: number;
  endHour?: number;
  endMinute?: number;
} | null {
  const raw = String(rule || "").trim();
  if (!raw) return null;
  const times = Array.from(raw.matchAll(/(\d{1,2}):(\d{2})/g));
  const monthMatch = /\+(\d+)\s*tháng/i.exec(raw);
  return {
    monthsDelta: monthMatch ? Number(monthMatch[1]) : undefined,
    startHour: times[0] ? Number(times[0][1]) : undefined,
    startMinute: times[0] ? Number(times[0][2]) : undefined,
    endHour: times[1] ? Number(times[1][1]) : undefined,
    endMinute: times[1] ? Number(times[1][2]) : undefined,
  };
}

/** Tương tác với component DateTimePicker đang có của CSM-FE */
export async function selectDateTime(
  driver: WebDriver,
  opts: SelectDateTimeOptions
): Promise<void> {
  const triggerBy = opts.triggerLocator ?? By.id(opts.fieldId || "");
  const trigger = await waitForVisible(driver, triggerBy);
  await driver.executeScript(
    'arguments[0].scrollIntoView({ behavior: "instant", block: "center" });',
    trigger
  );
  await trigger.click();

  const popover = await waitForVisible(driver, By.css("div.shadow-modal"));

  // Điều hướng đúng Tháng / Năm
  for (let guard = 0; guard < 36; guard += 1) {
    const headerBtn = await popover.findElement(
      By.css('button[title="Chọn tháng"], button[title="Chọn năm"]')
    );
    const label = (await headerBtn.getText()).trim();
    const m = /Tháng\s+(\d+),\s*(\d{4})/.exec(label);
    if (!m) break;
    const curMonth = Number(m[1]);
    const curYear = Number(m[2]);
    const diff = (opts.year - curYear) * 12 + (opts.month - curMonth);
    if (diff === 0) break;
    const navBtn = await popover.findElement(
      By.css(diff > 0 ? 'button[aria-label="Tháng sau"]' : 'button[aria-label="Tháng trước"]')
    );
    await navBtn.click();
    await driver.sleep(100);
  }

  // Chọn ngày trong tháng hiện tại
  const dayBtn = await popover.findElement(
    By.xpath(
      `.//button[normalize-space(.)="${opts.day}" and not(contains(@class,"text-muted/60")) and not(@disabled)]`
    )
  );
  await dayBtn.click();

  // Chọn Giờ & Phút
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const hourBtn = await popover.findElement(
    By.xpath(`.//div[normalize-space(.)="Giờ"]/following-sibling::div//button[normalize-space(.)="${pad2(opts.hour)}"]`)
  );
  await driver.executeScript("arguments[0].scrollIntoView({ block: 'nearest' });", hourBtn);
  await hourBtn.click();

  const minBtn = await popover.findElement(
    By.xpath(`.//div[normalize-space(.)="Phút"]/following-sibling::div//button[normalize-space(.)="${pad2(opts.minute)}"]`)
  );
  await driver.executeScript("arguments[0].scrollIntoView({ block: 'nearest' });", minBtn);
  await minBtn.click();

  const doneBtn = await popover.findElement(By.xpath('.//button[normalize-space(.)="Xong"]'));
  await doneBtn.click();
  await driver.sleep(150);
}
