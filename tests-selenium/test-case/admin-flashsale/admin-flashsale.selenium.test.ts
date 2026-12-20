import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { By, Key, WebDriver } from "selenium-webdriver";
import { SELENIUM_CONFIG } from "../../config";
import {
  captureFailureScreenshot,
  clearAndType,
  computeRelativeDate,
  createChromeDriver,
  openPath,
  parseScheduleFromExcel,
  selectDateTime,
  waitForVisible,
} from "../../driver";
import { readExcelObjects } from "../../excelReader";

interface AdminFlashSaleTestCase {
  id: string;
  name: string;
  operation: string;
  email: string;
  campaignName: string;
  scheduleRule: string;
  productName: string;
  discountPercent: string;
  quantityLimit: string;
  maxPerUser: string;
  dataType: "Valid" | "Invalid";
  expected: string;
}

const SEED_PASSWORD =
  SELENIUM_CONFIG.adminPassword || "CsmDemo@7974bbdda2b770e44cff2dc5";
const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const EXCEL_PATH = path.resolve(CURRENT_DIR, "TestCase_AdminFlashSale.xlsx");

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

async function waitForFlashSaleListLoaded(driver: WebDriver): Promise<void> {
  await waitForVisible(
    driver,
    By.xpath('//h1[contains(normalize-space(.), "Quản lý giờ vàng")]')
  );
  await driver.wait(async () => {
    const skeletons = await driver.findElements(By.css("table .animate-pulse"));
    return skeletons.length === 0;
  }, SELENIUM_CONFIG.timeoutMs, "Danh sách Giờ vàng tải quá thời gian chờ");
}

async function selectFlashSaleProduct(
  driver: WebDriver,
  productName: string
): Promise<boolean> {
  const trigger = await waitForVisible(
    driver,
    By.css('[data-field="item.0.product"] button[aria-haspopup="listbox"]')
  );
  await trigger.click();

  const searchInput = await waitForVisible(
    driver,
    By.css('[data-field="item.0.product"] input')
  );
  await clearAndType(searchInput, productName);

  const options = await driver.findElements(
    By.css('[data-field="item.0.product"] [role="listbox"] [role="option"]')
  );
  if (options.length === 0) return false;
  await options[0].click();
  return true;
}

async function findFlashSaleRowMenuOnList(
  driver: WebDriver,
  campaignName: string
): Promise<void> {
  await openPath(driver, "/admin/flash-sales");
  await waitForFlashSaleListLoaded(driver);
  const searchInput = await waitForVisible(
    driver,
    By.css('input[aria-label="Tìm ca giờ vàng"]')
  );
  await clearAndType(searchInput, campaignName);
  await driver.sleep(600);
  await driver.wait(async () => {
    const btns = await driver.findElements(By.css('table tbody tr button[aria-haspopup="menu"]'));
    return btns.length > 0;
  }, SELENIUM_CONFIG.timeoutMs, `Không tìm thấy ca Giờ Vàng "${campaignName}" trên bảng`);
  const menuBtn = await waitForVisible(
    driver,
    By.css('table tbody tr button[aria-haspopup="menu"]')
  );
  await menuBtn.click();
}

async function loadTestCases(): Promise<AdminFlashSaleTestCase[]> {
  const rows = await readExcelObjects(EXCEL_PATH);
  return rows
    .filter((row) => (row["Mã TC"] || "").trim())
    .map((row) => ({
      id: (row["Mã TC"] || "").trim(),
      name: (row["Tên Test Case"] || row["Mã TC"] || "").trim(),
      operation: (row["Thao tác"] || "Thêm mới").trim(),
      email: (row["Tài khoản"] || "admin@csm.vn").trim(),
      campaignName: row["Tên chiến dịch"] || "",
      scheduleRule: (row["Khung giờ (Bắt đầu → Kết thúc)"] || "").trim(),
      productName: (row["Sản phẩm ưu đãi"] || "").trim(),
      discountPercent: (row["Mức giảm (%)"] || "").trim(),
      quantityLimit: (row["Số suất mở bán"] || "").trim(),
      maxPerUser: (row["Tối đa / khách"] || "").trim(),
      dataType:
        (row["Loại dữ liệu"] || "").trim() === "Valid" ? "Valid" : "Invalid",
      expected: (row["Kết quả mong đợi"] || "").trim(),
    }));
}

