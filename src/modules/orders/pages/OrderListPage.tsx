import { useState, useEffect, useCallback, useMemo } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Search,
  AlertCircle,
  CheckCircle2,
  Package,
  XCircle,
  X,
  Eye,
  ShoppingBag,
  Clock,
  CreditCard,
  Truck,
  RotateCcw,
  Building2,
  PackageCheck,
  Undo2,
} from "lucide-react";
import { useAuthStore } from "../../../store/useAuthStore";
import { REFUND_REQUIRED_QUERY_KEY } from "../../../api/paymentApi";
import { orderApi, Order, OrderStats, OrderStatus, Paginated, PaymentMethod } from "../../../api/orderApi";
import { branchApi } from "../../../api/branchApi";
import { Branch } from "../../../types/branch";
import { DeliveryFailedNote, OrderStatusBadge } from "../components/OrderStatusBadge";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { RefundRequiredList } from "../components/RefundRequiredList";
import { DeliveryFailureDialog } from "../components/DeliveryFailureDialog";
import { DeliveryProofDialog } from "../components/DeliveryProofDialog";
import { DateRangePicker } from "../../../components/ui/DateTimePicker";
import { FilterSelect, FilterSelectOption } from "../../../components/ui/FilterSelect";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { PageHeader } from "../../../components/admin/PageHeader";
import { RowActionsMenu, type RowAction } from "../../../components/admin/RowActionsMenu";
import { OPEN_ORDER_STATUSES, deliveryFailedDoneText, getOrderConfirmCopy, orderStatusDoneText, primaryOrderAction } from "../utils/orderActions";
import { changedOrderText } from "../utils/orderSync";
import { formatDateVN } from "../../../lib/datetime";
import { toast } from "../../../store/useToastStore";

type AuthUser = NonNullable<ReturnType<typeof useAuthStore.getState>["user"]>;

const STATUS_TABS = [
  { value: "ALL", label: "Tất cả" },
  { value: "TODO", label: "Cần xử lý" },
  { value: "PENDING", label: "Chờ thanh toán" },
  { value: "CONFIRMED", label: "Đã xác nhận" },
  { value: "PAID", label: "Đã thanh toán" },
  { value: "DELIVERING", label: "Đang giao" },
  { value: "SHIPPED", label: "Đã giao" },
  { value: "CANCELLED", label: "Đã hủy" },
] as const;

const PAYMENT_OPTIONS: readonly FilterSelectOption<"ALL" | PaymentMethod>[] = [
  { value: "ALL", label: "Tất cả PTTT" },
  { value: "COD", label: "COD (Tiền mặt)" },
  { value: "MOMO", label: "Ví MoMo" },
  { value: "ZALOPAY", label: "ZaloPay" },
  { value: "ATM", label: "Thẻ ATM / VNPay" },
];

const formatTimeOnly = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export function OrderListPage() {
  const { user } = useAuthStore();

  if (!user || user.role === "CUSTOMER") {
    return <Navigate to="/unauthorized" replace />;
  }

  return <OrderListContent user={user} />;
}

const EMPTY_STATS: OrderStats = {
  ALL: 0,
  UNPAID: 0,
  PENDING: 0,
  CONFIRMED: 0,
  PAID: 0,
  DELIVERING: 0,
  SHIPPED: 0,
  CANCELLED: 0,
};

type QueryFilters = {
  branchId?: string;
  paymentMethod?: PaymentMethod;
  search?: string;
  fromDate?: string;
  toDate?: string;
};

