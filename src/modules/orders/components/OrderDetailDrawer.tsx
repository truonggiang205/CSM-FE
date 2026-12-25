import { useMemo, useState } from "react";
import { getOrderAmounts } from "../../../lib/orderAmounts";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  X,
  Copy,
  Check,
  Building2,
  Calendar,
  CreditCard,
  User,
  Package,
  ShoppingBag,
  Clock,
  Truck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Printer,
  Mail,
  Phone,
  PackageCheck,
  Undo2,
} from "lucide-react";
import { getOrderDiscountLines, Order, OrderStatus } from "../../../api/orderApi";
import { authApi } from "../../../api/authApi";
import { OrderStatusBadge, PaymentStatusBadge } from "./OrderStatusBadge";
import { DeliveryInfo } from "./DeliveryInfo";
import { DeliveryProofGallery } from "./DeliveryProofDialog";
import { resolveAssetUrl } from "../../../lib/assetUrl";
import { isAwaitingOnlinePayment, isPaidOrder, primaryOrderAction } from "../utils/orderActions";
import { Button } from "../../../components/ui/Button";
import { Badge } from "../../../components/ui/Badge";
import { useAuthStore } from "../../../store/useAuthStore";

interface OrderDetailDrawerProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  branchName?: string;
  onUpdateStatus?: (orderId: string, status: OrderStatus) => Promise<void>;
  /** Bắt đầu giao / Đã giao cần ảnh minh chứng: trang cha mở hộp thoại tải ảnh */
  onRequestProof?: (target: "DELIVERING" | "SHIPPED") => void;
  onReportFailure?: () => void;
  isUpdatingStatus?: boolean;
}

