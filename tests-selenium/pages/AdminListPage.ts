import assert from "node:assert/strict";
import { By } from "selenium-webdriver";
import { BasePage } from "./BasePage";

/**
 * Page Object dùng chung cho các trang danh sách quản trị (Admin Overview Lists):
 * Tab trạng thái, ô tìm kiếm, nút đặt lại bộ lọc, phân trang và menu thao tác (...).
 */
export class AdminListPage extends BasePage {
  async waitLoaded(headingText: string): Promise<void> {
    await this.waitVisible(
      By.xpath(`//h1[contains(normalize-space(.), "${headingText}")]`)
    );
    await this.waitNoSkeleton("table .animate-pulse");
  }

  async selectTab(tablistAriaLabel: string, tabLabel: string): Promise<void> {
    const tab = await this.waitVisible(
      By.xpath(
        `//*[@role="tablist" and @aria-label="${tablistAriaLabel}"]//button[@role="tab" and normalize-space(.)="${tabLabel}"]`
      )
    );
    await tab.click();
    assert.equal(
      await tab.getAttribute("aria-selected"),
      "true",
      `Tab "${tabLabel}" phải ở trạng thái active`
    );
  }

  async openFirstRowMenu(): Promise<boolean> {
    const menuBtns = await this.driver.findElements(
      By.css('table tbody button[aria-haspopup="menu"]')
    );
    if (menuBtns.length === 0) return false;
    await menuBtns[0].click();
    return true;
  }

  async clickMenuItem(labelContains: string): Promise<void> {
    if (labelContains === "Xóa" || labelContains === "Xoá") {
      await this.click(
        By.xpath(
          `//*[@role="menuitem" and (contains(normalize-space(.), "Xóa") or contains(normalize-space(.), "Xoá"))]`
        )
      );
      return;
    }
    await this.click(
      By.xpath(
        `//*[@role="menuitem" and contains(normalize-space(.), "${labelContains}")]`
      )
    );
  }

  async search(keyword: string): Promise<void> {
    const locator = By.css('input[placeholder*="Tìm" i], input[type="search"]');
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const input = await this.waitVisible(locator);
        await this.scrollIntoView(input);
        await this.replaceInput(locator, keyword);
        await this.driver.sleep(450);
        return;
      } catch (err) {
        if (attempt === 1) throw err;
        await this.driver.sleep(300);
      }
    }
  }

  async getRowCount(): Promise<number> {
    const rows = await this.driver.findElements(By.css("table tbody tr"));
    return rows.length;
  }

  async openRowAction(rowIndex: number, labelContains: string): Promise<void> {
    const menuBtns = await this.driver.findElements(
      By.css('table tbody button[aria-haspopup="menu"]')
    );
    assert.ok(
      menuBtns.length > rowIndex,
      `Không tìm thấy nút thao tác (...) cho dòng ${rowIndex}`
    );
    await this.scrollIntoView(menuBtns[rowIndex]);
    await menuBtns[rowIndex].click();
    await this.clickMenuItem(labelContains);
  }
}
