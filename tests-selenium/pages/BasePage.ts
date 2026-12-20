import assert from "node:assert/strict";
import { By, Key, WebDriver, WebElement } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../config";
import { clearAndType, dismissBlockingOverlays, openPath, waitForBodyText, waitForVisible } from "../driver";

/**
 * Page Object cơ sở dùng chung cho toàn bộ các trang (POM).
 * Cung cấp Explicit Wait, thao tác form an toàn, FilterSelect, ProductSearchSelect và kiểm tra URL.
 */
export class BasePage {
  protected readonly driver: WebDriver;

  constructor(driver: WebDriver) {
    this.driver = driver;
  }

  async open(routePath: string): Promise<void> {
    await openPath(this.driver, routePath);
  }

  async goto(routePath: string): Promise<void> {
    await this.open(routePath);
  }

  async scrollIntoView(el: WebElement): Promise<void> {
    await this.driver.executeScript(
      'arguments[0].scrollIntoView({ behavior: "instant", block: "center" });',
      el
    );
  }

  async resetSession(): Promise<void> {
    await this.driver.manage().deleteAllCookies();
    await this.driver.executeScript(`
      try { window.localStorage.clear(); } catch {}
      try { window.sessionStorage.clear(); } catch {}
    `);
  }

  async waitVisible(
    locator: By,
    timeout = SELENIUM_CONFIG.timeoutMs
  ): Promise<WebElement> {
    return waitForVisible(this.driver, locator, timeout);
  }

  async waitNoSkeleton(
    selector = "table .animate-pulse:not(span)",
    timeout = SELENIUM_CONFIG.timeoutMs
  ): Promise<void> {
    await this.driver.wait(async () => {
      const skeletons = await this.driver.findElements(By.css(selector));
      return skeletons.length === 0;
    }, timeout, `Vẫn còn skeleton "${selector}" sau ${timeout}ms`);
  }

  async waitUrlIncludes(
    fragment: string,
    messageOrTimeout?: string | number,
    timeout = SELENIUM_CONFIG.timeoutMs
  ): Promise<void> {
    const ms = typeof messageOrTimeout === "number" ? messageOrTimeout : timeout;
    const msg =
      typeof messageOrTimeout === "string"
        ? messageOrTimeout
        : `URL không chứa "${fragment}" sau ${ms}ms`;
    await this.driver.wait(async () => {
      return (await this.driver.getCurrentUrl()).includes(fragment);
    }, ms, msg);
  }

  async waitUrlExcludes(
    fragment: string,
    message?: string,
    timeout = SELENIUM_CONFIG.timeoutMs
  ): Promise<void> {
    await this.driver.wait(async () => {
      return !(await this.driver.getCurrentUrl()).includes(fragment);
    }, timeout, message || `URL vẫn còn chứa "${fragment}" sau ${timeout}ms`);
  }

  async getCurrentUrl(): Promise<string> {
    return this.driver.getCurrentUrl();
  }

  async getBodyText(): Promise<string> {
    return this.driver.findElement(By.tagName("body")).getText();
  }

  async waitBodyContains(
    expectedText: string,
    timeout = SELENIUM_CONFIG.timeoutMs
  ): Promise<void> {
    await waitForBodyText(this.driver, expectedText, timeout);
  }

  /** Bấm một phần tử; thử lại khi bị lớp phủ che, đang chạy hiệu ứng hoặc trang vừa vẽ lại. */
  async click(locator: By, timeout = SELENIUM_CONFIG.timeoutMs): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      const el = await this.waitVisible(locator, timeout);
      try {
        await el.click();
        return;
      } catch (err: unknown) {
        const name = err instanceof Error ? err.name : "";
        if (attempt >= 3) throw err;
        if (name === "ElementClickInterceptedError") {
          await dismissBlockingOverlays(this.driver);
          await this.scrollIntoView(el).catch(() => undefined);
        } else if (name !== "StaleElementReferenceError" && name !== "ElementNotInteractableError") {
          throw err;
        }
        await this.driver.sleep(250);
      }
    }
  }

  async fill(locator: By, value: string): Promise<void> {
    const el = await this.waitVisible(locator);
    await clearAndType(el, value);
  }

  async replaceInput(locator: By, value: string): Promise<void> {
    const el = await this.waitVisible(locator);
    await el.click();
    await el.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
    if (value) {
      await clearAndType(el, value);
    }
  }

  async selectFilterOption(
    triggerAriaLabel: string,
    optionTextContains: string
  ): Promise<void> {
    const trigger = await this.waitVisible(
      By.css(`button[aria-label="${triggerAriaLabel}"]`)
    );
    await trigger.click();
    const opt = await this.waitVisible(
      By.xpath(
        `//*[@role="option" and contains(normalize-space(.), "${optionTextContains}")]`
      )
    );
    await opt.click();
  }

  async selectSearchOption(
    fieldAttr: string,
    searchText: string
  ): Promise<boolean> {
    const trigger = await this.waitVisible(
      By.css(`[data-field="${fieldAttr}"] button[aria-haspopup="listbox"]`)
    );
    await trigger.click();
    const searchInput = await this.waitVisible(
      By.css(`[data-field="${fieldAttr}"] input`)
    );
    await clearAndType(searchInput, searchText);
    const options = await this.driver.findElements(
      By.css(`[data-field="${fieldAttr}"] [role="listbox"] [role="option"]`)
    );
    if (options.length === 0) return false;
    await options[0].click();
    return true;
  }

  async assertBodyContains(expectedText: string, msg?: string): Promise<void> {
    const body = await this.getBodyText();
    assert.ok(
      body.includes(expectedText),
      msg || `Không tìm thấy nội dung "${expectedText}" trên trang`
    );
  }

  async confirmDialogAction(confirmLabels: string[] = ["Xác nhận"]): Promise<void> {
    const cond = confirmLabels
      .map((l) => `normalize-space(.)="${l}"`)
      .join(" or ");
    const btn = await this.waitVisible(
      By.xpath(`//*[@role="dialog" or @role="alertdialog"]//button[${cond}]`)
    );
    await btn.click();
  }

  async cancelDialogAction(): Promise<void> {
    const btn = await this.waitVisible(
      By.xpath(
        '//button[normalize-space(.)="Huỷ" or normalize-space(.)="Hủy" or normalize-space(.)="Hủy bỏ" or normalize-space(.)="Quay lại" or normalize-space(.)="Ở lại" or normalize-space(.)="Đóng"]'
      )
    );
    await btn.click();
  }
}