export function OrderDetailDrawer({
  order,
  isOpen,
  onClose,
  branchName,
  onUpdateStatus,
  onRequestProof,
  onReportFailure,
  isUpdatingStatus = false,
}: OrderDetailDrawerProps) {
  const role = useAuthStore((s) => s.user?.role);
  // Nhân viên không được xem danh sách tài khoản; người nhận đã có ở mục "Giao đến"
  const canViewCustomer = role !== "STAFF";
  const canCancelPaid = role === "ADMIN" || role === "BRANCH_MANAGER";
  const [copied, setCopied] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    targetStatus: OrderStatus;
    title: string;
    description: string;
    isDangerous?: boolean;
  } | null>(null);

  const { data: users = [], isLoading: loadingCustomer } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => authApi.getUsers().catch(() => []),
    enabled: isOpen && canViewCustomer && Boolean(order?.user_id),
    staleTime: 5 * 60 * 1000,
  });

  const orderUserId = order?.user_id;
  const customer = useMemo(() => {
    if (!orderUserId) return null;
    return users.find((u) => u.id === orderUserId) ?? null;
  }, [users, orderUserId]);

  if (!isOpen || !order) return null;

  const handleCopyId = () => {
    navigator.clipboard.writeText(order.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
    }).format(val);
  };

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  };

  const items = order.items || [];
  const { subtotal, discount: discountAmount, total: totalAmount, shippingFee } = getOrderAmounts(order);

  const drawerContent = (
    <div className="fixed inset-0 !mt-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in">
      {/* Backdrop click to close */}
      <div className="flex-1 cursor-pointer" onClick={onClose} aria-label="Đóng ngăn kéo" />

      {/* Drawer Panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-order-title"
        className="w-full max-w-lg bg-surface border-l border-border h-full shadow-2xl flex flex-col justify-between overflow-hidden animate-in slide-in-from-right duration-300"
      >
        {/* Header */}
        <div className="p-5 border-b border-border/80 flex items-center justify-between shrink-0 bg-surface">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-muted uppercase tracking-wider">Chi Tiết Đơn Hàng</span>
              <OrderStatusBadge status={order.status} />
            </div>
            <div className="flex items-center gap-2">
              <h2 id="drawer-order-title" className="text-lg font-mono font-black text-foreground">
                #{order.id.slice(0, 8)}
              </h2>
              <button
                onClick={handleCopyId}
                aria-label="Sao chép toàn bộ mã đơn"
                className="p-1 text-muted hover:text-foreground rounded-lg hover:bg-surface-soft transition-colors"
                title="Sao chép toàn bộ mã UUID"
              >
                {copied ? <Check className="w-4 h-4 text-primary" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Đóng ngăn kéo chi tiết đơn hàng"
            className="p-2 text-muted hover:text-foreground hover:bg-surface-soft rounded-2xl border border-border/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Thông tin cửa hàng, thời gian & khách hàng */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-surface-soft border border-border/60 text-xs">
            <div className="space-y-1">
              <span className="text-muted flex items-center gap-1 font-semibold">
                <Building2 className="w-3.5 h-3.5 text-primary" /> Chi nhánh
              </span>
              <p className="font-bold text-foreground truncate" title={branchName || order.branch_id}>
                {branchName || order.branch_id}
              </p>
            </div>

            <div className="space-y-1">
              <span className="text-muted flex items-center gap-1 font-semibold">
                <Calendar className="w-3.5 h-3.5 text-primary" /> Ngày đặt hàng
              </span>
              <p className="font-bold text-foreground tabular-nums">{formatDate(order.created_at)}</p>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-border/50 min-w-0">
              <span className="text-muted flex items-center gap-1 font-semibold">
                <CreditCard className="w-3.5 h-3.5 text-primary" /> Phương thức thanh toán
              </span>
              <p className="font-bold text-foreground">{order.payment_method}</p>
              <div>
                <PaymentStatusBadge order={order} className="!px-2 !py-0.5 !shadow-none !text-[11px]" />
              </div>
            </div>

            {canViewCustomer && (
            <div className="space-y-1.5 pt-2 border-t border-border/50 min-w-0">
              <span className="text-muted flex items-center gap-1 font-semibold">
                <User className="w-3.5 h-3.5 text-primary" /> Khách hàng
              </span>
              {!order.user_id ? (
                <p className="font-bold text-foreground">Khách lẻ tại quầy</p>
              ) : loadingCustomer ? (
                <div className="space-y-1.5 py-0.5">
                  <div className="h-3.5 w-36 bg-border/60 rounded animate-pulse" />
                  <div className="h-3 w-48 bg-border/50 rounded animate-pulse" />
                </div>
              ) : customer ? (
                <div className="space-y-1">
                  <p className="font-bold text-foreground">
                    {customer.fullName || customer.email}
                  </p>
                  {customer.email && (
                    <p className="text-muted flex items-center gap-1.5 truncate">
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{customer.email}</span>
                    </p>
                  )}
                  {customer.phone && (
                    <p className="text-muted flex items-center gap-1.5 tabular-nums">
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span>{customer.phone}</span>
                    </p>
                  )}
                </div>
              ) : (
                <p className="font-medium text-muted">Không có thông tin khách hàng</p>
              )}
            </div>
            )}
          </div>

          {/* Thông tin giao hàng */}
          <div className="p-4 rounded-2xl border border-border/70 space-y-2.5">
            <h3 className="text-sm font-extrabold text-foreground flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-primary" /> Giao đến
            </h3>
            <DeliveryInfo order={order} />
          </div>

          {/* Danh sách mặt hàng mua */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-foreground flex items-center gap-1.5">
                <Package className="w-4 h-4 text-primary" /> Sản phẩm ({items.length})
              </h3>
            </div>

            <div className="space-y-2 border border-border/70 rounded-2xl divide-y divide-border/50 overflow-hidden bg-surface">
              {items.length === 0 ? (
                <p className="p-4 text-xs text-muted text-center">Không có bản ghi mặt hàng chi tiết.</p>
              ) : (
                items.map((item, idx) => (
                  <div key={item.id || idx} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-foreground truncate" title={item.product_name_snapshot}>
                        {item.product_name_snapshot}
                      </p>
                      <p className="text-[11px] text-muted">
                        Đơn giá: {formatCurrency(Number(item.price_snapshot) || 0)} × {item.quantity}
                      </p>
                      {/* Nhân viên đóng gói theo danh sách này nên phải thấy đủ món trong combo */}
                      {item.combo_items_snapshot && item.combo_items_snapshot.length > 0 && (
                        <ul className="mt-1.5 pl-3 border-l-2 border-border space-y-0.5 text-[11px] text-muted">
                          {item.combo_items_snapshot.map((child, cIdx) => (
                            <li key={`${child.productId}-${cIdx}`}>
                              {child.productName} × {child.quantity}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <span className="font-extrabold text-foreground shrink-0">
                      {formatCurrency((Number(item.price_snapshot) || 0) * (Number(item.quantity) || 1))}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Tổng kết tài chính */}
          <div className="p-4 rounded-2xl bg-surface-soft border border-border/70 space-y-2 text-xs">
            <div className="flex justify-between text-muted">
              <span>Tạm tính tiền hàng:</span>
              <span className="font-semibold text-foreground">{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex justify-between text-muted">
              <span>Phí giao hàng:</span>
              <span className="font-semibold text-foreground">{shippingFee > 0 ? formatCurrency(shippingFee) : "Miễn phí"}</span>
            </div>
            {getOrderDiscountLines(order, discountAmount).map((line) => (
              <div key={line.label} className="flex justify-between gap-3 text-emerald-600 font-semibold">
                <span>{line.label}:</span>
                <span className="font-mono font-bold">-{formatCurrency(line.amount)}</span>
              </div>
            ))}
            <div className="pt-2 border-t border-border/60 flex justify-between items-center text-sm">
              <span className="font-extrabold text-foreground">Tổng cộng thanh toán:</span>
              <span className="text-base font-black text-primary-dark">
                {formatCurrency(totalAmount)}
              </span>
            </div>
          </div>

          {/* Ảnh minh chứng đóng gói / giao hàng do nhân viên tải lên */}
          <DeliveryProofGallery order={order} resolveUrl={resolveAssetUrl} compact />

          {/* Khối thao tác chuyển trạng thái (State Machine) */}
          {onUpdateStatus && (
            <div className="space-y-3 pt-2">
              <h4 className="text-xs font-bold text-muted uppercase tracking-wider">Hành Động Trạng Thái</h4>

              <div className="grid grid-cols-2 gap-2">
                {order.status === "PENDING" && (
                  <>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={isUpdatingStatus}
                      onClick={() =>
                        setConfirmDialog({
                          targetStatus: "CANCELLED",
                          title: `Hủy đơn hàng #${order.id.slice(0, 8)}?`,
                          description: `Đơn hàng sẽ chuyển sang Đã hủy và hoàn trả tồn kho tạm giữ tại chi nhánh.${order.voucher_code ? ` Mã giảm giá ${order.voucher_code} sẽ được hoàn lại cho khách.` : ""}`,
                          isDangerous: true,
                        })
                      }
                      className="rounded-xl text-xs font-bold"
                    >
                      Hủy đơn hàng
                    </Button>

                    {isAwaitingOnlinePayment(order) ? (
                      <div className="p-2 rounded-xl bg-surface-soft text-xs text-muted text-center border border-border flex items-center justify-center">
                        Chờ khách thanh toán {order.payment_method}, hệ thống sẽ tự xác nhận.
                      </div>
                    ) : (
                    <Button
                      variant="default"
                      size="sm"
                      disabled={isUpdatingStatus}
                      onClick={() =>
                        setConfirmDialog({
                          targetStatus: "CONFIRMED",
                          title: `Xác nhận đơn #${order.id.slice(0, 8)}?`,
                          description:
                            "Hệ thống sẽ trừ tồn kho thật tại chi nhánh cho đơn này.",
                        })
                      }
                      className="rounded-xl text-xs font-bold bg-primary hover:bg-primary-dark text-white flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Xác nhận
                    </Button>
                    )}
                  </>
                )}

                {order.status === "CONFIRMED" && (
                  <>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={isUpdatingStatus}
                      onClick={() =>
                        setConfirmDialog({
                          targetStatus: "CANCELLED",
                          title: `Hủy đơn hàng #${order.id.slice(0, 8)}?`,
                          description: `Chuyển đơn hàng sang Đã hủy và hoàn hàng về kho.${order.voucher_code ? ` Mã giảm giá ${order.voucher_code} sẽ được hoàn lại cho khách.` : ""}`,
                          isDangerous: true,
                        })
                      }
                      className="rounded-xl text-xs font-bold"
                    >
                      Hủy đơn
                    </Button>

                    {primaryOrderAction(order) && (
                      <Button
                        variant="default"
                        size="sm"
                        disabled={isUpdatingStatus}
                        onClick={() => onRequestProof?.("DELIVERING")}
                        className="rounded-xl text-xs font-bold bg-primary hover:bg-primary-dark text-white flex items-center justify-center gap-1.5"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        Bắt đầu giao
                      </Button>
                    )}
                  </>
                )}

                {(order.status === "PAID" || order.status === "DELIVERING") && (
                  <>
                    {/* Huỷ đơn đã thanh toán phát sinh hoàn tiền -> chỉ quản lý / admin */}
                    {canCancelPaid && (
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={isUpdatingStatus}
                      onClick={() =>
                        setConfirmDialog({
                          targetStatus: "CANCELLED",
                          title: `Hủy đơn hàng ${order.status === "DELIVERING" ? "đang giao" : "đã thanh toán"} #${order.id.slice(0, 8)}?`,
                          description: `${isPaidOrder(order) ? "Hủy đơn hàng đã trả tiền, cần hoàn tiền cho khách" : "Hủy đơn đang giao, chưa thu tiền"}. Hàng được hoàn về kho.${order.voucher_code ? ` Mã giảm giá ${order.voucher_code} sẽ được hoàn lại cho khách.` : ""}`,
                          isDangerous: true,
                        })
                      }
                      className="rounded-xl text-xs font-bold"
                    >
                      Hủy đơn
                    </Button>
                    )}

                    <Button
                      variant="default"
                      size="sm"
                      disabled={isUpdatingStatus}
                      onClick={() => onRequestProof?.(order.status === "PAID" ? "DELIVERING" : "SHIPPED")}
                      className="rounded-xl text-xs font-bold bg-primary hover:bg-primary-dark text-white flex items-center justify-center gap-1.5"
                    >
                      {order.status === "PAID" ? (
                        <>
                          <Truck className="w-3.5 h-3.5" />
                          Bắt đầu giao
                        </>
                      ) : (
                        <>
                          <PackageCheck className="w-3.5 h-3.5" />
                          {primaryOrderAction(order)?.label}
                        </>
                      )}
                    </Button>
                    {order.status === "DELIVERING" && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isUpdatingStatus}
                        onClick={() => onReportFailure?.()}
                        className="rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        Giao không thành công
                      </Button>
                    )}
                  </>
                )}

                {(order.status === "SHIPPED" || order.status === "CANCELLED") && (
                  <div className="col-span-2 p-3 rounded-xl bg-surface-soft text-xs text-muted text-center border border-border">
                    Đơn đã {order.status === "SHIPPED" ? "giao" : "hủy"}, không thể đổi trạng thái nữa.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-border/80 flex items-center justify-between shrink-0 bg-surface">
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="rounded-xl text-xs font-semibold flex items-center gap-1.5 text-muted hover:text-foreground"
          >
            <Printer className="w-3.5 h-3.5" />
            In hóa đơn
          </Button>

          <Button
            variant="soft"
            size="sm"
            onClick={onClose}
            className="rounded-xl text-xs font-bold"
          >
            Đóng
          </Button>
        </div>
      </div>

      {/* Confirmation Dialog */}
      {confirmDialog && onUpdateStatus && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-surface rounded-3xl border border-border shadow-2xl p-6 max-w-sm w-full space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-2.5 pb-2 border-b border-border">
              {confirmDialog.isDangerous ? (
                <AlertTriangle className="w-5 h-5 text-danger shrink-0" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />
              )}
              <h4 className="font-extrabold text-sm text-foreground">{confirmDialog.title}</h4>
            </div>

            <p className="text-xs text-muted leading-relaxed">{confirmDialog.description}</p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmDialog(null)}
                disabled={isUpdatingStatus}
                className="rounded-xl text-xs font-semibold"
              >
                Quay lại
              </Button>

              <Button
                variant={confirmDialog.isDangerous ? "destructive" : "default"}
                size="sm"
                disabled={isUpdatingStatus}
                onClick={async () => {
                  const target = confirmDialog.targetStatus;
                  setConfirmDialog(null);
                  await onUpdateStatus(order.id, target);
                }}
                className="rounded-xl text-xs font-bold"
              >
                {isUpdatingStatus ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : "Đồng ý"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (typeof document === "undefined") return drawerContent;
  return createPortal(drawerContent, document.body);
}

