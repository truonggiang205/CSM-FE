import { useState, useEffect, useCallback, useMemo } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import {
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Package,
  XCircle,
  X,
  Eye,
} from "lucide-react";
import { useAuthStore } from "../../../store/useAuthStore";
import { orderApi, Order, OrderStatus, Paginated } from "../../../api/orderApi";
import { branchApi } from "../../../api/branchApi";
import { Branch } from "../../../types/branch";
import { OrderStatusBadge } from "../components/OrderStatusBadge";
import { OrderDetailDrawer } from "../components/OrderDetailDrawer";
import { DeliveryProofDialog } from "../components/DeliveryProofDialog";
import { Button } from "../../../components/ui/Button";
import { Pagination } from "../../../components/ui/Pagination";
import { PageHeader, RefreshButton } from "../../../components/admin/PageHeader";
import { FilterTabs, FilterTabOption } from "../../../components/admin/FilterTabs";
import { RowActionsMenu } from "../../../components/admin/RowActionsMenu";
import { EmptyState } from "../../../components/admin/EmptyState";
import { getOrderConfirmCopy, orderStatusDoneText, primaryOrderAction, timeAgo } from "../utils/orderActions";

type AuthUser = NonNullable<ReturnType<typeof useAuthStore.getState>["user"]>;

export function OrderListPage() {
  const { user } = useAuthStore();

  // Chặn khách hàng thông thường không được vào quản trị đơn hàng.
  // Kiểm tra ở component bọc ngoài để mọi hook bên trong luôn được gọi đủ, đúng thứ tự (rules-of-hooks).
  if (!user || user.role === "CUSTOMER") {
    return <Navigate to="/unauthorized" replace />;
  }

  return <OrderListContent user={user} />;
}

