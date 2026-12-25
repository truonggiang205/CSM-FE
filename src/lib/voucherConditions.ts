import type { VoucherItem, VoucherKind, VoucherOrderItem } from "../api/discountApi";

type VoucherScopeInfo = Pick<VoucherItem, "scope" | "scope_targets" | "is_freeship">;
type VoucherWindowInfo = Pick<VoucherItem, "daily_start_time" | "daily_end_time">;

const DAY_MINUTES = 24 * 60;

const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

/** "Phí giao hàng", "Toàn đơn hàng", "Sản phẩm: Coca-Cola, Pepsi" hoặc "Nhóm: Đồ uống và 2 mục khác" */
export function formatVoucherScope(v: VoucherScopeInfo, maxNames = 2): string {
  if (v.is_freeship) return "Phí giao hàng";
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

/** Loại voucher quyết định mã nào dùng chung được với mã nào (cùng quy tắc với server) */
export function getVoucherKind(v: Pick<VoucherItem, "scope" | "is_freeship">): VoucherKind {
  if (v.is_freeship) return "FREESHIP";
  return !v.scope || v.scope === "ALL" ? "ORDER" : "ITEM";
}

/** Số mã tối đa mỗi loại trong một đơn (server kiểm tra lại đúng các mức này) */
export const VOUCHER_LIMITS: Record<VoucherKind, number> = { ITEM: 2, ORDER: 1, FREESHIP: 1 };
export const MAX_VOUCHERS_PER_ORDER = VOUCHER_LIMITS.ITEM + VOUCHER_LIMITS.ORDER + VOUCHER_LIMITS.FREESHIP;

export const VOUCHER_RULE_TEXT =
  `Mỗi đơn dùng tối đa ${MAX_VOUCHERS_PER_ORDER} mã: ${VOUCHER_LIMITS.ITEM} mã theo mặt hàng, ` +
  `${VOUCHER_LIMITS.ORDER} mã toàn đơn và ${VOUCHER_LIMITS.FREESHIP} mã freeship. ` +
  "Mỗi món chỉ được giảm bởi 1 mã theo mặt hàng.";

/** Các món lẻ trong giỏ được voucher theo sản phẩm / nhóm sản phẩm áp dụng (combo không tính) */
export function getEligibleItems(v: VoucherScopeInfo, items: VoucherOrderItem[]): VoucherOrderItem[] {
  if (!v.scope || v.scope === "ALL") return items;
  const ids = new Set((v.scope_targets || []).map((t) => t.id));
  return items.filter((i) => ids.has((v.scope === "PRODUCT" ? i.productId : i.categoryId) || ""));
}

export interface VoucherGroup {
  id: string;
  label: string;
}

/** Các mục để lọc và chia voucher: nhóm hàng (một mã có thể thuộc nhiều nhóm), sản phẩm riêng, toàn đơn hoặc freeship */
export const VOUCHER_GROUPS = {
  PRODUCT: { id: "PRODUCT", label: "Sản phẩm chọn riêng" },
  ORDER: { id: "ORDER", label: "Toàn đơn" },
  FREESHIP: { id: "FREESHIP", label: "Freeship" },
} satisfies Record<string, VoucherGroup>;

export function getVoucherGroups(v: VoucherScopeInfo): VoucherGroup[] {
  const kind = getVoucherKind(v);
  if (kind !== "ITEM") return [VOUCHER_GROUPS[kind]];
  if (v.scope === "PRODUCT") return [VOUCHER_GROUPS.PRODUCT];
  return (v.scope_targets || []).map((t) => ({ id: t.id, label: t.name }));
}
