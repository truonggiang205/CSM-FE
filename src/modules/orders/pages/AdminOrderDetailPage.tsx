import { useCallback, useEffect, useMemo, useState } from "react";
import { getOrderAmounts } from "../../../lib/orderAmounts";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  AlertCircle,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Mail,
  Package,
  PackageCheck,
  Phone,
  Printer,
  ShoppingBag,
  Truck,
  Undo2,
  User,
} from "lucide-react";
import { getOrderDiscountLines, orderApi, Order, OrderStatus } from "../../../api/orderApi";
import { branchApi } from "../../../api/branchApi";
import { authApi } from "../../../api/authApi";
import { useAuthStore } from "../../../store/useAuthStore";
import { toast } from "../../../store/useToastStore";
import { DeliveryFailedNote, OrderStatusBadge, PaymentStatusBadge } from "../components/OrderStatusBadge";
import { changedOrderText } from "../utils/orderSync";
import {
  deliveryFailedDoneText,
  getOrderConfirmCopy,
  isAwaitingOnlinePayment,
  isPaidOrder,
  needsCodCollection,
  orderStatusDoneText,
  primaryOrderAction,
} from "../utils/orderActions";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { DeliveryInfo } from "../components/DeliveryInfo";
import { PaymentTransactions } from "../components/PaymentTransactions";
import { DeliveryFailureDialog } from "../components/DeliveryFailureDialog";
import { OrderHistory } from "../components/OrderHistory";
import { DeliveryProofDialog, DeliveryProofGallery } from "../components/DeliveryProofDialog";
import { resolveAssetUrl } from "../../../lib/assetUrl";

function formatCurrency(val: number): string {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
  }).format(val);
}

