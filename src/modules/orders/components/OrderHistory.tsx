import { useQuery } from "@tanstack/react-query";
import { orderApi, type Order, type OrderActivity } from "../../../api/orderApi";
import { resolveAssetUrl } from "../../../lib/assetUrl";
import { getRoleLabel } from "../../../lib/roles";
import { ORDER_STATUS_LABEL, isOnlinePayment } from "../utils/orderActions";

function activityTitle(a: OrderActivity, order: Order): string {
  if (a.action === "DELIVERY_FAILED") return "Giao không thành công";
  if (a.action === "PROOF_UPLOADED") return a.to_status === "DELIVERING" ? "Tải ảnh giao hàng" : "Tải ảnh đóng gói";
  if (a.to_status === "DELIVERING") return "Bắt đầu giao";
  if (a.to_status === "SHIPPED") return isOnlinePayment(order.payment_method) ? "Đã giao" : "Đã giao, đã thu tiền";
  return a.to_status ? ORDER_STATUS_LABEL[a.to_status] : "Cập nhật đơn";
}

function actorText(a: OrderActivity): string {
  if (a.actor_role === "SYSTEM") return "Hệ thống tự động";
  if (a.actor_role === "CUSTOMER") return `${a.actor_name || a.actor_email || "Không rõ"} · Khách hàng`;
  return `${a.actor_name || a.actor_email || "Không rõ"} · ${getRoleLabel(a.actor_role)}`;
}

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

/** Ai làm bước nào, lúc nào: đóng gói, giao, thu tiền, giao hụt, hủy. */
export function OrderHistory({ order }: { order: Order }) {
  const { data: activities = [], isLoading, isError } = useQuery({
    // Đơn đổi trạng thái hoặc có ảnh mới thì tải lại
    queryKey: ["order-activities", order.id, order.status, order.updated_at, order.delivery_failed_count],
    queryFn: () => orderApi.getOrderActivities(order.id),
  });

  if (isLoading) return <div className="h-16 rounded-xl bg-surface-soft animate-pulse" />;
  if (isError) return <p className="text-xs text-muted">Không tải được lịch sử xử lý.</p>;

  return (
    <ol className="space-y-3 border-l-2 border-border pl-4" data-testid="order-history">
      <li className="text-xs">
        <p className="font-semibold text-foreground">Khách đặt hàng</p>
        <p className="text-muted tabular-nums">{formatTime(order.created_at)}</p>
      </li>
      {activities.map((a) => (
        <li key={a.id} className="text-xs space-y-0.5">
          <p className={`font-semibold ${a.action === "DELIVERY_FAILED" ? "text-warning-dark" : "text-foreground"}`}>
            {activityTitle(a, order)}
          </p>
          {a.reason && <p className="text-foreground break-words">{a.reason}</p>}
          <p className="text-muted break-words">{actorText(a)}</p>
          <p className="text-muted tabular-nums">{formatTime(a.created_at)}</p>
          {a.photo_urls && a.photo_urls.length > 0 && (
            <div className="flex gap-1.5 pt-1">
              {a.photo_urls.map((url, i) => (
                <a
                  key={url}
                  href={resolveAssetUrl(url)}
                  target="_blank"
                  rel="noreferrer"
                  className="block w-10 h-10 rounded-lg overflow-hidden border border-border"
                >
                  <img src={resolveAssetUrl(url)} alt={`${activityTitle(a, order)} ${i + 1}`} className="w-full h-full object-cover" loading="lazy" />
                </a>
              ))}
            </div>
          )}
        </li>
      ))}
      {activities.length === 0 && <li className="text-xs text-muted">Chưa ghi nhận người xử lý.</li>}
    </ol>
  );
}
