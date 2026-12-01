import { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Package, Plus, Search, ArrowUpDown, History } from "lucide-react";
import { useInventoryDashboard, StockFilterStatus } from "../hooks/useInventoryDashboard";
import { RestockModal } from "../components/RestockModal";
import { Button } from "../../../components/ui/Button";
import { PageHeader, RefreshButton } from "../../../components/admin/PageHeader";
import { FilterTabs, FilterTabOption } from "../../../components/admin/FilterTabs";
import { EmptyState } from "../../../components/admin/EmptyState";
import { inventoryApi } from "../../../api/inventoryApi";
import { StockTransactionRecord } from "../../../types/inventory";

export function InventoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const {
    branches,
    products,
    activeBranchId,
    setActiveBranchId,
    isStaff,
    isBranchScoped,
    canRestock,
    stats,
    chartData,
    filteredInventory,
    searchTerm,
    setSearchTerm,
    statusFilter,
    setStatusFilter,
    sortField,
    setSortField,
    sortOrder,
    setSortOrder,
    isLoading,
    isError,
    refetch,
    restock,
  } = useInventoryDashboard();

  // Đọc params từ URL
  const urlBranch = searchParams.get("branchId");
  const urlStatus = (searchParams.get("status") as StockFilterStatus) || "ALL";
  const urlSearch = searchParams.get("search") || "";
  const urlSort = searchParams.get("sort") || "available-asc";

  // Đồng bộ URL params vào state lúc khởi tạo hoặc khi URL đổi
  useEffect(() => {
    if (!isBranchScoped && urlBranch && urlBranch !== activeBranchId) {
      setActiveBranchId(urlBranch);
    }
    if (urlStatus && urlStatus !== statusFilter) {
      setStatusFilter(urlStatus);
    }
    if (urlSearch !== searchTerm) {
      setSearchTerm(urlSearch);
    }
    if (urlSort) {
      const [f, o] = urlSort.split("-") as ["name" | "quantity" | "available", "asc" | "desc"];
      if (f && o) {
        setSortField(f);
        setSortOrder(o);
      }
    }
  }, [urlBranch, urlStatus, urlSearch, urlSort, isBranchScoped]);

  const updateUrlParam = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams);
      Object.entries(updates).forEach(([key, val]) => {
        if (!val || val === "ALL" || (key === "search" && !val.trim())) {
          next.delete(key);
        } else {
          next.set(key, val);
        }
      });
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const [isRestockModalOpen, setIsRestockModalOpen] = useState(false);
  const [restockProductId, setRestockProductId] = useState<string | undefined>(undefined);
  const activeBranch = branches.find((b) => b.id === activeBranchId) || branches[0];

  // Map tồn kho hiện tại để truyền cho RestockModal
  const currentStockMap = useMemo(() => {
    const map: Record<string, number> = {};
    filteredInventory.forEach((item) => {
      map[item.product_id] = item.quantity;
    });
    return map;
  }, [filteredInventory]);

  // Lịch sử giao dịch kho
  const [transactions, setTransactions] = useState<StockTransactionRecord[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);
  const [activeTab, setActiveTab] = useState<"stocks" | "transactions">("stocks");

  const loadTransactions = useCallback(async () => {
    setLoadingTx(true);
    try {
      const txList = await inventoryApi.getTransactions();
      setTransactions(txList || []);
    } catch {
      setTransactions([]);
    } finally {
      setLoadingTx(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "transactions") {
      loadTransactions();
    }
  }, [activeTab, loadTransactions]);

  // Phân trang danh sách tồn kho
  const [page, setPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter, activeBranchId, sortField, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredInventory.length / pageSize));
  const paginatedInventory = filteredInventory.slice((page - 1) * pageSize, page * pageSize);

  const handleToggleSort = (field: "name" | "quantity" | "available") => {
    const nextOrder = sortField === field && sortOrder === "asc" ? "desc" : "asc";
    setSortField(field);
    setSortOrder(nextOrder);
    updateUrlParam({ sort: `${field}-${nextOrder}` });
  };

  const statusChips: FilterTabOption<StockFilterStatus>[] = [
    { value: "ALL", label: "Tất cả", count: stats.totalSkus },
    { value: "IN_STOCK", label: "Còn hàng", count: stats.totalSkus - stats.lowStockSkus - stats.outOfStockSkus, tone: "success" },
    { value: "LOW_STOCK", label: "Sắp hết", count: stats.lowStockSkus, tone: "warning" },
    { value: "OUT_OF_STOCK", label: "Hết hàng", count: stats.outOfStockSkus, tone: "danger" },
  ];

  const openRestock = (productId?: string) => {
    setRestockProductId(productId);
    setIsRestockModalOpen(true);
  };

  const stockPill = (available: number) =>
    available <= 0 ? (
      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-danger-pastel text-danger-dark whitespace-nowrap">Hết hàng</span>
    ) : available <= 5 ? (
      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-warning-pastel text-warning-dark whitespace-nowrap">Sắp hết</span>
    ) : (
      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-success-pastel text-success-dark whitespace-nowrap">Còn hàng</span>
    );

  const availableCls = (available: number) =>
    available <= 0 ? "text-danger-dark" : available <= 5 ? "text-warning-dark" : "text-foreground";

  const sortHeader = (field: "name" | "quantity" | "available", label: string, alignRight = false) => (
    <button
      type="button"
      onClick={() => handleToggleSort(field)}
      className={`inline-flex items-center gap-1 font-medium hover:text-foreground ${alignRight ? "flex-row-reverse" : ""} ${
        sortField === field ? "text-foreground" : ""
      }`}
      aria-label={`Sắp xếp theo ${label}`}
    >
      {label}
      <ArrowUpDown className="w-3 h-3" />
    </button>
  );

  const TX_LABEL: Record<string, { label: string; cls: string }> = {
    IN: { label: "Nhập kho", cls: "bg-success-pastel text-success-dark" },
    OUT: { label: "Xuất kho", cls: "bg-danger-pastel text-danger-dark" },
    RESERVE: { label: "Giữ chỗ", cls: "bg-warning-pastel text-warning-dark" },
    CANCEL_RESERVE: { label: "Trả giữ chỗ", cls: "bg-primary-tint text-primary-dark" },
  };

  const fieldCls =
    "h-9 px-3 rounded-xl border border-border bg-surface text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25";

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <PageHeader
        title="Tồn kho"
        subtitle={isBranchScoped ? `${activeBranch?.name ?? activeBranchId ?? ""}${isStaff ? " · chỉ xem" : ""}` : undefined}
        actions={
          <>
            {!isBranchScoped && (
              <select
                aria-label="Chọn chi nhánh"
                value={activeBranchId}
                onChange={(e) => {
                  setActiveBranchId(e.target.value);
                  updateUrlParam({ branchId: e.target.value });
                }}
                className={`${fieldCls} font-semibold cursor-pointer`}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            <RefreshButton
              onClick={() => (activeTab === "stocks" ? refetch() : loadTransactions())}
              loading={activeTab === "stocks" ? isLoading : loadingTx}
            />
            {canRestock && (
              <Button
                size="sm"
                onClick={() => openRestock(undefined)}
                className="h-9 rounded-xl text-sm font-semibold flex items-center gap-1.5 bg-primary hover:bg-primary-dark text-white"
              >
                <Plus className="w-4 h-4" />
                Nhập hàng
              </Button>
            )}
          </>
        }
      />

      {/* Chuyển giữa danh sách tồn kho và lịch sử */}
      <div className="inline-flex p-1 rounded-xl bg-surface-soft border border-border" role="tablist" aria-label="Chế độ xem">
        {(
          [
            ["stocks", "Danh sách tồn"],
            ["transactions", "Lịch sử nhập xuất"],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={activeTab === v}
            onClick={() => setActiveTab(v)}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
              activeTab === v ? "bg-surface text-foreground shadow-xs" : "text-muted hover:text-foreground"
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {isError && (
        <div className="p-3 rounded-xl bg-danger-pastel border border-danger/30 text-danger-dark text-sm">
          Không tải được tồn kho. Bấm làm mới để thử lại.
        </div>
      )}

      {activeTab === "stocks" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <FilterTabs
              options={statusChips}
              value={statusFilter}
              onChange={(v) => {
                setStatusFilter(v);
                updateUrlParam({ status: v });
              }}
              ariaLabel="Lọc theo tình trạng hàng"
            />
            <div className="flex flex-wrap items-center gap-2 ml-auto w-full md:w-auto">
              <div className="relative flex-1 md:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
                <input
                  type="search"
                  placeholder="Tìm tên hoặc mã SKU…"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    updateUrlParam({ search: e.target.value });
                  }}
                  aria-label="Tìm sản phẩm trong kho"
                  className={`${fieldCls} w-full pl-9`}
                />
              </div>
              <select
                id="inventory-sort-order"
                aria-label="Sắp xếp"
                value={`${sortField}-${sortOrder}`}
                onChange={(e) => {
                  const [field, order] = e.target.value.split("-") as ["name" | "quantity" | "available", "asc" | "desc"];
                  setSortField(field);
                  setSortOrder(order);
                  updateUrlParam({ sort: `${field}-${order}` });
                }}
                className={`${fieldCls} cursor-pointer`}
              >
                <option value="available-asc">Ít hàng trước</option>
                <option value="available-desc">Nhiều hàng trước</option>
                <option value="quantity-desc">Tồn nhiều nhất</option>
                <option value="quantity-asc">Tồn ít nhất</option>
                <option value="name-asc">Tên A → Z</option>
                <option value="name-desc">Tên Z → A</option>
              </select>
            </div>
          </div>

          <div className="bg-surface rounded-2xl border border-border overflow-hidden">
            {isLoading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-11 bg-surface-soft rounded-lg animate-pulse" />
                ))}
              </div>
            ) : filteredInventory.length === 0 ? (
              <EmptyState
                icon={Package}
                title="Không có mặt hàng nào khớp bộ lọc"
                action={
                  statusFilter !== "ALL" || searchTerm ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-xl text-xs font-semibold"
                      onClick={() => {
                        setStatusFilter("ALL");
                        setSearchTerm("");
                        updateUrlParam({ status: "ALL", search: null });
                      }}
                    >
                      Xoá bộ lọc
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {/* Bảng (máy tính) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm text-left" aria-label="Bảng tồn kho chi nhánh">
                    <thead className="text-xs text-muted bg-surface-soft border-b border-border">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">{sortHeader("name", "Sản phẩm")}</th>
                        <th className="px-4 py-2.5 font-medium text-right">{sortHeader("quantity", "Tồn", true)}</th>
                        <th className="px-4 py-2.5 font-medium text-right" title="Số lượng đang giữ cho đơn chưa xác nhận">
                          Giữ chỗ
                        </th>
                        <th className="px-4 py-2.5 font-medium text-right">{sortHeader("available", "Có thể bán", true)}</th>
                        <th className="px-4 py-2.5 font-medium">Tình trạng</th>
                        {canRestock && (
                          <th className="px-4 py-2.5">
                            <span className="sr-only">Thao tác</span>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {paginatedInventory.map((item) => (
                        <tr key={item.id} className="hover:bg-surface-soft/60 transition-colors">
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-foreground">{item.product_name}</div>
                            <div className="text-xs text-muted font-mono">{item.sku}</div>
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-foreground">{item.quantity}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-muted">{item.reserved_quantity}</td>
                          <td className={`px-4 py-2.5 text-right tabular-nums font-semibold ${availableCls(item.available)}`}>
                            {item.available}
                          </td>
                          <td className="px-4 py-2.5">{stockPill(item.available)}</td>
                          {canRestock && (
                            <td className="px-4 py-2.5 text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openRestock(item.product_id)}
                                className="rounded-lg text-xs font-semibold h-8 px-3"
                              >
                                Nhập
                              </Button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Danh sách (điện thoại) */}
                <ul className="md:hidden divide-y divide-border">
                  {paginatedInventory.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground truncate">{item.product_name}</p>
                        <p className="text-xs text-muted tabular-nums">
                          Tồn {item.quantity} · giữ {item.reserved_quantity} ·{" "}
                          <span className={`font-semibold ${availableCls(item.available)}`}>bán được {item.available}</span>
                        </p>
                      </div>
                      {canRestock ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openRestock(item.product_id)}
                          className="rounded-lg text-xs font-semibold h-8 px-3 shrink-0"
                        >
                          Nhập
                        </Button>
                      ) : (
                        stockPill(item.available)
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {!isLoading && filteredInventory.length > 0 && (
              <div className="px-4 py-3 border-t border-border flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-muted tabular-nums">
                  {filteredInventory.length} mặt hàng · {stats.totalQuantity.toLocaleString("vi-VN")} sản phẩm trong kho
                </span>
                {totalPages > 1 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-muted tabular-nums mr-1">
                      Trang {page}/{totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="rounded-xl h-8 text-xs font-semibold"
                    >
                      Trước
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="rounded-xl h-8 text-xs font-semibold"
                    >
                      Sau
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="bg-surface rounded-2xl border border-border overflow-hidden">
          {loadingTx ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-10 bg-surface-soft rounded-lg animate-pulse" />
              ))}
            </div>
          ) : transactions.length === 0 ? (
            <EmptyState icon={History} title="Chưa có lần nhập xuất nào" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm" aria-label="Lịch sử nhập xuất kho">
                <thead className="bg-surface-soft text-xs text-muted border-b border-border">
                  <tr>
                    <th scope="col" className="py-2.5 px-4 font-medium">Thời gian</th>
                    <th scope="col" className="py-2.5 px-4 font-medium">Loại</th>
                    <th scope="col" className="py-2.5 px-4 font-medium text-right">Số lượng</th>
                    <th scope="col" className="py-2.5 px-4 font-medium">Tham chiếu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {transactions
                    .slice(-25)
                    .reverse()
                    .map((tx) => {
                      const meta = TX_LABEL[tx.type] ?? { label: tx.type, cls: "bg-surface-soft text-muted" };
                      const sign = tx.type === "IN" ? "+" : tx.type === "OUT" ? "−" : "";
                      return (
                        <tr key={tx.id} className="hover:bg-surface-soft/60 transition-colors">
                          <td className="py-2.5 px-4 text-foreground whitespace-nowrap">
                            {new Date(tx.created_at).toLocaleString("vi-VN")}
                          </td>
                          <td className="py-2.5 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${meta.cls}`}>
                              {meta.label}
                            </span>
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right tabular-nums font-semibold ${
                              tx.type === "IN" ? "text-success-dark" : tx.type === "OUT" ? "text-danger-dark" : "text-muted"
                            }`}
                          >
                            {sign}
                            {tx.quantity}
                          </td>
                          <td
                            className="py-2.5 px-4 font-mono text-xs text-muted"
                            title={tx.stock_id ? `Mã tồn kho ${tx.stock_id}` : undefined}
                          >
                            {tx.reference_id ? `#${tx.reference_id.slice(0, 8)}` : "Dữ liệu ban đầu"}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <RestockModal
        isOpen={isRestockModalOpen}
        onClose={() => {
          setIsRestockModalOpen(false);
          setRestockProductId(undefined);
          refetch();
        }}
        branch={activeBranch}
        products={products}
        currentStockMap={currentStockMap}
        initialProductId={restockProductId}
        onRestock={restock}
      />
    </div>
  );
}
