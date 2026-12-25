import type { Order, OrderStats, OrderStatus } from "../../../api/orderApi";

/** Đơn chưa kết thúc, dùng chung cho ô "Cần xử lý", huy hiệu ở menu và bộ lọc cùng tên */
export const OPEN_ORDER_STATUSES: OrderStatus[] = ["PENDING", "CONFIRMED", "PAID", "DELIVERING"];

export function countOpenOrders(stats: OrderStats): number {
  return OPEN_ORDER_STATUSES.reduce((sum, status) => sum + stats[status], 0);
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: "Chờ thanh toán",
  CONFIRMED: "Đã xác nhận",
  PAID: "Đã thanh toán",
  DELIVERING: "Đang giao",
  SHIPPED: "Đã giao",
  CANCELLED: "Đã hủy",
};

export interface OrderConfirmCopy {
  title: string;
  description: string;
  confirmLabel: string;
  isDangerous?: boolean;
}

/** Nội dung hộp thoại xác nhận khi đổi trạng thái đơn (dùng chung Tổng quan + Đơn hàng). */
export function getOrderConfirmCopy(order: Pick<Order, "id" | "status" | "payment_method" | "paid_at">, target: OrderStatus): OrderConfirmCopy {
  const code = `#${order.id.slice(0, 8)}`;
  switch (target) {
    case "CONFIRMED":
      return {
        title: `Xác nhận đơn ${code}?`,
        description: "Hệ thống sẽ trừ tồn kho thật tại chi nhánh cho đơn này.",
        confirmLabel: "Xác nhận",
      };
    case "DELIVERING":
      return {
        title: `Bắt đầu giao đơn ${code}?`,
        description: "Đơn chuyển sang Đang giao, khách sẽ thấy shop đang giao hàng.",
        confirmLabel: "Bắt đầu giao",
      };
    case "SHIPPED":
      return {
        title: `Đã giao đơn ${code} tới khách?`,
        description: "Đơn chuyển sang Đã giao (hoàn tất), không đổi được nữa.",
        confirmLabel: "Đã giao",
      };
    case "PAID":
      return {
        title: `Đơn ${code} đã thanh toán?`,
        description: "Ghi nhận khách đã trả đủ tiền cho đơn này.",
        confirmLabel: "Đã thanh toán",
      };
    case "CANCELLED":
      return {
        title: `Hủy đơn ${code}?`,
        description:
          order.status === "PENDING"
            ? "Số lượng đang giữ chỗ sẽ được trả lại kho. Không thể hoàn tác."
            : isPaidOrder(order)
            ? "Đơn đã thanh toán, cần hoàn tiền cho khách. Hàng được hoàn về kho. Không thể hoàn tác."
            : order.status === "DELIVERING"
            ? "Đơn đang giao và chưa thu tiền. Hàng được hoàn về kho. Không thể hoàn tác."
            : "Đơn sẽ chuyển sang Đã hủy. Không thể hoàn tác.",
        confirmLabel: "Hủy đơn",
        isDangerous: true,
      };
    default:
      return { title: `Cập nhật đơn ${code}?`, description: "", confirmLabel: "Đồng ý" };
  }
}

/** Câu thông báo sau khi đổi trạng thái thành công. */
export function orderStatusDoneText(order: Pick<Order, "id">, target: OrderStatus): string {
  const done: Partial<Record<OrderStatus, string>> = {
    CONFIRMED: "đã xác nhận",
    DELIVERING: "đang được giao",
    SHIPPED: "đã giao",
    PAID: "đã ghi nhận thanh toán",
    CANCELLED: "đã hủy",
  };
  return `Đơn #${order.id.slice(0, 8)} ${done[target] ?? "đã cập nhật"}`;
}

export function deliveryFailedDoneText(order: Pick<Order, "id">): string {
  return `Đơn #${order.id.slice(0, 8)} đã chuyển về chờ giao lại`;
}

/** Đơn trả trước qua cổng thanh toán (MoMo / ZaloPay / ATM), khác COD. */
export function isOnlinePayment(method?: string | null): boolean {
  return (method || "COD").toUpperCase() !== "COD";
}

/** Đơn online đang chờ khách trả tiền: chỉ cổng thanh toán được xác nhận, nhân viên chỉ có thể hủy. */
export function isAwaitingOnlinePayment(order: Pick<Order, "status" | "payment_method">): boolean {
  return order.status === "PENDING" && isOnlinePayment(order.payment_method);
}

/**
 * Đơn chưa thanh toán (FE #92): đơn online đang chờ cổng (PENDING) hoặc đơn COD chưa giao xong nên chưa thu tiền.
 * Khớp với BE `paymentState=UNPAID` và `GET /orders/stats`.UNPAID.
 */
export function isUnpaidOrder(order: Pick<Order, "status" | "payment_method" | "paid_at">): boolean {
  if (order.status === "PENDING") return true;
  if (isOnlinePayment(order.payment_method)) return false;
  return order.status === "CONFIRMED" || (order.status === "DELIVERING" && !order.paid_at);
}

/** Nút chính trên mỗi dòng đơn theo trạng thái (null nếu không còn bước tiếp theo). */
export function primaryOrderAction(
  order: Pick<Order, "status" | "payment_method" | "paid_at">,
): { label: string; target: OrderStatus } | null {
  const { status } = order;
  if (isAwaitingOnlinePayment(order)) return null;
  if (status === "PENDING") return { label: "Xác nhận", target: "CONFIRMED" };
  // Đơn COD giao trước, thu tiền lúc giao xong. Đơn online phải có tiền rồi mới giao.
  if (status === "CONFIRMED") return isOnlinePayment(order.payment_method) ? null : { label: "Bắt đầu giao", target: "DELIVERING" };
  if (status === "PAID") return { label: "Bắt đầu giao", target: "DELIVERING" };
  if (status === "DELIVERING") return { label: needsCodCollection(order) ? "Đã giao, đã thu tiền" : "Đã giao", target: "SHIPPED" };
  return null;
}

/** Đơn đã có tiền: online trả qua cổng, COD thu khi giao xong (hoặc đã thu trước theo luồng cũ). */
export function isPaidOrder(order: Pick<Order, "status" | "payment_method" | "paid_at">): boolean {
  if (order.status === "PAID" || order.status === "SHIPPED") return true;
  return order.status === "DELIVERING" && (isOnlinePayment(order.payment_method) || Boolean(order.paid_at));
}

/** Đơn COD còn phải thu tiền của khách khi giao. */
export function needsCodCollection(order: Pick<Order, "status" | "payment_method" | "paid_at">): boolean {
  return !isOnlinePayment(order.payment_method) && !isPaidOrder(order) && order.status !== "CANCELLED";
}

/** "x phút / giờ / ngày trước"; `now` truyền vào để không gọi Date.now() lúc render. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const m = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return "vừa xong";
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} ngày trước`;
  return new Date(iso).toLocaleDateString("vi-VN");
}
