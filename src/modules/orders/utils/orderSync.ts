import { orderApi, type Order } from "../../../api/orderApi";
import { ORDER_STATUS_LABEL } from "./orderActions";

/** Đơn mới nhất trên máy chủ nếu trạng thái đã khác màn hình đang mở, ngược lại (hoặc mất mạng) trả null. */
export async function findChangedOrder(order: Pick<Order, "id" | "status">): Promise<Order | null> {
  try {
    const latest = await orderApi.getOrderById(order.id);
    return latest.status === order.status ? null : latest;
  } catch {
    return null;
  }
}

export function changedOrderText(latest: Order): string {
  return `Đơn #${latest.id.slice(0, 8)} vừa được cập nhật ở nơi khác, hiện là "${ORDER_STATUS_LABEL[latest.status]}".`;
}

export function orderErrorText(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { message?: string | string[] } } };
  if (!e.response) return "Mất kết nối tới máy chủ, vui lòng kiểm tra mạng rồi thử lại.";
  const message = e.response.data?.message;
  return (Array.isArray(message) ? message.join(", ") : message) || fallback;
}
