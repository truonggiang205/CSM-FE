import { MapPin, Phone, StickyNote, User } from "lucide-react";
import type { Order } from "../../../api/orderApi";

/** Người nhận, số điện thoại, địa chỉ và ghi chú khách nhập lúc đặt hàng */
export function DeliveryInfo({
  order,
}: {
  order: Pick<Order, "recipient_name" | "recipient_phone" | "shipping_address" | "note">;
}) {
  const { recipient_name, recipient_phone, shipping_address, note } = order;
  if (!recipient_name && !recipient_phone && !shipping_address) {
    return <p className="text-xs text-muted">Đơn cũ, chưa lưu thông tin giao hàng.</p>;
  }
  return (
    <ul className="space-y-1.5 text-xs sm:text-sm text-foreground" data-testid="delivery-info">
      {recipient_name && (
        <li className="flex items-start gap-2">
          <User className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <span className="font-semibold break-words min-w-0">{recipient_name}</span>
        </li>
      )}
      {recipient_phone && (
        <li className="flex items-start gap-2">
          <Phone className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <a href={`tel:${recipient_phone}`} className="tabular-nums hover:underline">
            {recipient_phone}
          </a>
        </li>
      )}
      {shipping_address && (
        <li className="flex items-start gap-2">
          <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words min-w-0">{shipping_address}</span>
        </li>
      )}
      {note && (
        <li className="flex items-start gap-2 text-muted">
          <StickyNote className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <span className="break-words min-w-0">Ghi chú: {note}</span>
        </li>
      )}
    </ul>
  );
}
