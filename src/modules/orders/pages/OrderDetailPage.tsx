import React, { useState, useEffect, useCallback } from "react";
import { getOrderAmounts } from "../../../lib/orderAmounts";
import { useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Calendar,
  CreditCard,
  MapPin,
  RefreshCw,
  AlertCircle,
  XCircle,
  CreditCard as PayIcon,
  Tag,
  Star,
} from "lucide-react";
import { getOrderDiscountLines, orderApi, Order, OrderReview } from "../../../api/orderApi";
import { isPaidOrder } from "../utils/orderActions";
import { CustomerOrderProgress, CustomerOrderStatusBadge } from "../components/CustomerOrderProgress";
import { ReorderButton } from "../components/ReorderButton";
import { OrderProductReviews } from "../../reviews/components/OrderProductReviews";
import { StoreReply } from "../../reviews/components/StoreReply";
import { DeliveryInfo } from "../components/DeliveryInfo";
import { DeliveryProofGallery } from "../components/DeliveryProofDialog";
import { resolveAssetUrl } from "../../../lib/assetUrl";
import { Button } from "../../../components/ui/Button";
import { branchApi } from "../../../api/branchApi";
import { paymentApi } from "../../../api/paymentApi";
import { toast } from "../../../store/useToastStore";
import { useAuthStore } from "../../../store/useAuthStore";

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const currentUser = useAuthStore((s) => s.user);
  const [searchParams, setSearchParams] = useSearchParams();

  // Kết quả từ cổng: /orders/:id?payment=success|pending|failed|refund|invalid|error[&gateway=momo] -> báo cho khách rồi xoá tham số khỏi URL
  const paymentResult = searchParams.get("payment");
  const gatewayName = searchParams.get("gateway") === "momo" ? "MoMo" : "VNPay";
  useEffect(() => {
    if (!paymentResult) return;
    if (paymentResult === "success") {
      toast.success(`Thanh toán ${gatewayName} thành công! Cửa hàng sẽ chuẩn bị đơn cho bạn.`);
    } else if (paymentResult === "pending") {
      toast.info(`${gatewayName} đang xử lý giao dịch. Đơn sẽ tự cập nhật khi có kết quả.`);
    } else if (paymentResult === "failed") {
      toast.error(`Giao dịch ${gatewayName} chưa thành công hoặc đã bị huỷ. Bạn có thể bấm "Thanh toán lại".`);
    } else if (paymentResult === "refund") {
      toast.error("Đã nhận tiền nhưng đơn hàng đã huỷ trước đó. Cửa hàng sẽ hoàn lại tiền cho bạn.");
    } else if (paymentResult === "invalid") {
      toast.error(`Không xác thực được kết quả từ ${gatewayName} (sai chữ ký). Đơn hàng chưa được ghi nhận thanh toán.`);
    } else {
      toast.error(`Có lỗi khi ghi nhận thanh toán ${gatewayName}. Vui lòng liên hệ cửa hàng nếu tài khoản đã bị trừ tiền.`);
    }
    const next = new URLSearchParams(searchParams);
    next.delete("payment");
    next.delete("gateway");
    setSearchParams(next, { replace: true });
  }, [paymentResult, gatewayName, searchParams, setSearchParams]);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Polling kết quả thanh toán mô phỏng (2s/lần, tối đa 10 lần)
  const [isPolling, setIsPolling] = useState(false);
  const [pollCount, setPollCount] = useState(0);
  const [pollingExhausted, setPollingExhausted] = useState(false);
  const pollingTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modal huỷ đơn
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");

  // Nút thanh toán lại
  const [isPaying, setIsPaying] = useState(false);

  // Đánh giá đơn hàng
  const [existingReview, setExistingReview] = useState<OrderReview | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState("");

  const stopPolling = useCallback(() => {
    if (pollingTimeoutRef.current) {
      clearTimeout(pollingTimeoutRef.current);
      pollingTimeoutRef.current = null;
    }
    setIsPolling(false);
  }, []);

  const startPolling = useCallback((initialOrder: Order) => {
    // Chỉ kích hoạt tự động refetch đối với đơn thanh toán online đang ở trạng thái PENDING
    if (initialOrder.payment_method === "COD" || initialOrder.status !== "PENDING") {
      stopPolling();
      return;
    }

    stopPolling();
    setIsPolling(true);
    setPollingExhausted(false);
    setPollCount(1);

    let count = 1;

    const poll = async () => {
      if (!id) return;
      try {
        const latest = await orderApi.getMyOrderById(id);
        setOrder(latest);

        if (latest.status !== "PENDING") {
          // Trạng thái đã chuyển sang PAID / CONFIRMED / CANCELLED -> Dừng polling ngay lập tức
          stopPolling();
          return;
        }

        if (count >= 10) {
          // Đã hết 10 lần refetch mà vẫn PENDING -> Dừng polling và hiển thị thông báo
          stopPolling();
          setPollingExhausted(true);
          return;
        }

        count += 1;
        setPollCount(count);
        pollingTimeoutRef.current = setTimeout(poll, 2000);
      } catch (err) {
        console.error("Lỗi khi kiểm tra trạng thái đơn:", err);
        if (count >= 10) {
          stopPolling();
          setPollingExhausted(true);
        } else {
          count += 1;
          setPollCount(count);
          pollingTimeoutRef.current = setTimeout(poll, 2000);
        }
      }
    };

    pollingTimeoutRef.current = setTimeout(poll, 2000);
  }, [id, stopPolling]);

  const fetchOrderDetail = useCallback(async (withPolling = true) => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await orderApi.getMyOrderById(id);
      setOrder(data);
      if (isPaidOrder(data)) {
        const rev = await orderApi.getOrderReview(id);
        setExistingReview(rev);
      }
      if (withPolling) {
        startPolling(data);
      }
    } catch (err: any) {
      setOrder(null);
      const status = err.response?.status;
      if (status === 404 || status === 403) {
        // Trang này chỉ dành cho chủ đơn: đơn của tài khoản khác cũng báo "không tìm thấy"
        setError("Mã đơn hàng không tồn tại hoặc không thuộc tài khoản đang đăng nhập.");
      } else {
        const msg = err.response?.data?.message || err.message || "Không thể tải thông tin đơn hàng.";
        setError(typeof msg === "string" ? msg : JSON.stringify(msg));
      }
    } finally {
      setLoading(false);
    }
  }, [id, startPolling]);

  // Tên chi nhánh xử lý đơn (thay cho mã "br-03")
  const branchId = order?.branch_id;
  const { data: branch } = useQuery({
    queryKey: ["branch", branchId],
    queryFn: () => branchApi.getBranchById(branchId as string),
    enabled: !!branchId,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  // Đơn online đã huỷ: cho khách biết tiền đang chờ hoàn hay đã hoàn
  const { data: refund } = useQuery({
    queryKey: ["my-refund", order?.id],
    queryFn: () => paymentApi.getMyRefund(order!.id),
    enabled: order?.status === "CANCELLED" && order.payment_method !== "COD",
    refetchInterval: 60_000,
  });

  // Tự động tải lại khi trang được mount (kể cả khi vừa redirect từ cổng thanh toán mô phỏng quay về)
  // Đổi tài khoản (vd. đăng nhập ở tab khác) thì tải lại để BE kiểm tra lại chủ đơn
  const currentUserId = currentUser?.id;
  useEffect(() => {
    fetchOrderDetail(true);
    return () => {
      stopPolling();
    };
  }, [fetchOrderDetail, stopPolling, currentUserId]);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
    }).format(val);
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return new Intl.DateTimeFormat("vi-VN", {
        dateStyle: "full",
        timeStyle: "short",
      }).format(d);
    } catch {
      return dateStr;
    }
  };

  // Xử lý Huỷ đơn hàng khi đang PENDING
  const handleConfirmCancel = async () => {
    if (!order) return;
    stopPolling();
    setIsCancelling(true);
    setCancelError("");
    try {
      const updated = await orderApi.updateOrderStatus(order.id, "CANCELLED");
      setOrder(updated);
      setIsCancelModalOpen(false);
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Huỷ đơn hàng thất bại.";
      setCancelError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setIsCancelling(false);
    }
  };

  // Xử lý Thanh toán lại đối với đơn online còn PENDING
  const handleRetryPayment = async () => {
    if (!order) return;
    stopPolling();
    setIsPaying(true);
    try {
      const res = await orderApi.createPayment({
        orderId: order.id,
        method: order.payment_method,
      });

      if (res.paymentUrl) {
        window.location.href = res.paymentUrl;
      } else {
        toast.error("Không nhận được đường dẫn thanh toán từ cổng thanh toán. Vui lòng thử lại.");
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Lỗi tạo link thanh toán lại.";
      toast.error(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setIsPaying(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-12 max-w-4xl space-y-6">
        <div className="h-8 bg-surface-soft rounded-xl w-48 animate-pulse" />
        <div className="bg-surface rounded-3xl border border-border p-8 shadow-card space-y-6 animate-pulse">
          <div className="h-10 bg-surface-soft rounded-2xl w-2/3" />
          <div className="h-32 bg-surface-soft rounded-2xl" />
          <div className="h-40 bg-surface-soft rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="container mx-auto px-4 py-16 text-center max-w-md">
        <div className="w-16 h-16 rounded-3xl bg-danger-pastel border border-danger/30 flex items-center justify-center text-danger-dark mx-auto mb-4">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-foreground">Không tìm thấy đơn hàng</h2>
        <p className="text-muted text-xs sm:text-sm mt-1">{error || "Mã đơn hàng không tồn tại hoặc bạn không có quyền xem."}</p>
        <div className="flex gap-3 justify-center mt-6">
          <Button variant="outline" onClick={() => navigate(-1)}>Quay lại</Button>
          <Button asChild><Link to="/orders">Danh sách đơn của tôi</Link></Button>
        </div>
      </div>
    );
  }

  const { subtotal, discount, shippingFee } = getOrderAmounts(order);
  const isCancelled = order.status === "CANCELLED";
  const canReview = order.status === "SHIPPED";
  const canCancel = order.status === "PENDING";
  const canRetryPayment = order.payment_method !== "COD" && order.status === "PENDING";

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl space-y-6">
      {/* Nút quay lại */}
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="sm" asChild className="text-xs font-semibold -ml-3">
          <Link to="/orders">
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Tất cả đơn hàng của tôi
          </Link>
        </Button>

        <div className="flex items-center gap-2">
          {(order.status === "SHIPPED" || isCancelled) && <ReorderButton order={order} className="text-xs font-semibold" />}
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchOrderDetail(true)}
            className="text-xs font-semibold gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới trạng thái
          </Button>
        </div>
      </div>

      {/* Banner tự động kiểm tra kết quả thanh toán mô phỏng */}
      {isPolling && (
        <div className="p-3.5 rounded-2xl bg-primary-tint/70 border border-primary/25 text-primary-dark text-xs flex items-center justify-between shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2.5 font-medium">
            <RefreshCw className="w-4 h-4 animate-spin text-primary shrink-0" />
            <span>Đang tự động đồng bộ kết quả thanh toán với cổng thanh toán (lần {pollCount}/10)...</span>
          </div>
          <span className="text-[11px] text-muted font-mono hidden sm:inline">Chu kỳ 2s</span>
        </div>
      )}

      {/* Thông báo khi hết lượt polling mà đơn vẫn PENDING */}
      {pollingExhausted && order.status === "PENDING" && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/40 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-3 shadow-xs animate-in fade-in">
          <AlertCircle className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold text-sm">Chưa nhận được cập nhật từ cổng thanh toán</p>
            <p className="leading-relaxed">
              Hệ thống đã tự động kiểm tra 10 lần nhưng đơn hàng vẫn ở trạng thái <b>Chờ thanh toán (PENDING)</b>. Nếu bạn vừa bấm xác nhận thanh toán thành công, vui lòng bấm nút <b>"Làm mới trạng thái"</b> bên trên sau ít phút hoặc sử dụng nút <b>"Thanh toán lại"</b> nếu giao dịch bị gián đoạn.
            </p>
          </div>
        </div>
      )}

      {/* Main Order Card */}
      <div className="bg-surface rounded-3xl border border-border p-6 sm:p-8 shadow-card space-y-8">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-6 border-b border-border/80">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl sm:text-2xl font-mono font-bold text-foreground">
                #{order.id}
              </h1>
              <CustomerOrderStatusBadge order={order} />
            </div>
            <p className="text-xs text-muted mt-1.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              Đặt lúc: {formatDate(order.created_at)}
            </p>
          </div>

          <div className="text-left sm:text-right">
            <span className="text-xs text-muted block">Tổng giá trị đơn hàng</span>
            <span className="text-2xl font-extrabold text-primary-dark">
              {formatCurrency(order.total_amount)}
            </span>
          </div>
        </div>

        {/* Tiến trình đơn cho khách: Đã đặt -> Shop đã nhận -> Đang giao -> Đã giao */}
        {isCancelled ? (
          <div className="p-4 rounded-2xl bg-danger-pastel border border-danger/30 text-danger-dark flex items-center gap-3">
            <XCircle className="w-6 h-6 shrink-0 text-danger-dark" />
            <div>
              <p className="font-bold text-sm">Đơn hàng này đã bị huỷ</p>
              <p className="text-xs mt-0.5">
                Các sản phẩm trong đơn đã được giải phóng tồn kho về chi nhánh.
              </p>
              {refund?.status && (
                <p className="text-xs mt-0.5" data-testid="refund-status">
                  {refund.status === "REFUNDED" ? (
                    <>
                      Cửa hàng đã hoàn <b>{formatCurrency(refund.amount)}</b> cho bạn
                      {refund.refundedAt ? ` lúc ${new Date(refund.refundedAt).toLocaleString("vi-VN")}` : ""}.
                    </>
                  ) : (
                    <>
                      Bạn đã trả <b>{formatCurrency(refund.amount)}</b> cho đơn này. Cửa hàng sẽ liên hệ để hoàn tiền cho bạn.
                    </>
                  )}
                </p>
              )}
              {order.voucher_code && (
                <p className="text-xs mt-0.5">
                  Mã giảm giá <b className="font-mono">{order.voucher_code}</b> đã được hoàn lại, bạn có thể dùng lại khi đặt đơn mới.
                </p>
              )}
            </div>
          </div>
        ) : (
          <CustomerOrderProgress order={order} />
        )}

        {/* Ảnh minh chứng shop chụp lúc đóng gói và lúc giao xong */}
        <DeliveryProofGallery order={order} resolveUrl={resolveAssetUrl} />

        {/* Thông tin đơn hàng & Chi nhánh */}
        <div className="grid sm:grid-cols-2 gap-4 p-5 rounded-2xl bg-surface-soft border border-border/80 text-xs sm:text-sm">
          <div className="space-y-1.5">
            <span className="text-muted text-[11px] uppercase font-bold tracking-wider">Thông tin nhận hàng</span>
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <MapPin className="w-4 h-4 text-primary shrink-0" />
              <span>Chi nhánh xử lý: <b>{branch?.name || order.branch_id}</b></span>
            </div>
            {branch?.address && <p className="text-muted text-xs pl-6">{branch.address}</p>}
            <div className="pt-1.5">
              <DeliveryInfo order={order} />
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-muted text-[11px] uppercase font-bold tracking-wider">Phương thức thanh toán</span>
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <CreditCard className="w-4 h-4 text-primary shrink-0" />
              <span>Hình thức: <b>{order.payment_method}</b></span>
            </div>
            <p className="text-muted text-xs pl-6">
              {order.payment_method === "COD"
                ? "Thanh toán bằng tiền mặt khi nhận hàng tại cửa hàng/shipper."
                : order.payment_method === "ATM"
                  ? "Thanh toán qua cổng VNPay (môi trường thử nghiệm)."
                  : order.payment_method === "MOMO"
                    ? "Thanh toán qua cổng MoMo (môi trường thử nghiệm)."
                    : "Thanh toán qua cổng mô phỏng của CSM."}
            </p>
          </div>
        </div>

        {/* Bảng danh sách sản phẩm */}
        <div className="space-y-3">
          <h3 className="font-bold text-base text-foreground">Danh sách món hàng</h3>
          <div className="border border-border rounded-2xl overflow-hidden shadow-xs">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-surface-soft text-[11px] font-semibold text-muted uppercase border-b border-border">
                <tr>
                  <th className="px-3 sm:px-5 py-3.5">Sản phẩm</th>
                  <th className="hidden sm:table-cell px-5 py-3.5 text-center">Đơn giá</th>
                  <th className="px-3 sm:px-5 py-3.5 text-center">Số lượng</th>
                  <th className="px-3 sm:px-5 py-3.5 text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {order.items.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-soft/40 transition-colors">
                    <td className="px-3 sm:px-5 py-4 font-semibold text-foreground">
                      <div className="flex items-start gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-primary-tint/60 text-primary flex items-center justify-center text-xs shrink-0">
                          {item.item_type === "COMBO" ? "🎁" : "☕"}
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {item.item_type === "COMBO" && (
                              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-accent-tint text-accent-dark border border-accent/30 uppercase">
                                Combo
                              </span>
                            )}
                            <span>{item.product_name_snapshot}</span>
                          </div>
                          <p className="sm:hidden text-[11px] font-normal text-muted mt-0.5">{formatCurrency(item.price_snapshot)}</p>
                          {item.item_type === "COMBO" && item.combo_items_snapshot && item.combo_items_snapshot.length > 0 && (
                            <p className="text-[11px] font-normal text-muted mt-0.5">
                              Gồm: {item.combo_items_snapshot.map((ci) => `${ci.quantity}x ${ci.productName}`).join(" + ")}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="hidden sm:table-cell px-5 py-4 text-center text-muted font-medium">
                      {formatCurrency(item.price_snapshot)}
                    </td>
                    <td className="px-3 sm:px-5 py-4 text-center font-bold text-foreground">
                      x{item.quantity}
                    </td>
                    <td className="px-3 sm:px-5 py-4 text-right font-extrabold text-primary-dark">
                      {formatCurrency(item.price_snapshot * item.quantity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="bg-surface-soft/50 border-t border-border px-3 sm:px-5 py-3.5 space-y-2.5 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Tạm tính hàng hóa</dt>
                <dd className="font-semibold text-foreground tabular-nums">{formatCurrency(subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Phí giao hàng</dt>
                <dd className="font-semibold text-foreground tabular-nums">
                  {shippingFee > 0 ? formatCurrency(shippingFee) : "Miễn phí"}
                </dd>
              </div>
              {getOrderDiscountLines(order, discount).map((line) => (
                <div key={line.label} className="flex justify-between gap-3 font-semibold text-success-dark">
                  <dt className="inline-flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5" />
                    {line.label}
                  </dt>
                  <dd className="tabular-nums">-{formatCurrency(line.amount)}</dd>
                </div>
              ))}
              <div className="flex justify-between items-center gap-3 pt-2.5 border-t border-border/60 font-bold">
                <dt className="text-foreground">Tổng thanh toán</dt>
                <dd className="text-base font-extrabold text-primary-dark tabular-nums">{formatCurrency(order.total_amount)}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Nút hành động dành cho khách hàng */}
        {(canCancel || canRetryPayment) && (
          <div className="pt-4 border-t border-border flex flex-col sm:flex-row gap-3 justify-end">
            {canCancel && (
              <Button
                variant="outline"
                className="text-danger-dark border-danger/30 hover:bg-danger-pastel/60 text-xs font-semibold"
                onClick={() => setIsCancelModalOpen(true)}
              >
                <XCircle className="w-4 h-4 mr-1.5" />
                Huỷ đơn hàng này
              </Button>
            )}

            {canRetryPayment && (
              <Button
                disabled={isPaying}
                onClick={handleRetryPayment}
                className="shadow-sm text-xs font-semibold"
              >
                {isPaying ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Đang kết nối cổng thanh toán...
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <PayIcon className="w-4 h-4" />
                    Thanh toán lại ({order.payment_method}) &rarr;
                  </span>
                )}
              </Button>
            )}
          </div>
        )}
      </div>

      {order.status === "SHIPPED" && <OrderProductReviews order={order} />}

      {/* Đánh giá đơn hàng: viết được khi đã giao, đánh giá gửi từ trước vẫn hiện */}
      {(canReview || existingReview) && (
        <div className="bg-surface rounded-3xl border border-border p-6 shadow-card space-y-4">
          <h3 className="font-bold text-base text-foreground flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
            <span>Đánh giá trải nghiệm đơn hàng</span>
          </h3>

          {existingReview ? (
            <div className="p-4 rounded-2xl bg-surface-soft border border-border/80 space-y-2">
              <div className="flex items-center gap-1 text-amber-400">
                {Array.from({ length: existingReview.rating }).map((_, idx) => (
                  <Star key={idx} className="w-4 h-4 fill-current" />
                ))}
                <span className="text-xs font-bold text-foreground ml-2">
                  Cảm ơn bạn đã đánh giá!
                </span>
              </div>
              <p className="text-xs sm:text-sm text-foreground italic">&ldquo;{existingReview.comment}&rdquo;</p>
              <StoreReply text={existingReview.admin_reply} />
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!id || !reviewComment.trim()) return;
                setReviewError("");
                setIsSubmittingReview(true);
                try {
                  const created = await orderApi.submitOrderReview(id, {
                    rating: reviewRating,
                    comment: reviewComment.trim(),
                  });
                  setExistingReview(created);
                } catch (err: any) {
                  const msg = err.response?.data?.message || err.message || "Không thể gửi đánh giá";
                  setReviewError(Array.isArray(msg) ? msg.join(", ") : msg);
                } finally {
                  setIsSubmittingReview(false);
                }
              }}
              className="space-y-3"
            >
              {reviewError && (
                <div className="p-2.5 rounded-xl bg-danger-pastel text-danger-dark text-xs">{reviewError}</div>
              )}
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    className="p-1 cursor-pointer"
                    aria-label={`${star} sao`}
                  >
                    <Star
                      className={`w-6 h-6 ${
                        star <= reviewRating ? "text-amber-400 fill-amber-400" : "text-border"
                      }`}
                    />
                  </button>
                ))}
              </div>
              <textarea
                required
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Chia sẻ cảm nhận của bạn về món ăn và tốc độ giao hàng..."
                className="w-full rounded-2xl border border-border bg-surface-soft p-3 text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <Button type="submit" disabled={isSubmittingReview} className="rounded-2xl text-xs font-semibold">
                {isSubmittingReview ? "Đang gửi..." : "Gửi đánh giá"}
              </Button>
            </form>
          )}
        </div>
      )}

      {/* Modal xác nhận huỷ đơn */}
      {isCancelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
          <div className="bg-surface rounded-3xl border border-border p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-danger-pastel border border-danger/30 flex items-center justify-center text-danger-dark">
              <XCircle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-lg font-bold text-foreground">Xác nhận huỷ đơn hàng?</h3>
              <p className="text-muted text-xs sm:text-sm mt-1.5 leading-relaxed">
                Đơn hàng <b>#{order.id}</b> đang ở trạng thái Chờ thanh toán. Sau khi huỷ, số lượng giữ hàng trong kho sẽ được hoàn trả lại ngay lập tức.
              </p>
              {order.voucher_code && (
                <p className="mt-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                  Mã giảm giá <b className="font-mono">{order.voucher_code}</b> sẽ được hoàn lại vào tài khoản của bạn để dùng cho đơn sau
                  (nếu mã vẫn còn trong thời gian áp dụng).
                </p>
              )}
            </div>

            {cancelError && (
              <div className="p-3 rounded-xl bg-danger-pastel text-danger-dark text-xs">
                {cancelError}
              </div>
            )}

            <div className="flex gap-3 justify-end pt-2">
              <Button
                variant="outline"
                disabled={isCancelling}
                onClick={() => setIsCancelModalOpen(false)}
              >
                Đóng
              </Button>
              <Button
                variant="destructive"
                disabled={isCancelling}
                onClick={handleConfirmCancel}
              >
                {isCancelling ? "Đang huỷ..." : "Đồng ý huỷ đơn"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default OrderDetailPage;
