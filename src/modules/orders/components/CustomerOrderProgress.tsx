import { CheckCircle2, ClipboardList, PackageCheck, Store, Truck, XCircle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Order, OrderStatus } from "../../../api/orderApi";
import { isOnlinePayment, isPaidOrder } from "../utils/orderActions";

/**
 * Trạng thái đơn theo cách khách hàng hiểu: Đã đặt -> Shop đã nhận -> Đang giao -> Đã giao.
 * BE có CONFIRMED (COD đã nhận) và PAID (đã có tiền) là 2 trạng thái nội bộ, với khách đều là "Shop đã nhận đơn".
 */
type CustomerOrder = Pick<
  Order,
  | "status"
  | "payment_method"
  | "created_at"
  | "confirmed_at"
  | "paid_at"
  | "delivering_at"
  | "shipped_at"
  | "cancelled_at"
  | "delivery_failed_count"
  | "delivery_failure_reason"
>;

type StepState = "done" | "current" | "todo";

interface CustomerStep {
  key: string;
  label: string;
  icon: LucideIcon;
  time?: string | null;
  state: StepState;
}

/** Bước hiện tại trên thanh tiến trình của khách (-1 nếu đơn đã hủy). */
function customerStepIndex(status: OrderStatus): number {
  switch (status) {
    case "PENDING":
      return 0;
    case "CONFIRMED":
    case "PAID":
      return 1;
    case "DELIVERING":
      return 2;
    case "SHIPPED":
      return 3;
    default:
      return -1;
  }
}

/** Nhãn ngắn cho khách (badge trên danh sách đơn). */
export function customerStatusLabel(order: Pick<Order, "status" | "payment_method">): string {
  switch (order.status) {
    case "PENDING":
      return isOnlinePayment(order.payment_method) ? "Chờ thanh toán" : "Chờ shop xác nhận";
    case "CONFIRMED":
    case "PAID":
      return "Shop đã nhận đơn";
    case "DELIVERING":
      return "Đang giao";
    case "SHIPPED":
      return "Đã giao";
    case "CANCELLED":
      return "Đã hủy";
    default:
      return order.status;
  }
}

/** Câu mô tả dễ hiểu cho trạng thái hiện tại. */
export function customerStatusMessage(
  order: Pick<Order, "status" | "payment_method" | "delivery_failed_count" | "delivery_failure_reason">,
): string {
  if (order.delivery_failed_count && (order.status === "CONFIRMED" || order.status === "PAID")) {
    const reason = order.delivery_failure_reason ? ` (${order.delivery_failure_reason})` : "";
    return `Lần giao trước chưa thành công${reason}. Shop sẽ liên hệ với bạn để hẹn giao lại.`;
  }
  switch (order.status) {
    case "PENDING":
      return isOnlinePayment(order.payment_method)
        ? "Đơn đang chờ bạn thanh toán. Shop sẽ nhận đơn ngay khi thanh toán thành công."
        : "Đơn đã gửi tới shop, đang chờ shop xác nhận.";
    case "CONFIRMED":
    case "PAID":
      return "Shop đã nhận đơn và đang chuẩn bị hàng cho bạn.";
    case "DELIVERING":
      return "Đơn hàng đang trên đường giao tới bạn.";
    case "SHIPPED":
      return "Đơn hàng đã giao thành công. Cảm ơn bạn đã mua sắm!";
    case "CANCELLED":
      return "Đơn hàng này đã bị hủy.";
    default:
      return "";
  }
}

export function getCustomerSteps(order: CustomerOrder): CustomerStep[] {
  const current = customerStepIndex(order.status);
  const base = [
    { key: "placed", label: "Đã đặt hàng", icon: ClipboardList, time: order.created_at },
    { key: "accepted", label: "Shop đã nhận đơn", icon: Store, time: order.confirmed_at ?? order.paid_at },
    { key: "delivering", label: "Đang giao", icon: Truck, time: order.delivering_at },
    { key: "delivered", label: "Đã giao", icon: PackageCheck, time: order.shipped_at },
  ];
  const isFinished = order.status === "SHIPPED";
  return base.map((s, idx) => ({
    ...s,
    state: idx < current || (isFinished && idx === current) ? "done" : idx === current ? "current" : "todo",
    time: idx <= current ? s.time : null,
  }));
}

const STATUS_TONE: Record<string, string> = {
  PENDING: "bg-warning-pastel text-warning-dark border-warning/30",
  CONFIRMED: "bg-info-pastel text-info-dark border-info/30",
  PAID: "bg-info-pastel text-info-dark border-info/30",
  DELIVERING: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800",
  SHIPPED: "bg-success-pastel text-success-dark border-success/30",
  CANCELLED: "bg-danger-pastel text-danger-dark border-danger/30",
};

