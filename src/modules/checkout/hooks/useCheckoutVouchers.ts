import { useEffect, useState } from "react";
import { AppliedVoucher, discountApi, VoucherOrderItem } from "../../../api/discountApi";

interface VoucherQuote {
  applied: AppliedVoucher[];
  /** Giỏ hàng và phí ship lúc server tính các mức giảm này */
  contextKey: string;
}

const readError = (err: any): string => {
  const msg = err.response?.data?.message || err.message || "Mã giảm giá không hợp lệ hoặc chưa đủ điều kiện";
  return Array.isArray(msg) ? msg.join(", ") : msg;
};

/** Các voucher khách đang dùng ở trang thanh toán. Mức giảm luôn do server tính cho cả nhóm mã. */
export function useCheckoutVouchers(orderValue: number, shippingFee: number, items: VoucherOrderItem[]) {
  const [quote, setQuote] = useState<VoucherQuote | null>(null);
  const [error, setError] = useState("");
  const [isChecking, setIsChecking] = useState(false);

  // Mức giảm chỉ đúng với giỏ hàng lúc kiểm tra. Khách đổi số lượng trong ngăn giỏ hàng, Giờ Vàng hết suất
  // hay phí ship đổi thì khoá này đổi theo và các mã được kiểm tra lại
  const contextKey = JSON.stringify([orderValue, shippingFee, items]);
  const applied = quote?.applied ?? [];
  const codes = applied.map((v) => v.code);
  const isOutdated = quote !== null && quote.contextKey !== contextKey;

  /** Tính lại cho các mã này. `added` là mã khách vừa thêm: không dùng được thì báo lỗi và giữ nguyên các mã cũ */
  const check = async (nextCodes: string[], added?: string) => {
    const res = await discountApi.validateVoucherCart(nextCodes, orderValue, shippingFee, items);
    const addedError = res.rejected.find((r) => r.code === added);
    if (addedError) throw new Error(addedError.message);
    return {
      quote: res.applied.length > 0 ? { applied: res.applied, contextKey } : null,
      notice: res.rejected.map((r) => `Đã gỡ mã ${r.code}: ${r.message}`).join(" "),
    };
  };

  useEffect(() => {
    if (!isOutdated) return;
    let cancelled = false;
    // Chờ khách bấm xong nút tăng/giảm số lượng rồi mới hỏi server
    const timer = setTimeout(async () => {
      try {
        const next = await check(codes);
        if (cancelled) return;
        setQuote(next.quote);
        setError(next.notice);
      } catch (err) {
        if (cancelled) return;
        setQuote(null);
        setError(`Đã gỡ mã ${codes.join(", ")}: ${readError(err)}`);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote, contextKey]);

  const run = async (nextCodes: string[], added?: string): Promise<string | null> => {
    setError("");
    setIsChecking(true);
    try {
      const next = await check(nextCodes, added);
      setQuote(next.quote);
      setError(next.notice);
      return null;
    } catch (err) {
      const message = readError(err);
      setError(message);
      return message;
    } finally {
      setIsChecking(false);
    }
  };

  /** Thêm một mã; `replaces` là mã đang dùng cần bỏ ra để nhường chỗ. Trả về lý do nếu không dùng được */
  const add = async (code: string, replaces?: string): Promise<string | null> => {
    const normalized = code.trim().toUpperCase();
    if (!normalized || codes.includes(normalized)) return null;
    return run([...codes.filter((c) => c !== replaces), normalized], normalized);
  };

  /** Bỏ một mã rồi tính lại các mã còn lại, vì mã toàn đơn tính trên phần tiền sau khi giảm theo món */
  const remove = async (code: string) => {
    const rest = codes.filter((c) => c !== code);
    if (rest.length === 0) {
      setQuote(null);
      setError("");
      return;
    }
    await run(rest);
  };

  return {
    applied,
    discount: applied.reduce((sum, v) => sum + v.discountAmount, 0),
    error,
    isChecking,
    isOutdated,
    add,
    remove,
  };
}