function OrderListContent({ user }: { user: AuthUser }) {
  const [searchParams, setSearchParams] = useSearchParams();

  const isAdmin = user.role === "ADMIN";
  // Hủy đơn đã thanh toán phát sinh hoàn tiền nên chỉ quản lý / admin được làm (giống ngăn kéo chi tiết)
  const canCancelPaid = user.role === "ADMIN" || user.role === "BRANCH_MANAGER";
  const userBranchId = user.branch_id;

  // Lấy giá trị bộ lọc từ URL SearchParams (đảm bảo F5 hoặc tải lại không bị mất)
  const statusFilter = searchParams.get("status") || "ALL";
  const branchFilter = isAdmin ? searchParams.get("branchId") || "ALL" : userBranchId || "ALL";
  const searchQuery = searchParams.get("search") || "";
  const fromDate = searchParams.get("fromDate") || "";
  const toDate = searchParams.get("toDate") || "";
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const rawLimit = Number(searchParams.get("limit"));
  const pageSize = [10, 20, 50].includes(rawLimit) ? rawLimit : 10;

  // Local state for immediate typing input
  const [searchInput, setSearchInput] = useState(searchQuery);

  // Data states
  const [data, setData] = useState<Paginated<Order> | null>(null);
  // Mốc thời gian lúc tải danh sách, dùng để tính "x phút trước" (không gọi Date.now() khi render)
  const [fetchedAt, setFetchedAt] = useState(() => Date.now());
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Toàn bộ đơn hàng để tính số lượng chip đếm
  const [allStatusOrders, setAllStatusOrders] = useState<Order[]>([]);

  // Drawer xem chi tiết đơn hàng
  const [selectedDrawerOrder, setSelectedDrawerOrder] = useState<Order | null>(null);

  // Trạng thái cập nhật nhanh
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [proofDialog, setProofDialog] = useState<{ order: Order; target: "DELIVERING" | "SHIPPED" } | null>(null);
  const [actionConfirm, setActionConfirm] = useState<{
    order: Order;
    targetStatus: OrderStatus;
    title: string;
    description: string;
    confirmLabel: string;
    isDangerous?: boolean;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const showToast = (text: string, type: "success" | "error" = "success") => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Đồng bộ searchInput khi query param thay đổi từ ngoài
  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  // Hàm cập nhật query string trên URL
  const updateQueryParam = useCallback(
    (updates: Record<string, string | number | null>) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(updates).forEach(([key, val]) => {
        if (
          val === null ||
          val === "" ||
          (key === "status" && val === "ALL") ||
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
    [searchParams, setSearchParams]
  );

  // Tải danh sách chi nhánh
  useEffect(() => {
    branchApi.getBranches().then(setBranches).catch(() => {});
  }, []);

  // Tải danh sách đơn hàng cho bảng chính
  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError(null);

    // Validate logic ngày
    if (fromDate && toDate && new Date(fromDate) > new Date(toDate)) {
      setError("Khoảng ngày không hợp lệ: Từ ngày phải trước hoặc bằng Đến ngày.");
      setLoading(false);
      return;
    }

    try {
      const params: any = {
        page,
        limit: pageSize,
      };

      if (statusFilter !== "ALL") params.status = statusFilter;
      if (isAdmin && branchFilter !== "ALL") params.branchId = branchFilter;
      if (searchQuery.trim()) params.search = searchQuery.trim();
      if (fromDate) params.fromDate = new Date(fromDate).toISOString();
      if (toDate) {
        const d = new Date(toDate);
        d.setHours(23, 59, 59, 999);
        params.toDate = d.toISOString();
      }

      const [res, allRes] = await Promise.all([
        orderApi.getAllOrders(params),
        orderApi.getAllOrders({
          limit: 1000,
          ...(isAdmin && branchFilter !== "ALL" ? { branchId: branchFilter } : {}),
        }).catch(() => ({ items: [], total: 0, page: 1, limit: 1000, totalPages: 1 })),
      ]);

      setData(res);
      setFetchedAt(Date.now());
      setAllStatusOrders(allRes.items || []);
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Không thể tải danh sách đơn hàng quản trị.";
      setError(typeof msg === "string" ? msg : JSON.stringify(msg));
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, statusFilter, branchFilter, searchQuery, fromDate, toDate, isAdmin]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Tính số lượng đơn theo từng trạng thái để hiển thị trên Chip
  const statusCounts = useMemo(() => {
    const counts = {
      ALL: allStatusOrders.length,
      PENDING: 0,
      CONFIRMED: 0,
      PAID: 0,
      DELIVERING: 0,
      SHIPPED: 0,
      CANCELLED: 0,
    };
    allStatusOrders.forEach((o) => {
      if (o.status in counts) {
        counts[o.status as keyof typeof counts]++;
      }
    });
    return counts;
  }, [allStatusOrders]);

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
    }).format(val);
  };

  // Cập nhật trạng thái
  // Thực hiện đổi trạng thái (hộp thoại xác nhận đã hỏi trước đó: ở trang này hoặc trong ngăn kéo chi tiết)
  // Sau khi đổi trạng thái thành công (kể cả qua hộp thoại ảnh minh chứng): báo, cập nhật bảng và ngăn kéo
  const applyUpdatedOrder = async (order: Order, updated: Order, targetStatus: OrderStatus) => {
    showToast(orderStatusDoneText(order, targetStatus));
    setData((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        items: prev.items.map((o) => (o.id === updated.id ? updated : o)),
      };
    });
    if (selectedDrawerOrder?.id === order.id) {
      setSelectedDrawerOrder(updated);
    }
    setActionConfirm(null);
    setProofDialog(null);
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

  const statusTabs: FilterTabOption<string>[] = [
    { value: "ALL", label: "Tất cả", count: statusCounts.ALL },
    { value: "PENDING", label: "Chờ thanh toán", count: statusCounts.PENDING, tone: "warning" },
    { value: "CONFIRMED", label: "Đã xác nhận", count: statusCounts.CONFIRMED, tone: "info" },
    { value: "PAID", label: "Đã thanh toán", count: statusCounts.PAID, tone: "success" },
    { value: "DELIVERING", label: "Đang giao", count: statusCounts.DELIVERING, tone: "info" },
    { value: "SHIPPED", label: "Đã giao", count: statusCounts.SHIPPED, tone: "success" },
    { value: "CANCELLED", label: "Đã hủy", count: statusCounts.CANCELLED, tone: "danger" },
  ];

  // Bắt đầu giao / Đã giao bắt buộc ảnh minh chứng nên mở hộp thoại tải ảnh thay cho hộp thoại xác nhận
  const openConfirm = (order: Order, targetStatus: OrderStatus) => {
    if (targetStatus === "DELIVERING" || targetStatus === "SHIPPED") {
      setProofDialog({ order, target: targetStatus });
      return;
    }
    setActionConfirm({ order, targetStatus, ...getOrderConfirmCopy(order, targetStatus) });
  };

  const branchNameOf = (id: string) => branches.find((b) => b.id === id)?.name ?? id;
  const showBranchColumn = isAdmin && branchFilter === "ALL";
  const hasFilters = Boolean(searchQuery || fromDate || toDate || (isAdmin && branchFilter !== "ALL"));
  const fieldCls =
    "h-9 px-3 rounded-xl border border-border bg-surface text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25";

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* Toast phản hồi */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 right-6 z-50 p-4 rounded-2xl shadow-xl border flex items-center gap-3 text-sm font-semibold transition-all ${
            toastMsg.type === "success"
              ? "bg-pastel-mint border-success/30 text-success-dark"
              : "bg-danger-pastel border-danger/30 text-danger-dark"
          }`}
        >
          {toastMsg.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{toastMsg.text}</span>
          <button onClick={() => setToastMsg(null)} className="ml-2 text-muted hover:text-foreground" aria-label="Đóng thông báo">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <PageHeader
        title="Đơn hàng"
        subtitle={!isAdmin && userBranchId ? branchNameOf(userBranchId) : undefined}
        actions={<RefreshButton onClick={fetchOrders} loading={loading} label="Làm mới danh sách đơn" />}
      />

      <FilterTabs
        options={statusTabs}
        value={statusFilter}
        onChange={(v) => updateQueryParam({ status: v, page: 1 })}
        ariaLabel="Lọc đơn theo trạng thái"
      />

      {/* Thanh lọc: tìm kiếm, chi nhánh, khoảng ngày — 1 hàng */}
      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateQueryParam({ search: searchInput.trim(), page: 1 });
          }}
          className="relative flex-1 min-w-[220px] max-w-md"
        >
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
          <input
            type="search"
            placeholder="Tìm mã đơn…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className={`${fieldCls} w-full pl-9 pr-8`}
            aria-label="Tìm theo mã đơn"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                updateQueryParam({ search: null, page: 1 });
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
              aria-label="Xoá từ khoá"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </form>

        {isAdmin && (
          <select
            value={branchFilter}
            onChange={(e) => updateQueryParam({ branchId: e.target.value, page: 1 })}
            aria-label="Lọc theo chi nhánh"
            className={`${fieldCls} font-medium cursor-pointer`}
          >
            <option value="ALL">Tất cả chi nhánh</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => updateQueryParam({ fromDate: e.target.value, page: 1 })}
            aria-label="Từ ngày"
            title="Từ ngày"
            className={fieldCls}
          />
          <span className="text-muted text-sm">–</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => updateQueryParam({ toDate: e.target.value, page: 1 })}
            aria-label="Đến ngày"
            title="Đến ngày"
            className={fieldCls}
          />
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearchInput("");
              const next = new URLSearchParams();
              if (statusFilter !== "ALL") next.set("status", statusFilter);
              setSearchParams(next, { replace: true });
            }}
            className="h-9 px-2 text-sm font-semibold text-primary-dark hover:underline"
          >
            Xoá lọc
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-danger-pastel border border-danger/30 text-danger-dark text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-surface rounded-2xl border border-border overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-11 bg-surface-soft rounded-lg animate-pulse" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={Package}
            title="Không có đơn nào khớp bộ lọc"
            action={
              hasFilters || statusFilter !== "ALL" ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-xl text-xs font-semibold"
                  onClick={() => {
                    setSearchInput("");
                    setSearchParams(new URLSearchParams());
                  }}
                >
                  Xoá bộ lọc
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
          {/* Danh sách (điện thoại) */}
          <ul className="md:hidden divide-y divide-border">
            {data.items.map((order) => {
              const primary = primaryOrderAction(order);
              const canCancel = order.status === "PENDING" || order.status === "CONFIRMED" || ((order.status === "PAID" || order.status === "DELIVERING") && canCancelPaid);
              return (
                <li key={order.id} className="px-4 py-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => setSelectedDrawerOrder(order)}
                    className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-lg"
                    aria-label={`Xem chi tiết đơn #${order.id.slice(0, 8)}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-sm text-foreground">#{order.id.slice(0, 8)}</span>
                      <span className="font-semibold text-sm text-foreground tabular-nums">
                        {formatCurrency(Number(order.total_amount) || 0)}
                      </span>
                    </span>
                    <span className="block text-xs text-muted mt-0.5 truncate">
                      {showBranchColumn ? `${branchNameOf(order.branch_id)} · ` : ""}
                      {order.payment_method} · {timeAgo(order.created_at, fetchedAt)}
                    </span>
                  </button>
                  <div className="flex items-center justify-between gap-2">
                    <OrderStatusBadge status={order.status} className="!px-2 !py-0.5 !shadow-none" />
                    <div className="flex items-center gap-1">
                      {primary && (
                        <Button
                          size="sm"
                          disabled={isUpdatingStatus}
                          onClick={() => openConfirm(order, primary.target)}
                          className="rounded-lg text-xs font-semibold h-8 px-3 bg-primary hover:bg-primary-dark text-white"
                        >
                          {primary.label}
                        </Button>
                      )}
                      <RowActionsMenu
                        label={`Thao tác khác cho đơn #${order.id.slice(0, 8)}`}
                        actions={[
                          { label: "Xem chi tiết", icon: Eye, onClick: () => setSelectedDrawerOrder(order) },
                          {
                            label: "Hủy đơn…",
                            icon: XCircle,
                            danger: true,
                            hidden: !canCancel,
                            disabled: isUpdatingStatus,
                            onClick: () => openConfirm(order, "CANCELLED"),
                          },
                        ]}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm" aria-label="Danh sách đơn hàng">
              <thead className="bg-surface-soft text-xs font-medium text-muted border-b border-border">
                <tr>
                  <th scope="col" className="py-2.5 px-4 font-medium">Đơn</th>
                  <th scope="col" className="py-2.5 px-4 font-medium">Thời gian</th>
                  {showBranchColumn && <th scope="col" className="py-2.5 px-4 font-medium">Chi nhánh</th>}
                  <th scope="col" className="py-2.5 px-4 font-medium text-right">Tổng</th>
                  <th scope="col" className="py-2.5 px-4 font-medium">Trạng thái</th>
                  <th scope="col" className="py-2.5 px-4 font-medium text-right">
                    <span className="sr-only">Thao tác</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((order) => {
                  const primary = primaryOrderAction(order);
                  const canCancel = order.status === "PENDING" || order.status === "CONFIRMED" || ((order.status === "PAID" || order.status === "DELIVERING") && canCancelPaid);
                  return (
                    <tr
                      key={order.id}
                      onClick={() => setSelectedDrawerOrder(order)}
                      className="hover:bg-surface-soft/60 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDrawerOrder(order);
                          }}
                          className="font-mono font-semibold text-foreground hover:text-primary text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded"
                          aria-label={`Xem chi tiết đơn #${order.id.slice(0, 8)}`}
                        >
                          #{order.id.slice(0, 8)}
                        </button>
                        <div className="text-xs text-muted">{order.payment_method}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap" title={new Date(order.created_at).toLocaleString("vi-VN")}>
                        <div className="text-foreground">{timeAgo(order.created_at, fetchedAt)}</div>
                        <div className="text-xs text-muted">{new Date(order.created_at).toLocaleDateString("vi-VN")}</div>
                      </td>
                      {showBranchColumn && (
                        <td className="py-2.5 px-4 text-foreground whitespace-nowrap">{branchNameOf(order.branch_id)}</td>
                      )}
                      <td className="py-2.5 px-4 text-right whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-foreground">{formatCurrency(Number(order.total_amount) || 0)}</div>
                        {Number(order.discount_amount) > 0 && (
                          <div className="text-xs text-success-dark">−{formatCurrency(Number(order.discount_amount))} voucher</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <OrderStatusBadge status={order.status} className="!px-2 !py-0.5 !shadow-none whitespace-nowrap" />
                      </td>
                      <td className="py-2.5 px-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {primary && (
                            <Button
                              size="sm"
                              disabled={isUpdatingStatus}
                              onClick={() => openConfirm(order, primary.target)}
                              className="rounded-lg text-xs font-semibold h-8 px-3 bg-primary hover:bg-primary-dark text-white whitespace-nowrap"
                            >
                              {primary.label}
                            </Button>
                          )}
                          <RowActionsMenu
                            label={`Thao tác khác cho đơn #${order.id.slice(0, 8)}`}
                            actions={[
                              { label: "Xem chi tiết", icon: Eye, onClick: () => setSelectedDrawerOrder(order) },
                              {
                                label: "Hủy đơn…",
                                icon: XCircle,
                                danger: true,
                                hidden: !canCancel,
                                disabled: isUpdatingStatus,
                                onClick: () => openConfirm(order, "CANCELLED"),
                              },
                            ]}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}

        {/* PHÂN TRANG */}
        {data && data.total > 0 && (
          <Pagination
            page={data.page}
            pageSize={pageSize}
            total={data.total}
            onPageChange={(p) => updateQueryParam({ page: p })}
            onPageSizeChange={(size) => updateQueryParam({ limit: size, page: 1 })}
            className="px-4 py-3 border-t border-border/80 bg-surface-soft/40"
          />
        )}
      </div>

      {/* Ngăn kéo chi tiết đơn hàng */}
      {selectedDrawerOrder && (
        <OrderDetailDrawer
          isOpen={Boolean(selectedDrawerOrder)}
          onClose={() => setSelectedDrawerOrder(null)}
          order={selectedDrawerOrder}
          branchName={branches.find((b) => b.id === selectedDrawerOrder.branch_id)?.name}
          onUpdateStatus={async (orderId, targetStatus) => {
            // Ngăn kéo đã có hộp thoại xác nhận riêng nên thực hiện luôn, không hỏi lại lần 2
            const orderToUpdate = data?.items.find((o) => o.id === orderId) || selectedDrawerOrder;
            if (orderToUpdate) await executeStatusUpdate(orderToUpdate, targetStatus);
          }}
          isUpdatingStatus={isUpdatingStatus}
          onRequestProof={(target) => setProofDialog({ order: selectedDrawerOrder, target })}
        />
      )}

      {/* Hộp thoại ảnh minh chứng: bắt buộc trước khi Bắt đầu giao / Đã giao */}
      {proofDialog && (
        <DeliveryProofDialog
          order={proofDialog.order}
          target={proofDialog.target}
          onClose={() => setProofDialog(null)}
          onDone={(updated) => applyUpdatedOrder(proofDialog.order, updated, proofDialog.target)}
        />
      )}

      {/* Hộp thoại xác nhận */}
      {actionConfirm && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-confirm-title"
        >
          <div className="bg-surface rounded-2xl border border-border shadow-2xl p-5 max-w-sm w-full space-y-3">
            <h3 id="order-confirm-title" className="font-semibold text-base text-foreground flex items-center gap-2">
              {actionConfirm.isDangerous ? (
                <AlertCircle className="w-5 h-5 text-danger" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-primary" />
              )}
              {actionConfirm.title}
            </h3>
            <p className="text-sm text-muted">{actionConfirm.description}</p>
            <div className="pt-2 flex items-center justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setActionConfirm(null)} className="rounded-xl text-xs font-semibold">
                Quay lại
              </Button>
              <Button
                variant={actionConfirm.isDangerous ? "destructive" : "default"}
                size="sm"
                disabled={isUpdatingStatus}
                onClick={() => executeStatusUpdate(actionConfirm.order, actionConfirm.targetStatus)}
                className="rounded-xl text-xs font-semibold"
              >
                {isUpdatingStatus ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : actionConfirm.confirmLabel}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
