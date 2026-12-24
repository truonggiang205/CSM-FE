import type { VoucherItem, VoucherOrderItem } from "../api/discountApi";

type VoucherScopeInfo = Pick<VoucherItem, "scope" | "scope_targets">;
type VoucherWindowInfo = Pick<VoucherItem, "daily_start_time" | "daily_end_time">;

const DAY_MINUTES = 24 * 60;

const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/** "Toàn đơn hàng", "Sản phẩm: Coca-Cola, Pepsi" hoặc "Nhóm: Đồ uống và 2 mục khác" */
export function formatVoucherScope(v: VoucherScopeInfo, maxNames = 2): string {
  if (!v.scope || v.scope === "ALL") return "Toàn đơn hàng";
  const names = (v.scope_targets || []).map((t) => t.name);
  const rest = names.length - maxNames;
  return `${v.scope === "PRODUCT" ? "Sản phẩm" : "Nhóm"}: ${names.slice(0, maxNames).join(", ")}${
    rest > 0 ? ` và ${rest} mục khác` : ""
  }`;
}

/** "14:00 – 16:00 mỗi ngày", hoặc null khi áp dụng cả ngày */
export function formatDailyWindow(v: VoucherWindowInfo): string | null {
  if (!v.daily_start_time || !v.daily_end_time) return null;
  const overnight = v.daily_end_time < v.daily_start_time;
  return `${v.daily_start_time} – ${v.daily_end_time}${overnight ? " hôm sau" : ""} mỗi ngày`;
}

/** Cùng quy tắc với server: giờ Việt Nam, tính cả phút bắt đầu, không tính phút kết thúc, có hỗ trợ qua đêm */
export function isWithinDailyWindow(v: VoucherWindowInfo, nowMs: number = Date.now()): boolean {
  if (!v.daily_start_time || !v.daily_end_time) return true;
  const start = toMinutes(v.daily_start_time);
  const length = (toMinutes(v.daily_end_time) - start + DAY_MINUTES) % DAY_MINUTES;
  const minuteOfDay = (nowMs / 60_000 + 7 * 60) % DAY_MINUTES;
  return (minuteOfDay - start + DAY_MINUTES) % DAY_MINUTES < length;
}

/** Giỏ hàng có món thuộc phạm vi áp dụng của voucher hay không (combo không tính) */
export function hasEligibleItem(v: VoucherScopeInfo, items: VoucherOrderItem[]): boolean {
  if (!v.scope || v.scope === "ALL") return true;
  const ids = new Set((v.scope_targets || []).map((t) => t.id));
  return items.some((i) => ids.has((v.scope === "PRODUCT" ? i.productId : i.categoryId) || ""));
}