function formatDateTime(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function AdminOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const role = useAuthStore((s) => s.user?.role);
  // Nhân viên không được xem danh sách tài khoản; người nhận đã có ở mục "Giao đến"
  const canViewCustomer = role !== "STAFF";
  const canCancelPaid = role === "ADMIN" || role === "BRANCH_MANAGER";

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  // Bắt đầu giao / Đã giao bắt buộc ảnh minh chứng (đóng gói / giao hàng)
  const [proofTarget, setProofTarget] = useState<"DELIVERING" | "SHIPPED" | null>(null);
  const [reportingFailure, setReportingFailure] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    targetStatus: OrderStatus;
    title: string;
    description: string;
    confirmLabel: string;
    isDangerous?: boolean;
  } | null>(null);

  const loadOrder = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await orderApi.getOrderById(id);
      setOrder(res);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } }; message?: string };
      setError(e.response?.data?.message || e.message || "Không thể tải thông tin đơn hàng.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: () => branchApi.getBranches().catch(() => []),
    staleTime: 5 * 60 * 1000,
  });

  const { data: users = [], isLoading: loadingCustomer } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => authApi.getUsers().catch(() => []),
    enabled: canViewCustomer && Boolean(order?.user_id),
    staleTime: 5 * 60 * 1000,
  });

  const orderBranchId = order?.branch_id;
  const branchName = useMemo(() => {
    if (!orderBranchId) return "Chưa xác định";
    return branches.find((b) => b.id === orderBranchId)?.name ?? orderBranchId;
  }, [branches, orderBranchId]);

  const orderUserId = order?.user_id;
  const customer = useMemo(() => {
    if (!orderUserId) return null;
    return users.find((u) => u.id === orderUserId) ?? null;
  }, [users, orderUserId]);

  const handleCopyId = () => {
    if (!order) return;
    navigator.clipboard.writeText(order.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleStaleOrder = (latest: Order) => {
    toast.error(changedOrderText(latest));
    setOrder(latest);
    setProofTarget(null);
    setReportingFailure(false);
  };

  const openConfirm = (targetStatus: OrderStatus) => {
    if (!order) return;
    if (targetStatus === "DELIVERING" || targetStatus === "SHIPPED") {
      setProofTarget(targetStatus);
      return;
    }
    setConfirmAction({
      targetStatus,
      ...getOrderConfirmCopy(order, targetStatus),
    });
  };

  const handleExecuteStatusUpdate = async () => {
    if (!order || !confirmAction) return;
    setIsUpdating(true);
    try {
      const updated = await orderApi.updateOrderStatus(order.id, confirmAction.targetStatus);
      setOrder((prev) => (prev ? { ...prev, ...updated, status: updated.status || confirmAction.targetStatus } : updated));
      toast.success(orderStatusDoneText(order, confirmAction.targetStatus));
      setConfirmAction(null);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } }; message?: string };
      toast.error(e.response?.data?.message || e.message || "Không thể chuyển trạng thái đơn hàng.");
    } finally {
      setIsUpdating(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-9 w-48 bg-surface-soft rounded-xl" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 h-80 bg-surface rounded-2xl border border-border" />
          <div className="h-80 bg-surface rounded-2xl border border-border" />
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <Card className="p-8 rounded-2xl border border-border bg-surface text-center space-y-4 max-w-lg mx-auto my-10">
        <div className="w-12 h-12 rounded-2xl bg-danger-pastel text-danger-dark flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-foreground">Không tìm thấy đơn hàng</h2>
          <p className="text-sm text-muted">{error || "Đơn hàng không tồn tại hoặc bạn không có quyền xem."}</p>
        </div>
        <Button variant="outline" onClick={() => navigate("/admin/orders")} className="rounded-xl">
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Quay lại danh sách đơn hàng
        </Button>
      </Card>
    );
  }

  const items = order.items || [];
  const { subtotal, discount: discountAmount, total: totalAmount, shippingFee } = getOrderAmounts(order);

  return (
    <div className="space-y-5">
      {/* Thanh tiêu đề & nút quay lại */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate("/admin/orders")}
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-border bg-surface text-muted hover:text-foreground hover:border-primary/40 transition-colors shrink-0"
            aria-label="Quay lại danh sách đơn hàng"
            title="Quay lại danh sách đơn hàng"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-foreground font-mono tracking-tight">
                #{order.id.slice(0, 8)}
              </h1>
              <button
                type="button"
                onClick={handleCopyId}
                aria-label="Sao chép toàn bộ mã đơn"
                title="Sao chép toàn bộ mã đơn"
                className="p-1.5 text-muted hover:text-foreground rounded-lg hover:bg-surface-soft transition-colors"
              >
                {copied ? <Check className="w-4 h-4 text-primary" /> : <Copy className="w-4 h-4" />}
              </button>
              <OrderStatusBadge status={order.status} />
              <DeliveryFailedNote order={order} />
            </div>
            <p className="text-xs text-muted mt-0.5 tabular-nums">
              Đặt lúc {formatDateTime(order.created_at)}
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => window.print()}
          className="rounded-xl text-xs font-semibold gap-1.5 h-9"
        >
          <Printer className="w-4 h-4" />
          In hóa đơn
        </Button>
      </div>

      {/* Nội dung chính 2 cột */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Cột trái: Danh sách sản phẩm & Tổng kết & Thao tác trạng thái */}
        <div className="lg:col-span-2 space-y-5">
          {/* Danh sách sản phẩm */}
          <Card className="rounded-2xl border border-border bg-surface shadow-card overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-semibold text-foreground flex items-center gap-2">
                <Package className="w-4 h-4 text-primary" />
                Sản phẩm ({items.length})
              </h2>
            </div>

            {items.length === 0 ? (
              <p className="p-6 text-sm text-muted text-center">Không có bản ghi mặt hàng chi tiết.</p>
            ) : (
              <div className="divide-y divide-border/70">
                {items.map((item, idx) => (
                  <div key={item.id || idx} className="px-5 py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground truncate" title={item.product_name_snapshot}>
                        {item.product_name_snapshot}
                      </p>
                      <p className="text-xs text-muted mt-0.5 tabular-nums">
                        Đơn giá: {formatCurrency(Number(item.price_snapshot) || 0)} × {item.quantity}
                      </p>
                      {item.combo_items_snapshot && item.combo_items_snapshot.length > 0 && (
                        <ul className="mt-1.5 pl-3 border-l-2 border-border space-y-0.5 text-xs text-muted">
                          {item.combo_items_snapshot.map((child, cIdx) => (
                            <li key={`${child.productId}-${cIdx}`}>
                              {child.productName} × {child.quantity}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <span className="text-sm font-bold text-foreground tabular-nums shrink-0">
                      {formatCurrency((Number(item.price_snapshot) || 0) * (Number(item.quantity) || 1))}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Tổng kết tài chính */}
            <div className="px-5 py-4 bg-surface-soft/70 border-t border-border space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between text-muted">
                <span>Tạm tính tiền hàng</span>
                <span className="font-semibold text-foreground tabular-nums">{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Phí giao hàng</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {shippingFee > 0 ? formatCurrency(shippingFee) : "Miễn phí"}
                </span>
              </div>
              {getOrderDiscountLines(order, discountAmount).map((line) => (
                <div key={line.label} className="flex justify-between gap-3 text-success-dark font-medium">
                  <span>{line.label}</span>
                  <span className="font-mono font-bold tabular-nums">-{formatCurrency(line.amount)}</span>
                </div>
              ))}
              <div className="pt-2.5 border-t border-border/70 flex justify-between items-center">
                <span className="font-bold text-foreground">Tổng cộng thanh toán</span>
                <span className="text-lg font-extrabold text-primary-dark tabular-nums">
                  {formatCurrency(totalAmount)}
                </span>
              </div>
            </div>
          </Card>

          {/* Khối thao tác chuyển trạng thái */}
          <Card className="p-5 rounded-2xl border border-border bg-surface shadow-card space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Thao tác trạng thái</h2>

            {order.status === "PENDING" && (
              <div className="flex flex-wrap items-center gap-2.5">
                {isAwaitingOnlinePayment(order) ? (
                  <div className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl bg-surface-soft text-xs text-muted border border-border">
                    Chờ khách thanh toán {order.payment_method}, hệ thống sẽ tự xác nhận.
                  </div>
                ) : (
                  <Button
                    variant="default"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => openConfirm("CONFIRMED")}
                    className="rounded-xl text-xs font-semibold bg-primary hover:bg-primary-dark text-white gap-1.5 h-9 px-4"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Xác nhận đơn
                  </Button>
                )}
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isUpdating}
                  onClick={() => openConfirm("CANCELLED")}
                  className="rounded-xl text-xs font-semibold h-9 px-4"
                >
                  Hủy đơn hàng
                </Button>
              </div>
            )}

            {order.status === "CONFIRMED" && (
              <div className="flex flex-wrap items-center gap-2.5">
                {primaryOrderAction(order) && (
                  <Button
                    variant="default"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => openConfirm("DELIVERING")}
                    className="rounded-xl text-xs font-semibold bg-primary hover:bg-primary-dark text-white gap-1.5 h-9 px-4"
                  >
                    <Truck className="w-4 h-4" />
                    Bắt đầu giao
                  </Button>
                )}
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isUpdating}
                  onClick={() => openConfirm("CANCELLED")}
                  className="rounded-xl text-xs font-semibold h-9 px-4"
                >
                  Hủy đơn hàng
                </Button>
                {primaryOrderAction(order) && (
                  <p className="basis-full text-xs text-muted">Cần chụp ảnh hàng đã đóng gói trước khi bắt đầu giao.</p>
                )}
              </div>
            )}

            {(order.status === "PAID" || order.status === "DELIVERING") && (
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  variant="default"
                  size="sm"
                  disabled={isUpdating}
                  onClick={() => openConfirm(order.status === "PAID" ? "DELIVERING" : "SHIPPED")}
                  className="rounded-xl text-xs font-semibold bg-primary hover:bg-primary-dark text-white gap-1.5 h-9 px-4"
                >
                  {order.status === "PAID" ? (
                    <>
                      <Truck className="w-4 h-4" />
                      Bắt đầu giao
                    </>
                  ) : (
                    <>
                      <PackageCheck className="w-4 h-4" />
                      {primaryOrderAction(order)?.label}
                    </>
                  )}
                </Button>
                {order.status === "DELIVERING" && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => setReportingFailure(true)}
                    className="rounded-xl text-xs font-semibold gap-1.5 h-9 px-4"
                  >
                    <Undo2 className="w-4 h-4" />
                    Giao không thành công
                  </Button>
                )}
                {canCancelPaid && (
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => openConfirm("CANCELLED")}
                    className="rounded-xl text-xs font-semibold h-9 px-4"
                  >
                    {isPaidOrder(order) ? "Hủy & hoàn tiền" : "Hủy đơn hàng"}
                  </Button>
                )}
                <p className="basis-full text-xs text-muted">
                  {order.status === "PAID"
                    ? "Cần chụp ảnh hàng đã đóng gói trước khi bắt đầu giao."
                    : needsCodCollection(order)
                      ? "Giao hàng, thu đủ tiền của khách và chụp ảnh rồi mới xác nhận."
                      : "Cần chụp ảnh lúc giao cho khách trước khi xác nhận đã giao."}
                </p>
              </div>
            )}

            {(order.status === "SHIPPED" || order.status === "CANCELLED") && (
              <div className="p-3.5 rounded-xl bg-surface-soft border border-border/70 text-xs text-muted flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-primary shrink-0" />
                <span>
                  Đơn hàng đã ở trạng thái cuối ({order.status === "SHIPPED" ? "Đã giao" : "Đã hủy"}), không thể thay đổi thêm.
                </span>
              </div>
            )}
          </Card>

          {/* Ảnh minh chứng đóng gói / giao hàng */}
          <DeliveryProofGallery order={order} resolveUrl={resolveAssetUrl} />
        </div>

        {/* Cột phải: Thông tin đơn hàng & Khách hàng */}
        <div className="space-y-5">
          <Card className="p-5 rounded-2xl border border-border bg-surface shadow-card space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-foreground">Thông tin đơn hàng</h2>

            <div className="space-y-1">
              <span className="text-muted flex items-center gap-1.5 font-medium">
                <Building2 className="w-3.5 h-3.5 text-primary" /> Chi nhánh
              </span>
              <p className="text-sm font-semibold text-foreground">{branchName}</p>
            </div>

            <div className="space-y-1 pt-3 border-t border-border/60">
              <span className="text-muted flex items-center gap-1.5 font-medium">
                <Calendar className="w-3.5 h-3.5 text-primary" /> Ngày đặt hàng
              </span>
              <p className="text-sm font-semibold text-foreground tabular-nums">
                {formatDateTime(order.created_at)}
              </p>
            </div>

            <div className="space-y-1.5 pt-3 border-t border-border/60">
              <span className="text-muted flex items-center gap-1.5 font-medium">
                <CreditCard className="w-3.5 h-3.5 text-primary" /> Phương thức thanh toán
              </span>
              <p className="text-sm font-semibold text-foreground">{order.payment_method}</p>
              <div>
                <PaymentStatusBadge order={order} className="!px-2 !py-0.5 !shadow-none !text-[11px]" />
              </div>
            </div>
          </Card>

          <Card className="p-5 rounded-2xl border border-border bg-surface shadow-card space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Giao đến</h2>
            <DeliveryInfo order={order} />
          </Card>

          {order.payment_method !== "COD" && (
            <Card className="p-5 rounded-2xl border border-border bg-surface shadow-card space-y-3">
              <h2 className="text-sm font-semibold text-foreground">Giao dịch online</h2>
              <PaymentTransactions orderId={order.id} orderStatus={order.status} canRefund={canCancelPaid} />
            </Card>
          )}

          <Card className="p-5 rounded-2xl border border-border bg-surface shadow-card space-y-3">
            <h2 className="text-sm font-semibold text-foreground">Lịch sử xử lý</h2>
            <OrderHistory order={order} />
          </Card>

          {canViewCustomer && (
          <Card className="p-5 rounded-2xl border border-border bg-surface shadow-card space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              <User className="w-4 h-4 text-primary" /> Khách hàng
            </h2>

            {!order.user_id ? (
              <p className="text-sm font-semibold text-foreground">Khách lẻ tại quầy</p>
            ) : loadingCustomer ? (
              <div className="space-y-2 py-1">
                <div className="h-4 w-36 bg-surface-soft rounded animate-pulse" />
                <div className="h-3.5 w-48 bg-surface-soft rounded animate-pulse" />
              </div>
            ) : customer ? (
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-foreground">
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
              <p className="text-muted">Không có thông tin khách hàng</p>
            )}
          </Card>
          )}
        </div>
      </div>

      {proofTarget && (
        <DeliveryProofDialog
          order={order}
          target={proofTarget}
          onClose={() => setProofTarget(null)}
          onDone={(updated) => {
            toast.success(orderStatusDoneText(order, proofTarget));
            setOrder((prev) => (prev ? { ...prev, ...updated } : updated));
            setProofTarget(null);
          }}
          onStale={handleStaleOrder}
        />
      )}

      {reportingFailure && (
        <DeliveryFailureDialog
          order={order}
          onClose={() => setReportingFailure(false)}
          onDone={(updated) => {
            toast.success(deliveryFailedDoneText(order));
            setOrder(updated);
            setReportingFailure(false);
          }}
          onStale={handleStaleOrder}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        tone={confirmAction?.isDangerous ? "danger" : "default"}
        title={confirmAction?.title || ""}
        description={confirmAction?.description || ""}
        confirmLabel={confirmAction?.confirmLabel || "Xác nhận"}
        cancelLabel="Quay lại"
        loading={isUpdating}
        onConfirm={handleExecuteStatusUpdate}
        onCancel={() => {
          if (!isUpdating) setConfirmAction(null);
        }}
      />
    </div>
  );
}

export default AdminOrderDetailPage;