function OrderListContent({ user }: { user: AuthUser }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const isAdmin = user.role === "ADMIN";
  const canCancelPaid = user.role === "ADMIN" || user.role === "BRANCH_MANAGER";
  const userBranchId = user.branch_id;

  const statusFilter = searchParams.get("status") || "ALL";
  const branchFilter = isAdmin ? searchParams.get("branchId") || "ALL" : userBranchId || "ALL";
  const rawPayment = searchParams.get("paymentMethod");
  const paymentFilter: "ALL" | PaymentMethod =
    rawPayment === "COD" || rawPayment === "MOMO" || rawPayment === "ZALOPAY" || rawPayment === "ATM"
      ? rawPayment
      : "ALL";
  const searchQuery = searchParams.get("search") || "";
  const fromDate = searchParams.get("fromDate") || "";
  const toDate = searchParams.get("toDate") || "";
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const rawLimit = Number(searchParams.get("limit"));
  const pageSize = [10, 20, 50].includes(rawLimit) ? rawLimit : 10;

  const [searchInput, setSearchInput] = useState(searchQuery);

  const [data, setData] = useState<Paginated<Order> | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Số đơn theo trạng thái do BE đếm (GET /orders/stats), không phải tải hết đơn về để đếm
  const [statusCounts, setStatusCounts] = useState<OrderStats>(EMPTY_STATS);

  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  // Bắt đầu giao / Đã giao bắt buộc ảnh minh chứng: mở hộp thoại tải ảnh thay cho hộp thoại xác nhận
  const [proofDialog, setProofDialog] = useState<{ order: Order; target: "DELIVERING" | "SHIPPED" } | null>(null);
  const [failureOrder, setFailureOrder] = useState<Order | null>(null);
  const [actionConfirm, setActionConfirm] = useState<{
    order: Order;
    targetStatus: OrderStatus;
    title: string;
    description: string;
    confirmLabel: string;
    isDangerous?: boolean;
  } | null>(null);
  const showToast = (text: string, type: "success" | "error" = "success") => {
    if (type === "error") toast.error(text);
    else toast.success(text);
  };

  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  const updateQueryParam = useCallback(
    (updates: Record<string, string | number | null>) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(updates).forEach(([key, val]) => {
        if (
          val === null ||
          val === "" ||
          (key === "status" && val === "ALL") ||
          (key === "branchId" && val === "ALL") ||
          (key === "paymentMethod" && val === "ALL") ||
          (key === "page" && val === 1) ||
          (key === "limit" && val === 10)
        ) {
          next.delete(key);
        } else {
          next.set(key, String(val));
        }
      });
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  useEffect(() => {
    branchApi.getBranches().then(setBranches).catch(() => {});
  }, []);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError(null);

    if (fromDate && toDate && new Date(fromDate) > new Date(toDate)) {
      setError("Khoảng ngày không hợp lệ: Từ ngày phải trước hoặc bằng Đến ngày.");
      setLoading(false);
      return;
    }

    try {
      // Bộ lọc chung cho danh sách và ô thống kê (trừ trạng thái)
      const filters: QueryFilters = {};
      if (isAdmin && branchFilter !== "ALL") filters.branchId = branchFilter;
      if (paymentFilter !== "ALL") filters.paymentMethod = paymentFilter;
      if (searchQuery.trim()) filters.search = searchQuery.trim();
      if (fromDate) filters.fromDate = new Date(fromDate).toISOString();
      if (toDate) {
        const d = new Date(toDate);
        d.setHours(23, 59, 59, 999);
        filters.toDate = d.toISOString();
      }

      // Tab "Chờ thanh toán" = đơn online chờ cổng (PENDING) + đơn COD chưa thu tiền (FE #92)
      const listParams =
        statusFilter === "PENDING"
          ? { ...filters, page, limit: pageSize, paymentState: "UNPAID" as const }
          : statusFilter === "TODO"
          ? { ...filters, page, limit: pageSize, statuses: OPEN_ORDER_STATUSES.join(",") }
          : { ...filters, page, limit: pageSize, ...(statusFilter !== "ALL" ? { status: statusFilter as OrderStatus } : {}) };

      const [res, stats] = await Promise.all([
        orderApi.getAllOrders(listParams),
        orderApi.getOrderStats(filters).catch(() => EMPTY_STATS),
      ]);

      setData(res);
      setStatusCounts(stats);
      queryClient.invalidateQueries({ queryKey: ["admin-nav", "pending-orders"] });
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Không thể tải danh sách đơn hàng quản trị.";
      setError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, statusFilter, branchFilter, paymentFilter, searchQuery, fromDate, toDate, isAdmin, queryClient]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);


  const formatCurrency = (val: number) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val);

  // Sau khi đổi trạng thái thành công (kể cả qua hộp thoại ảnh minh chứng): báo, cập nhật bảng
  const applyUpdatedOrder = async (order: Order, updated: Order, targetStatus: OrderStatus) => {
    showToast(orderStatusDoneText(order, targetStatus));
    setData((prev) => {
      if (!prev) return null;
      return { ...prev, items: prev.items.map((o) => (o.id === updated.id ? updated : o)) };
    });
    setActionConfirm(null);
    setProofDialog(null);
    if (targetStatus === "CANCELLED") queryClient.invalidateQueries({ queryKey: REFUND_REQUIRED_QUERY_KEY });
    await fetchOrders();
  };

  const executeStatusUpdate = async (order: Order, targetStatus: OrderStatus) => {
    setIsUpdatingStatus(true);
    try {
      const updated = await orderApi.updateOrderStatus(order.id, targetStatus);
      await applyUpdatedOrder(order, updated, targetStatus);
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Cập nhật trạng thái thất bại.";
      showToast(typeof msg === "string" ? msg : JSON.stringify(msg), "error");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleStaleOrder = (latest: Order) => {
    showToast(changedOrderText(latest), "error");
    setProofDialog(null);
    setFailureOrder(null);
    fetchOrders();
  };

  const openConfirm = (order: Order, targetStatus: OrderStatus) => {
    if (targetStatus === "DELIVERING" || targetStatus === "SHIPPED") {
      setProofDialog({ order, target: targetStatus });
      return;
    }
    setActionConfirm({ order, targetStatus, ...getOrderConfirmCopy(order, targetStatus) });
  };

  const branchNameOf = (id: string) => branches.find((b) => b.id === id)?.name ?? id;
  const branchOptions = useMemo<FilterSelectOption[]>(
    () => [
      { value: "ALL", label: "Tất cả chi nhánh" },
      ...branches.map((b) => ({ value: b.id, label: b.name })),
    ],
    [branches],
  );
  const showBranchColumn = isAdmin && branchFilter === "ALL";
  const hasFilters = Boolean(
    searchQuery ||
      fromDate ||
      toDate ||
      statusFilter !== "ALL" ||
      paymentFilter !== "ALL" ||
      (isAdmin && branchFilter !== "ALL"),
  );

  // Lọc trạng thái / PTTT / chưa thanh toán đều làm ở BE nên phân trang luôn chính xác
  const displayedOrders = { items: data?.items ?? [], total: data?.total ?? 0 };

  const resetAllFilters = () => {
    setSearchInput("");
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const buildOrderActions = (order: Order): RowAction[] => {
    const primary = primaryOrderAction(order);
    const canCancel =
      order.status === "PENDING" ||
      order.status === "CONFIRMED" ||
      ((order.status === "PAID" || order.status === "DELIVERING") && canCancelPaid);

    const actions: RowAction[] = [
      { label: "Xem chi tiết", icon: Eye, onClick: () => navigate(`/admin/orders/${order.id}`) },
    ];
    if (primary) {
      actions.push({
        label: primary.label,
        icon:
          primary.target === "DELIVERING"
            ? Truck
            : primary.target === "SHIPPED"
              ? PackageCheck
              : CheckCircle2,
        disabled: isUpdatingStatus,
        onClick: () => openConfirm(order, primary.target),
      });
    }
    if (order.status === "DELIVERING") {
      actions.push({
        label: "Giao không thành công…",
        icon: Undo2,
        disabled: isUpdatingStatus,
        onClick: () => setFailureOrder(order),
      });
    }
    if (canCancel) {
      actions.push({
        label: "Hủy đơn…",
        icon: XCircle,
        danger: true,
        disabled: isUpdatingStatus,
        onClick: () => openConfirm(order, "CANCELLED"),
      });
    }
    return actions;
  };

  return (
    <div className="space-y-6">

      <PageHeader
        title="Quản lý đơn hàng"
        subtitle={
          !isAdmin && userBranchId
            ? `Theo dõi và xử lý đơn hàng tại ${branchNameOf(userBranchId)}`
            : "Theo dõi và xử lý tất cả đơn hàng của hệ thống"
        }
      />

      {/* 7 thẻ thống kê nhanh (BE đếm theo đúng bộ lọc đang chọn) */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5 border border-border shadow-card bg-surface rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-muted text-xs">
            <span className="font-bold">Tổng đơn hàng</span>
            <ShoppingBag className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-foreground">
            {loading ? <Skeleton className="h-7 w-14" /> : statusCounts.ALL.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-warning/30 shadow-card bg-warning-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-warning-dark text-xs">
            <span className="font-bold">Chờ thanh toán</span>
            <Clock className="w-4 h-4 text-warning-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-warning-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : statusCounts.UNPAID.toLocaleString("vi-VN")}
          </div>
          <p className="text-[11px] text-warning-dark leading-tight">Online chờ trả + COD chưa thu</p>
        </Card>

        <Card className="p-4 sm:p-5 border border-info/30 shadow-card bg-info-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-info-dark text-xs">
            <span className="font-bold">Đã xác nhận</span>
            <CheckCircle2 className="w-4 h-4 text-info-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-info-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : statusCounts.CONFIRMED.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-primary/25 shadow-card bg-primary-tint/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-primary-dark text-xs">
            <span className="font-bold">Đã thanh toán</span>
            <CreditCard className="w-4 h-4 text-primary-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-primary-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : statusCounts.PAID.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-info/30 shadow-card bg-pastel-sky/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-info-dark text-xs">
            <span className="font-bold">Đang giao</span>
            <Truck className="w-4 h-4 text-info-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-info-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : statusCounts.DELIVERING.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-success/30 shadow-card bg-pastel-mint/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-success-dark text-xs">
            <span className="font-bold">Đã giao</span>
            <PackageCheck className="w-4 h-4 text-success-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-success-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : statusCounts.SHIPPED.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-danger/30 shadow-card bg-danger-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-danger-dark text-xs">
            <span className="font-bold">Đã hủy</span>
            <XCircle className="w-4 h-4 text-danger-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-danger-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : statusCounts.CANCELLED.toLocaleString("vi-VN")}
          </div>
        </Card>
      </div>

      {canCancelPaid && (
        <RefundRequiredList branchId={branchFilter === "ALL" ? undefined : branchFilter} branchNameOf={branchNameOf} />
      )}

      {/* Bộ lọc trạng thái bên ngoài khung */}
      <div
        className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
        role="tablist"
        aria-label="Lọc đơn theo trạng thái"
      >
        {STATUS_TABS.map((tab) => {
          const isActive = statusFilter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => updateQueryParam({ status: tab.value, page: 1 })}
              className={`flex items-center px-3.5 py-1.5 rounded-2xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                isActive
                  ? "bg-primary text-white shadow-xs ring-2 ring-primary/20"
                  : "bg-surface hover:bg-surface-soft text-muted hover:text-foreground border border-border/70"
              }`}
            >
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-danger-pastel border border-danger/30 text-danger-dark text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Khung tìm kiếm, bộ lọc và bảng đơn hàng */}
      <Card className="p-4 bg-surface border-border rounded-2xl space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5 justify-start">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateQueryParam({ search: searchInput.trim(), page: 1 });
            }}
            className="relative flex-1 min-w-[220px] max-w-sm"
          >
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
            <Input
              type="text"
              placeholder="Tìm mã đơn hàng..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9 pr-9 h-10 rounded-xl text-xs bg-surface-soft"
              aria-label="Tìm theo mã đơn"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  updateQueryParam({ search: null, page: 1 });
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-muted hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
                aria-label="Xoá từ khoá"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>

          {isAdmin && (
            <FilterSelect
              value={branchFilter}
              options={branchOptions}
              onChange={(v) => updateQueryParam({ branchId: v, page: 1 })}
              ariaLabel="Lọc theo chi nhánh"
              icon={<Building2 className="w-3.5 h-3.5 text-muted shrink-0" />}
            />
          )}

          <FilterSelect
            value={paymentFilter}
            options={PAYMENT_OPTIONS}
            onChange={(v) => updateQueryParam({ paymentMethod: v, page: 1 })}
            ariaLabel="Lọc theo phương thức thanh toán"
            icon={<CreditCard className="w-3.5 h-3.5 text-muted shrink-0" />}
          />

          <DateRangePicker
            startDate={fromDate}
            endDate={toDate}
            onChange={({ startDate, endDate }) =>
              updateQueryParam({ fromDate: startDate || null, toDate: endDate || null, page: 1 })
            }
            placeholder="Chọn khoảng ngày..."
            aria-label="Lọc theo khoảng ngày"
            triggerClassName="h-10"
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasFilters}
            onClick={resetAllFilters}
            className="h-10 w-10 p-0 rounded-xl flex items-center justify-center shrink-0"
            aria-label="Đặt lại bộ lọc"
            title="Đặt lại bộ lọc"
          >
            <RotateCcw className="w-4 h-4" />
          </Button>
        </div>

        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[780px] table-fixed text-left text-sm" aria-label="Danh sách đơn hàng">
            <thead className="bg-surface-soft text-xs font-bold text-muted border-b border-border">
              <tr>
                <th scope="col" className="py-2.5 px-4 w-[18%]">Mã đơn</th>
                <th scope="col" className="py-2.5 px-4 w-[15%]">Thời gian</th>
                {showBranchColumn && <th scope="col" className="py-2.5 px-4 w-[18%]">Chi nhánh</th>}
                <th scope="col" className="py-2.5 px-4 w-[15%]">Thanh toán</th>
                <th scope="col" className="py-2.5 px-4 w-[14%]">Tổng tiền</th>
                <th scope="col" className="py-2.5 px-4 w-[14%]">Trạng thái</th>
                <th scope="col" className="py-2.5 px-4 w-[6%] text-right sticky right-0 bg-surface-soft">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-24" /></td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-20" /></td>
                    {showBranchColumn && <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-28" /></td>}
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-16" /></td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-20" /></td>
                    <td className="px-4 py-3"><div className="h-5 bg-surface-soft rounded-full w-24" /></td>
                    <td className="px-4 py-3 text-right"><div className="h-7 bg-surface-soft rounded-lg w-8 ml-auto" /></td>
                  </tr>
                ))
              ) : displayedOrders.items.length === 0 ? (
                <tr>
                  <td colSpan={showBranchColumn ? 7 : 6} className="px-5 py-12 text-center text-muted">
                    <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary mx-auto mb-2">
                      <Package className="w-6 h-6" />
                    </div>
                    <p className="font-semibold text-foreground text-sm">Không có đơn hàng nào phù hợp bộ lọc</p>
                    {hasFilters && (
                      <Button variant="outline" size="sm" onClick={resetAllFilters} className="mt-3 rounded-xl text-xs">
                        Xóa bộ lọc
                      </Button>
                    )}
                  </td>
                </tr>
              ) : (
                displayedOrders.items.map((order) => (
                  <tr key={order.id} className="hover:bg-surface-soft/50 transition-colors">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => navigate(`/admin/orders/${order.id}`)}
                        className="font-mono font-semibold text-foreground hover:text-primary text-left cursor-pointer"
                        aria-label={`Xem chi tiết đơn #${order.id.slice(0, 8)}`}
                      >
                        #{order.id.slice(0, 8)}
                      </button>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                      <div className="text-xs font-medium text-foreground">{formatDateVN(order.created_at)}</div>
                      <div className="text-[11px] text-muted">{formatTimeOnly(order.created_at)}</div>
                    </td>
                    {showBranchColumn && (
                      <td className="py-3 px-4 text-xs text-foreground truncate" title={branchNameOf(order.branch_id)}>
                        {branchNameOf(order.branch_id)}
                      </td>
                    )}
                    <td className="py-3 px-4 text-xs font-semibold text-foreground whitespace-nowrap">
                      {order.payment_method}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                      <div className="font-semibold text-foreground">{formatCurrency(Number(order.total_amount) || 0)}</div>
                      {Number(order.discount_amount) > 0 && (
                        <div className="text-[11px] text-success-dark">
                          −{formatCurrency(Number(order.discount_amount))} voucher
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <OrderStatusBadge status={order.status} className="!px-2 !py-0.5 !shadow-none whitespace-nowrap" />
                      <DeliveryFailedNote order={order} />
                    </td>
                    {/* Bảng rộng hơn màn hình điện thoại: giữ cột thao tác luôn nhìn thấy */}
                    <td className="py-3 px-4 text-right sticky right-0 bg-surface">
                      <div className="flex items-center justify-end">
                        <RowActionsMenu
                          label={`Thao tác cho đơn #${order.id.slice(0, 8)}`}
                          actions={buildOrderActions(order)}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {!loading && data && (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={displayedOrders.total}
            onPageChange={(p) => updateQueryParam({ page: p })}
            onPageSizeChange={(size) => updateQueryParam({ limit: size, page: 1 })}
            className="pt-3 border-t border-border"
          />
        )}
      </Card>

      {proofDialog && (
        <DeliveryProofDialog
          order={proofDialog.order}
          target={proofDialog.target}
          onClose={() => setProofDialog(null)}
          onDone={(updated) => applyUpdatedOrder(proofDialog.order, updated, proofDialog.target)}
          onStale={handleStaleOrder}
        />
      )}

      {failureOrder && (
        <DeliveryFailureDialog
          order={failureOrder}
          onClose={() => setFailureOrder(null)}
          onDone={async () => {
            showToast(deliveryFailedDoneText(failureOrder));
            setFailureOrder(null);
            await fetchOrders();
          }}
          onStale={handleStaleOrder}
        />
      )}

      <ConfirmDialog
        open={!!actionConfirm}
        tone={actionConfirm?.isDangerous ? "danger" : "default"}
        title={actionConfirm?.title || ""}
        description={actionConfirm?.description || ""}
        confirmLabel={actionConfirm?.confirmLabel || "Xác nhận"}
        cancelLabel="Hủy bỏ"
        loading={isUpdatingStatus}
        onConfirm={() => {
          if (actionConfirm) executeStatusUpdate(actionConfirm.order, actionConfirm.targetStatus);
        }}
        onCancel={() => {
          if (!isUpdatingStatus) setActionConfirm(null);
        }}
      />
    </div>
  );
}

export default OrderListPage;