const testCases = await loadTestCases();

describe("Quản lý Giờ Vàng - Thêm / Xem / Sửa / Xóa (Data-Driven từ TestCase_AdminFlashSale.xlsx)", () => {
  let driver: WebDriver;
  let currentLoggedEmail = "";
  let validCreateCounter = 0;
  let targetCampaignName = "Giờ Vàng Test Auto";
  const runMonthOffset = 18 + (Math.floor(Date.now() / 1000) % 24);
  let firstCreatedSlot: {
    year: number;
    month: number;
    day: number;
    startHour: number;
    startMinute: number;
    endHour: number;
    endMinute: number;
  } | null = null;

  async function ensureLoggedIn(email: string): Promise<void> {
    if (currentLoggedEmail !== email) {
      await loginAs(driver, email, SEED_PASSWORD);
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
            await openPath(driver, `/admin/flash-sales/${tc.campaignName || "khong-ton-tai-999"}`);
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Không tìm thấy ca Giờ Vàng")]')
            );
            return;
          }
          await findFlashSaleRowMenuOnList(driver, targetCampaignName);
          await (
            await waitForVisible(driver, By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Xem chi tiết")]'))
          ).click();
          await waitForVisible(
            driver,
            By.xpath('//h1[contains(normalize-space(.), "Chi Tiết Ca Giờ Vàng")]')
          );
          const nameInput = await waitForVisible(driver, By.id("campaignName"));
          assert.equal(await nameInput.isEnabled(), false, "Trang xem chi tiết phải khóa ô Tên chiến dịch");
          await waitForVisible(driver, By.xpath('//button[contains(normalize-space(.), "Chỉnh sửa")]'));
          return;
        }

        // --- CHỈNH SỬA ---
        if (tc.operation === "Chỉnh sửa") {
          await findFlashSaleRowMenuOnList(driver, targetCampaignName);
          await (
            await waitForVisible(driver, By.xpath('//*[@role="menuitem" and contains(normalize-space(.), "Chỉnh sửa")]'))
          ).click();
          await waitForVisible(
            driver,
            By.xpath('//h1[contains(normalize-space(.), "Chỉnh Sửa Ca Giờ Vàng")]')
          );
          // Chờ dữ liệu ca Giờ Vàng tải xong vào form để tránh StaleElementReferenceError khi React re-render
          await driver.wait(async () => {
            try {
              const els = await driver.findElements(By.id("campaignName"));
              if (els.length === 0) return false;
              const val = await els[0].getAttribute("value");
              return Boolean(val && val.trim().length > 0);
            } catch {
              return false;
            }
          }, SELENIUM_CONFIG.timeoutMs, "Form chỉnh sửa Giờ Vàng chưa nạp dữ liệu");
          await driver.sleep(500);

          const nameInput = await waitForVisible(driver, By.id("campaignName"));
          await nameInput.click();
          await nameInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);

          if (tc.dataType === "Invalid") {
            if (tc.campaignName) {
              const freshInput = await waitForVisible(driver, By.id("campaignName"));
              await clearAndType(freshInput, tc.campaignName);
            }
            await (await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Xác nhận"]'))).click();
            await waitForVisible(
              driver,
              By.xpath('//*[contains(normalize-space(.), "Vui lòng nhập tên chiến dịch") or contains(normalize-space(.), "tối đa 100 ký tự")]')
            );
            return;
          }

          const freshNameInput = await waitForVisible(driver, By.id("campaignName"));
          await clearAndType(freshNameInput, tc.campaignName);
          await (await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Xác nhận"]'))).click();
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Lưu thay đổi ca Giờ Vàng")]')
          );
          await (
            await waitForVisible(
              driver,
              By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[normalize-space(.)="Xác nhận"]')
            )
          ).click();
          await driver.wait(async () => {
            const url = await driver.getCurrentUrl();
            return url.includes("/admin/flash-sales") && !url.includes("/edit");
          }, SELENIUM_CONFIG.timeoutMs, "Không chuyển về /admin/flash-sales sau khi lưu chỉnh sửa");
          targetCampaignName = tc.campaignName;
          return;
        }

        // --- XÓA (HỦY / XÓA THẬT) ---
        if (tc.operation === "Xóa (Hủy)" || tc.operation === "Xóa") {
          const searchName = targetCampaignName || tc.campaignName;
          await findFlashSaleRowMenuOnList(driver, searchName);
          await (
            await waitForVisible(driver, By.xpath('//*[@role="menuitem" and (contains(normalize-space(.), "Xoá") or contains(normalize-space(.), "Xóa"))]'))
          ).click();

          if (tc.operation === "Xóa (Hủy)") {
            const cancelBtn = await waitForVisible(
              driver,
              By.xpath('//button[normalize-space(.)="Hủy" or normalize-space(.)="Hủy bỏ" or normalize-space(.)="Quay lại"]')
            );
            await cancelBtn.click();
            const tableText = await driver.findElement(By.css("table")).getText();
            assert.ok(tableText.includes(searchName), "Bấm Hủy bỏ nhưng ca Giờ Vàng không còn trong bảng");
            return;
          }

          const dialogInputs = await driver.findElements(
            By.css('[role="dialog"] input, [role="alertdialog"] input, .fixed input[type="text"]')
          );
          if (dialogInputs.length > 0 && (await dialogInputs[0].isDisplayed())) {
            const ph = (await dialogInputs[0].getAttribute("placeholder")) || searchName;
            await clearAndType(dialogInputs[0], ph.trim() || searchName);
          }
          const confirmDeleteBtn = await waitForVisible(
            driver,
            By.xpath('(//*[@role="dialog" or @role="alertdialog"] | //div[contains(@class,"fixed") and contains(@class,"inset-0")])//button[not(@disabled) and (contains(normalize-space(.), "Xác nhận xoá") or contains(normalize-space(.), "Xác nhận xóa") or contains(normalize-space(.), "Xoá") or contains(normalize-space(.), "Xóa") or normalize-space(.)="Xác nhận")]')
          );
          await confirmDeleteBtn.click();
          await driver.wait(async () => {
            const body = await driver.findElement(By.tagName("body")).getText();
            return body.includes("Đã xoá") || body.includes("Đã xóa") || !body.includes(searchName);
          }, SELENIUM_CONFIG.timeoutMs, "Không thấy xác nhận đã xóa ca Giờ Vàng");
          return;
        }

        // --- THÊM MỚI ---
        await openPath(driver, "/admin/flash-sales/new");

        if (!tc.email.startsWith("admin@")) {
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Quản trị viên") or contains(normalize-space(.), "Truy cập bị giới hạn")]')
          );
          return;
        }

        const nameInput = await waitForVisible(driver, By.id("campaignName"));
        if (tc.campaignName !== "") {
          await clearAndType(nameInput, tc.campaignName);
        }

        // Thiết lập ngày & giờ theo kịch bản DateTimePicker
        if (tc.scheduleRule === "DATE_PAST_DAY_DISABLED") {
          const trigger = await waitForVisible(driver, By.id("startDateTime"));
          await trigger.click();
          const prevMonthBtn = await waitForVisible(driver, By.css('button[aria-label="Tháng trước"]'));
          await prevMonthBtn.click();
          const day15 = await waitForVisible(
            driver,
            By.xpath('//div[contains(@class,"shadow-modal")]//button[normalize-space(.)="15"]')
          );
          assert.equal(await day15.isEnabled(), false, "Ngày quá khứ trong lịch Bắt đầu phải bị khóa (disabled)");
          return;
        }

        if (tc.scheduleRule === "DATE_END_DAY_DISABLED") {
          const target = computeRelativeDate(1, 20);
          await selectDateTime(driver, {
            fieldId: "startDateTime",
            year: target.year,
            month: target.month,
            day: target.day,
            hour: 11,
            minute: 0,
          });
          const endTrigger = await waitForVisible(driver, By.id("endDateTime"));
          await endTrigger.click();
          const day15 = await waitForVisible(
            driver,
            By.xpath('//div[contains(@class,"shadow-modal")]//button[normalize-space(.)="15" and not(contains(@class,"text-muted/60"))]')
          );
          assert.equal(await day15.isEnabled(), false, "Ngày trước ngày bắt đầu trong lịch Kết thúc phải bị khóa (disabled)");
          return;
        }

        if (tc.scheduleRule === "DATE_PAST_TIME_TODAY") {
          const today = new Date();
          await selectDateTime(driver, {
            fieldId: "startDateTime",
            year: today.getFullYear(),
            month: today.getMonth() + 1,
            day: today.getDate(),
            hour: 0,
            minute: 0,
          });
        } else if (tc.scheduleRule === "DATE_END_TIME_BEFORE_START") {
          const target = computeRelativeDate(1, 18);
          await selectDateTime(driver, {
            fieldId: "startDateTime",
            year: target.year,
            month: target.month,
            day: target.day,
            hour: 14,
            minute: 0,
          });
          await selectDateTime(driver, {
            fieldId: "endDateTime",
            year: target.year,
            month: target.month,
            day: target.day,
            hour: 11,
            minute: 0,
          });
        } else if (tc.scheduleRule === "DATE_CONFLICT") {
          const slot = firstCreatedSlot ?? {
            ...computeRelativeDate(1, 11),
            startHour: 11,
            startMinute: 0,
            endHour: 13,
            endMinute: 0,
          };
          await selectDateTime(driver, {
            fieldId: "startDateTime",
            year: slot.year,
            month: slot.month,
            day: slot.day,
            hour: slot.startHour,
            minute: slot.startMinute,
          });
          await selectDateTime(driver, {
            fieldId: "endDateTime",
            year: slot.year,
            month: slot.month,
            day: slot.day,
            hour: slot.endHour,
            minute: slot.endMinute,
          });
        } else if (tc.scheduleRule === "DATE_MULTI_DAY_VALID") {
          const parsed = parseScheduleFromExcel(tc.scheduleRule);
          const startD = computeRelativeDate(runMonthOffset + 1, 10);
          const endD = computeRelativeDate(runMonthOffset + 1, 11);
          await selectDateTime(driver, {
            fieldId: "startDateTime",
            year: startD.year,
            month: startD.month,
            day: startD.day,
            hour: parsed?.startHour ?? 11,
            minute: parsed?.startMinute ?? 0,
          });
          await selectDateTime(driver, {
            fieldId: "endDateTime",
            year: endD.year,
            month: endD.month,
            day: endD.day,
            hour: parsed?.endHour ?? 13,
            minute: parsed?.endMinute ?? 0,
          });
        } else {
          const parsed = parseScheduleFromExcel(tc.scheduleRule);
          const startHour = parsed?.startHour ?? 11;
          const startMinute = parsed?.startMinute ?? 0;
          const endHour = parsed?.endHour ?? 13;
          const endMinute = parsed?.endMinute ?? 0;
          const baseMonthDelta =
            tc.dataType === "Valid"
              ? runMonthOffset
              : (parsed?.monthsDelta ?? 1);

          validCreateCounter += 1;
          const dayNum = 1 + ((validCreateCounter * 2) % 24);
          const target = computeRelativeDate(baseMonthDelta, dayNum);

          await selectDateTime(driver, {
            fieldId: "startDateTime",
            year: target.year,
            month: target.month,
            day: target.day,
            hour: startHour,
            minute: startMinute,
          });
          await selectDateTime(driver, {
            fieldId: "endDateTime",
            year: target.year,
            month: target.month,
            day: target.day,
            hour: endHour,
            minute: endMinute,
          });

          if (tc.id === "TC_01") {
            firstCreatedSlot = {
              year: target.year,
              month: target.month,
              day: target.day,
              startHour,
              startMinute,
              endHour,
              endMinute,
            };
          }
        }

        // Bấm Tiếp tục sang Bước 2
        await (await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Tiếp tục"]'))).click();

        // Nếu lỗi ngay ở Bước 1 (tên hoặc ngày/khung giờ không hợp lệ)
        const stillOnStep1 = (await driver.findElements(By.id("campaignName"))).length > 0;
        if (stillOnStep1) {
          assert.equal(tc.dataType, "Invalid", `Case Valid bị kẹt lại Bước 1`);
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Vui lòng") or contains(normalize-space(.), "tối đa 100 ký tự") or contains(normalize-space(.), "quá khứ") or contains(normalize-space(.), "sau thời gian bắt đầu") or contains(normalize-space(.), "bị trùng với ca")]')
          );
          return;
        }

        // Bước 2: Sản phẩm ưu đãi
        if (tc.productName !== "(không thêm món)") {
          await (await waitForVisible(driver, By.xpath('//button[contains(normalize-space(.), "Thêm món")]'))).click();

          if (tc.productName) {
            const picked = await selectFlashSaleProduct(driver, tc.productName);
            assert.ok(picked, `Không tìm thấy sản phẩm "${tc.productName}"`);
          }

          const discountInput = await waitForVisible(
            driver,
            By.css('[data-field="item.0.discount"] input')
          );
          await discountInput.click();
          await discountInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
          if (tc.discountPercent !== "") {
            await discountInput.sendKeys(tc.discountPercent);
          }

          const qtyInput = await waitForVisible(
            driver,
            By.css('[data-field="item.0.quantity"] input')
          );
          await qtyInput.click();
          await qtyInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
          if (tc.quantityLimit !== "") {
            await qtyInput.sendKeys(tc.quantityLimit);
          }

          const maxUserInput = await waitForVisible(
            driver,
            By.css('[data-field="item.0.maxPerUser"] input')
          );
          await maxUserInput.click();
          await maxUserInput.sendKeys(Key.chord(Key.CONTROL, "a"), Key.BACK_SPACE);
          if (tc.maxPerUser !== "") {
            await maxUserInput.sendKeys(tc.maxPerUser);
          }
        }

        // Bấm Tiếp tục sang Bước 3
        await (await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Tiếp tục"]'))).click();

        if (tc.dataType === "Invalid") {
          await waitForVisible(
            driver,
            By.xpath('//*[contains(normalize-space(.), "Vui lòng") or contains(normalize-space(.), "vui lòng") or contains(normalize-space(.), "phải từ") or contains(normalize-space(.), "vượt quá") or contains(normalize-space(.), "không được lớn hơn")]')
          );
          return;
        }

        // Bước 3: Xem lại -> Xác nhận -> Popup Tạo ca Giờ Vàng mới -> Xác nhận
        await (await waitForVisible(driver, By.xpath('//button[normalize-space(.)="Xác nhận"]'))).click();
        await waitForVisible(
          driver,
          By.xpath('//*[contains(normalize-space(.), "Tạo ca Giờ Vàng mới")]')
        );
        await (
          await waitForVisible(
            driver,
            By.xpath('//*[@role="dialog" or @role="alertdialog"]//button[normalize-space(.)="Xác nhận"]')
          )
        ).click();

        await driver.wait(async () => {
          const url = await driver.getCurrentUrl();
          return url.includes("/admin/flash-sales") && !url.includes("/new");
        }, SELENIUM_CONFIG.timeoutMs, "Không chuyển về /admin/flash-sales sau khi tạo ca Giờ Vàng thành công");
      } catch (err) {
        await captureFailureScreenshot(driver, `admin_flashsale_${tc.id}`);
        throw err;
      }
    });
  }
});
