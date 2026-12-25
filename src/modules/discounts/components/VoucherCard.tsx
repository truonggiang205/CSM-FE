import { AlertCircle, CheckCircle2, Clock, Coins, Percent, Truck } from "lucide-react";
import type { AppliedVoucher, VoucherItem } from "../../../api/discountApi";
import { formatDailyWindow, formatVoucherScope, getVoucherKind } from "../../../lib/voucherConditions";
import { Button } from "../../../components/ui/Button";

const formatCurrency = (val: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val);

const formatDate = (value: string) =>
  new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));

const describeDiscount = (v: VoucherItem) => {
  const value = Number(v.discount_value);
  if (v.is_freeship) return `Giảm phí giao hàng tối đa ${formatCurrency(value)}`;
  if (v.discount_type === "FIXED_AMOUNT") return `Giảm ${formatCurrency(value)}`;
  return `Giảm ${value}%${v.max_discount_amount ? ` (tối đa ${formatCurrency(Number(v.max_discount_amount))})` : ""}`;
};

const describeMinOrder = (v: VoucherItem) => {
  const min = Number(v.min_order_value);
  if (min <= 0) return "Không yêu cầu mức mua tối thiểu";
  return getVoucherKind(v) === "ITEM"
    ? `Mua từ ${formatCurrency(min)} các món được áp dụng`
    : `Đơn từ ${formatCurrency(min)}`;
};

interface VoucherCardProps {
  voucher: VoucherItem;
  /** Mức giảm server đã tính nếu mã đang được chọn */
  applied?: AppliedVoucher;
  /** Lý do chưa dùng được; null = dùng được */
  blockedReason: string | null;
  /** Mã đang chọn sẽ bị thay nếu khách chọn mã này */
  replaces?: string;
  isBusy: boolean;
  onAdd: () => void;
  onRemove: () => void;
}

export function VoucherCard({ voucher: v, applied, blockedReason, replaces, isBusy, onAdd, onRemove }: VoucherCardProps) {
  const isEligible = Boolean(applied) || !blockedReason;
  const dailyWindow = formatDailyWindow(v);
  const [Icon, label] = v.is_freeship
    ? [Truck, "FREESHIP"]
    : v.discount_type === "FIXED_AMOUNT"
      ? [Coins, "GIẢM TIỀN"]
      : [Percent, "GIẢM %"];

  return (
    <div
      data-testid={`voucher-${v.code}`}
      className={`border rounded-2xl p-3.5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        applied
          ? "border-primary bg-primary/5"
          : isEligible
            ? "border-border bg-surface hover:border-primary/50"
            : "border-border/60 bg-surface-soft/40"
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <div
          className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center shrink-0 font-bold border ${
            isEligible ? "bg-primary-tint text-primary border-primary/20" : "bg-surface-soft text-muted border-border"
          }`}
        >
          <Icon className="w-5 h-5 mb-1" />
          <span className="text-[9px] leading-none">{label}</span>
        </div>

        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono font-black text-sm text-foreground tracking-wider">{v.code}</span>
            {applied && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-success-dark">
                <CheckCircle2 className="w-3.5 h-3.5" /> Đang giảm {formatCurrency(applied.discountAmount)}
              </span>
            )}
          </div>
          <p className="text-xs font-semibold text-foreground">{describeDiscount(v)}</p>
          {getVoucherKind(v) === "ITEM" && (
            <p className="text-[11px] text-foreground" title={formatVoucherScope(v, 100)}>
              {formatVoucherScope(v)}
            </p>
          )}
          <p className="text-[11px] text-muted">{describeMinOrder(v)}</p>
          {dailyWindow && <p className="text-[11px] text-foreground">Khung giờ: {dailyWindow}</p>}
          <p className="text-[11px] text-muted flex items-center gap-1">
            <Clock className="w-3 h-3" /> HSD: {formatDate(v.end_date)}
          </p>
          {!applied && blockedReason && (
            <p className="text-[11px] text-warning-dark font-medium flex items-start gap-1">
              <AlertCircle className="w-3 h-3 shrink-0 mt-0.5" />
              {blockedReason}
            </p>
          )}
          {!applied && isEligible && replaces && (
            <p className="text-[11px] text-muted">Chọn mã này sẽ thay mã {replaces}</p>
          )}
        </div>
      </div>

      {applied ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isBusy}
          onClick={onRemove}
          className="rounded-xl text-xs font-bold w-full sm:w-auto shrink-0"
        >
          Bỏ chọn
        </Button>
      ) : (
        <Button
          type="button"
          variant={isEligible ? "default" : "outline"}
          size="sm"
          disabled={isBusy || !isEligible}
          onClick={onAdd}
          className="rounded-xl text-xs font-bold w-full sm:w-auto shrink-0"
        >
          {isEligible ? "Áp dụng" : "Chưa dùng được"}
        </Button>
      )}
    </div>
  );
}
