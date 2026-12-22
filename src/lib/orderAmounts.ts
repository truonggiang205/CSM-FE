import type { Order } from "../api/orderApi";

/** Các khoản tiền của đơn. Server lưu tạm tính, giảm giá và tổng; phí giao hàng là phần còn lại. */
export function getOrderAmounts(order: Order) {
  const subtotal =
    Number(order.subtotal_amount) ||
    (order.items || []).reduce((sum, i) => sum + (Number(i.price_snapshot) || 0) * (Number(i.quantity) || 1), 0);
  const discount = Number(order.discount_amount) || 0;
  const total = Number(order.total_amount) || 0;
  return { subtotal, discount, total, shippingFee: Math.max(0, total - subtotal + discount) };
}