export function CustomerOrderStatusBadge({ order, className = "" }: { order: Pick<Order, "status" | "payment_method">; className?: string }) {
  const tone = STATUS_TONE[order.status] ?? "bg-surface-soft text-muted border-border";
  const pulse = order.status === "PENDING" || order.status === "DELIVERING";
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border shadow-xs ${tone} ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full bg-current ${pulse ? "animate-pulse" : ""}`} />
      {customerStatusLabel(order)}
    </span>
  );
}

/** Nhãn thanh toán cho khách: COD chưa thu thì "Thanh toán khi nhận hàng". */
export function customerPaymentLabel(order: Pick<Order, "status" | "payment_method" | "paid_at">): string {
  if (order.status === "CANCELLED") return "Đơn đã hủy";
  if (isPaidOrder(order)) return "Đã thanh toán";
  return isOnlinePayment(order.payment_method) ? "Chưa thanh toán" : "Thanh toán khi nhận hàng";
}

function formatStepTime(iso?: string | null): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

/**
 * Thanh tiến trình đơn cho khách.
 * - variant "full": trang chi tiết, có icon, giờ từng bước và câu mô tả.
 * - variant "compact": thẻ trong "Đơn hàng của tôi", thanh mảnh 4 đoạn.
 */
export function CustomerOrderProgress({ order, variant = "full" }: { order: CustomerOrder; variant?: "full" | "compact" }) {
  if (order.status === "CANCELLED") {
    if (variant === "compact") return null;
    return (
      <div className="p-4 rounded-2xl bg-danger-pastel border border-danger/30 text-danger-dark flex items-center gap-3">
        <XCircle className="w-6 h-6 shrink-0" />
        <div>
          <p className="font-bold text-sm">Đơn hàng này đã bị hủy</p>
          {order.cancelled_at && <p className="text-xs mt-0.5">Hủy lúc {formatStepTime(order.cancelled_at)}</p>}
        </div>
      </div>
    );
  }

  const steps = getCustomerSteps(order);

  if (variant === "compact") {
    const currentStep = steps.find((s) => s.state === "current") ?? steps[steps.length - 1];
    return (
      <div className="space-y-1.5" aria-label={`Tiến trình đơn: ${currentStep.label}`}>
        <div className="grid grid-cols-4 gap-1">
          {steps.map((s) => (
            <div
              key={s.key}
              className={`h-1.5 rounded-full ${
                s.state === "done" ? "bg-primary" : s.state === "current" ? "bg-primary/60 animate-pulse" : "bg-border"
              }`}
            />
          ))}
        </div>
        <div className="grid grid-cols-4 gap-1 text-[10px] sm:text-[11px]">
          {steps.map((s) => (
            <span
              key={s.key}
              className={`truncate ${
                s.state === "current" ? "text-primary-dark font-bold" : s.state === "done" ? "text-foreground" : "text-muted"
              }`}
            >
              {s.label}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-2xl bg-primary-tint/50 border border-primary/20 text-sm text-foreground flex items-start gap-2.5">
        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-primary" />
        <div>
          <p className="font-semibold">{customerStatusMessage(order)}</p>
          <p className="text-xs text-muted mt-0.5">
            Thanh toán: <b className="text-foreground">{customerPaymentLabel(order)}</b>
          </p>
        </div>
      </div>

      <ol className="grid grid-cols-4 gap-2 relative">
        {steps.map((s, idx) => {
          const Icon = s.icon;
          const reached = s.state !== "todo";
          return (
            <li key={s.key} className="relative flex flex-col items-center text-center px-1">
              {idx > 0 && (
                <span
                  aria-hidden
                  className={`absolute top-5 right-1/2 w-full h-1 z-0 ${reached ? "bg-primary" : "bg-border"}`}
                />
              )}
              <div
                className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                  s.state === "current"
                    ? "bg-primary text-white shadow-sm ring-4 ring-primary-tint"
                    : s.state === "done"
                    ? "bg-primary text-white"
                    : "bg-surface border-2 border-border text-muted"
                }`}
              >
                {s.state === "done" ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
              </div>
              <span
                className={`text-xs mt-2 ${
                  s.state === "current"
                    ? "text-primary-dark font-bold"
                    : s.state === "done"
                    ? "text-foreground font-semibold"
                    : "text-muted font-medium"
                }`}
              >
                {s.label}
              </span>
              {s.time && <span className="text-[10px] text-muted mt-0.5">{formatStepTime(s.time)}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default CustomerOrderProgress;
