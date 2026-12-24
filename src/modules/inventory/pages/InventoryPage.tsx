import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Package,
  Layers,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Plus,
  Search,
  RotateCcw,
  ArrowUpDown,
  Filter,
  ChevronDown,
  Check,
  History,
} from "lucide-react";
import { useInventoryDashboard, StockFilterStatus } from "../hooks/useInventoryDashboard";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { DateRangePicker } from "../../../components/ui/DateTimePicker";
import { FilterSelect } from "../../../components/ui/FilterSelect";
import { Badge } from "../../../components/ui/Badge";
import { Card } from "../../../components/ui/Card";
import { Skeleton } from "../../../components/ui/Skeleton";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { inventoryApi } from "../../../api/inventoryApi";
import { StockTransactionRecord } from "../../../types/inventory";

const SORT_OPTIONS: {
  value: string;
  field: "name" | "quantity" | "available";
  order: "asc" | "desc";
  label: string;
}[] = [
  { value: "available-asc", field: "available", order: "asc", label: "Khả dụng Thấp → Cao" },
  { value: "available-desc", field: "available", order: "desc", label: "Khả dụng Cao → Thấp" },
  { value: "quantity-desc", field: "quantity", order: "desc", label: "Tổng tồn Nhiều nhất" },
  { value: "quantity-asc", field: "quantity", order: "asc", label: "Tổng tồn Ít nhất" },
  { value: "name-asc", field: "name", order: "asc", label: "Tên sản phẩm A → Z" },
  { value: "name-desc", field: "name", order: "desc", label: "Tên sản phẩm Z → A" },
];

const TX_TYPE_OPTIONS: { value: "ALL" | "IN" | "OUT" | "RESERVE" | "RETURN"; label: string }[] = [
  { value: "ALL", label: "Tất cả loại" },
  { value: "IN", label: "Nhập kho" },
  { value: "OUT", label: "Xuất kho" },
  { value: "RESERVE", label: "Giữ chỗ" },
  { value: "RETURN", label: "Hoàn kho" },
];

export function InventoryPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const {
    branches,
    activeBranchId,
    setActiveBranchId,
    isBranchScoped,
    canRestock,
    stats,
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

  const openRestockPage = useCallback(
    (productId?: string) => {
      if (!productId) {
        navigate("/admin/inventory/restock");
        return;
      }
      const params = new URLSearchParams();
      if (activeBranchId) params.set("branchId", activeBranchId);
      params.set("productId", productId);
      navigate(`/admin/inventory/restock?${params.toString()}`);
    },
    [activeBranchId, navigate]
  );

  // Dropdown chi nhánh tùy biến
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);
  const branchDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!branchDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (branchDropdownRef.current && !branchDropdownRef.current.contains(e.target as Node)) {
        setBranchDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBranchDropdownOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [branchDropdownOpen]);

  const activeBranch = branches.find((b) => b.id === activeBranchId) || branches[0];

  const currentSortOption =
    SORT_OPTIONS.find((opt) => opt.value === `${sortField}-${sortOrder}`) || SORT_OPTIONS[0];

  // Lịch sử giao dịch kho
  const [transactions, setTransactions] = useState<StockTransactionRecord[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);
  const [activeTab, setActiveTab] = useState<"stocks" | "transactions">("stocks");
  const [stockBranchMap, setStockBranchMap] = useState<Map<string, string>>(new Map());
  const [allBranchesAlertCount, setAllBranchesAlertCount] = useState<number>(0);
  const [txSearch, setTxSearch] = useState("");
  const [txTypeFilter, setTxTypeFilter] = useState<"ALL" | "IN" | "OUT" | "RESERVE" | "RETURN">("ALL");
  const [txDateFrom, setTxDateFrom] = useState("");
  const [txDateTo, setTxDateTo] = useState("");

  const loadTransactions = useCallback(async () => {
    setLoadingTx(true);
    try {
      const [txList, invLists] = await Promise.all([
        inventoryApi.getTransactions(),
        Promise.all(
          branches.map((b) =>
            inventoryApi
              .getInventoryByBranch(b.id)
              .then((items) => ({ branchName: b.name, items }))
              .catch(() => ({ branchName: b.name, items: [] }))
          )
        ),
      ]);
      const map = new Map<string, string>();
      invLists.forEach(({ branchName, items }) => {
        items.forEach((item) => {
          if (item.id) map.set(item.id, branchName);
        });
      });
      setStockBranchMap(map);
      setTransactions(txList || []);
    } catch {
      setTransactions([]);
    } finally {
      setLoadingTx(false);
    }
  }, [branches]);

  useEffect(() => {
    if (activeTab === "transactions") {
      loadTransactions();
    }
  }, [activeTab, loadTransactions]);

  // Đếm tổng số mặt hàng sắp hết / hết hàng trên toàn bộ chi nhánh (cho Admin)
  useEffect(() => {
    if (isBranchScoped || branches.length === 0) return;
    let cancelled = false;
    Promise.all(
      branches.map((b) => inventoryApi.getInventoryByBranch(b.id).catch(() => []))
    ).then((invLists) => {
      if (cancelled) return;
      let count = 0;
      invLists.forEach((items) => {
        items.forEach((item) => {
          const avail =
            typeof item.available === "number"
              ? item.available
              : Number(item.quantity) - Number(item.reserved_quantity);
          if (avail <= 5) count++;
        });
      });
      setAllBranchesAlertCount(count);
    });
    return () => {
      cancelled = true;
    };
  }, [isBranchScoped, branches]);

  const totalAlertCount = isBranchScoped
    ? stats.lowStockSkus + stats.outOfStockSkus
    : allBranchesAlertCount;

  // Phân trang danh sách tồn kho & lịch sử giao dịch
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [txPage, setTxPage] = useState(1);
  const [txPageSize, setTxPageSize] = useState(10);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter, activeBranchId, sortField, sortOrder]);

  useEffect(() => {
    setTxPage(1);
  }, [txSearch, txTypeFilter, txDateFrom, txDateTo]);

  const paginatedInventory = paginate(filteredInventory, page, pageSize);
  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    const fromTime = txDateFrom ? new Date(`${txDateFrom}T00:00:00`).getTime() : null;
    const toTime = txDateTo ? new Date(`${txDateTo}T23:59:59.999`).getTime() : null;

    return [...transactions]
      .reverse()
      .filter((tx) => {
        if (txTypeFilter !== "ALL") {
          if (txTypeFilter === "RETURN") {
            if (tx.type === "IN" || tx.type === "OUT" || tx.type === "RESERVE") return false;
          } else if (tx.type !== txTypeFilter) {
            return false;
          }
        }
        if (q) {
          const cleanQ = q.replace(/^#/, "");
          const branchNameLower = (stockBranchMap.get(tx.stock_id) || "").toLowerCase();
          const stockIdLower = (tx.stock_id || "").toLowerCase();
          const refLower = (tx.reference_id || "").toLowerCase();
          const branchMatch = branchNameLower.includes(q);
          const stockMatch = stockIdLower.includes(cleanQ);
          const refMatch = refLower.includes(cleanQ) || refLower.includes(q);
          if (!branchMatch && !stockMatch && !refMatch) return false;
        }
        if (fromTime !== null || toTime !== null) {
          const t = new Date(tx.created_at).getTime();
          if (fromTime !== null && t < fromTime) return false;
          if (toTime !== null && t > toTime) return false;
        }
        return true;
      });
  }, [transactions, stockBranchMap, txSearch, txTypeFilter, txDateFrom, txDateTo]);
  const paginatedTransactions = paginate(filteredTransactions, txPage, txPageSize);

  const handleToggleSort = (field: "name" | "quantity" | "available") => {
    const nextOrder = sortField === field && sortOrder === "asc" ? "desc" : "asc";
    setSortField(field);
    setSortOrder(nextOrder);
    updateUrlParam({ sort: `${field}-${nextOrder}` });
  };

  const inStockCount = Math.max(0, stats.totalSkus - stats.lowStockSkus - stats.outOfStockSkus);

  const statusChips = [
    { id: "ALL", label: "Tất cả" },
    { id: "IN_STOCK", label: "Còn hàng" },
    { id: "LOW_STOCK", label: "Sắp hết" },
    { id: "OUT_OF_STOCK", label: "Hết hàng" },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header & Branch Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-border/60">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            Quản Lý Tồn Kho
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-1">
            {canRestock
              ? "Theo dõi tồn kho và nhập hàng cho từng chi nhánh"
              : "Hàng do công ty nhập về, chi nhánh chỉ xem số lượng"}
          </p>
        </div>

        {/* Nút Nhập kho & Chọn chi nhánh */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!isBranchScoped && (
            <div ref={branchDropdownRef} className="relative">
              <button
                type="button"
                aria-label="Chọn chi nhánh quản lý kho"
                aria-haspopup="listbox"
                aria-expanded={branchDropdownOpen}
                onClick={() => setBranchDropdownOpen((v) => !v)}
                className="h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-soft text-xs font-bold text-foreground flex items-center justify-between gap-2 shadow-xs transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/25 min-w-[200px]"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span className="text-muted hidden sm:inline">Chi nhánh:</span>
                  <span className="truncate">{activeBranch?.name || "Chọn chi nhánh"}</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform ${
                    branchDropdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {branchDropdownOpen && (
                <ul
                  role="listbox"
                  className="absolute right-0 z-40 mt-1.5 w-full min-w-[240px] max-h-64 overflow-y-auto rounded-xl border border-border bg-surface shadow-modal py-1"
                >
                  {branches.map((b) => {
                    const isSelected = b.id === activeBranchId;
                    return (
                      <li
                        key={b.id}
                        role="option"
                        aria-selected={isSelected}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setActiveBranchId(b.id);
                          updateUrlParam({ branchId: b.id });
                          setBranchDropdownOpen(false);
                        }}
                        className={`px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-primary-tint/60 font-bold text-primary-dark"
                            : "font-medium text-foreground hover:bg-primary-tint/40"
                        }`}
                      >
                        <span className="truncate">{b.name}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {totalAlertCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate("/admin/inventory/alerts")}
              className="rounded-xl text-xs font-bold flex items-center gap-1.5 border-warning/40 bg-warning-pastel/60 text-warning-dark hover:bg-warning-pastel hover:border-warning/60 shadow-xs"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Cảnh báo hết hàng</span>
            </Button>
          )}

          {canRestock && (
            <Button
              variant="default"
              size="sm"
              onClick={() => openRestockPage()}
              className="rounded-xl text-xs font-bold flex items-center gap-1.5 bg-primary hover:bg-primary-dark text-white shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Nhập hàng vào kho</span>
            </Button>
          )}
        </div>
      </div>

      {/* 5 Thẻ thống kê nhanh */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5 border border-border shadow-card bg-surface rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-muted text-xs">
            <span className="font-bold">Tổng số lượng</span>
            <Layers className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-foreground">
            {isLoading ? <Skeleton className="h-7 w-16" /> : stats.totalQuantity.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-border shadow-card bg-surface rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-muted text-xs">
            <span className="font-bold">Tổng sản phẩm</span>
            <Package className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-foreground">
            {isLoading ? <Skeleton className="h-7 w-16" /> : stats.totalSkus}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-success/30 shadow-card bg-pastel-mint/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-success-dark text-xs">
            <span className="font-bold">Sản phẩm còn hàng</span>
            <CheckCircle2 className="w-4 h-4 text-success-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-success-dark">
            {isLoading ? <Skeleton className="h-7 w-16" /> : inStockCount}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-warning/30 shadow-card bg-warning-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-warning-dark text-xs">
            <span className="font-bold">Sản phẩm sắp hết</span>
            <AlertTriangle className="w-4 h-4 text-warning-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-warning-dark">
            {isLoading ? <Skeleton className="h-7 w-16" /> : stats.lowStockSkus}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-danger/30 shadow-card bg-danger-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-danger-dark text-xs">
            <span className="font-bold">Sản phẩm hết hàng</span>
            <XCircle className="w-4 h-4 text-danger-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-danger-dark">
            {isLoading ? <Skeleton className="h-7 w-16" /> : stats.outOfStockSkus}
          </div>
        </Card>
      </div>

      {/* Bộ lọc trạng thái & nút Lịch sử trên cùng một hàng */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {statusChips.map((chip) => {
          const isActive = activeTab === "stocks" && statusFilter === chip.id;
          return (
            <button
              key={chip.id}
              onClick={() => {
                setActiveTab("stocks");
                setStatusFilter(chip.id as StockFilterStatus);
                updateUrlParam({ status: chip.id });
              }}
              className={`flex items-center px-3.5 py-1.5 rounded-2xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                isActive
                  ? "bg-primary text-white shadow-xs ring-2 ring-primary/20"
                  : "bg-surface hover:bg-surface-soft text-muted hover:text-foreground border border-border/70"
              }`}
            >
              <span>{chip.label}</span>
            </button>
          );
        })}

        <button
          onClick={() => setActiveTab("transactions")}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
            activeTab === "transactions"
              ? "bg-primary text-white shadow-xs ring-2 ring-primary/20"
              : "bg-surface hover:bg-surface-soft text-muted hover:text-foreground border border-border/70"
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Lịch sử</span>
        </button>
      </div>

      {activeTab === "stocks" ? (
        <>
          {/* Bảng Quản Lý Tồn Kho */}
          <Card className="border border-border shadow-card bg-surface rounded-3xl">
            {/* Controls: Search (leftmost), Sort/Filter, Clear */}
            <div className="p-4 sm:p-5 border-b border-border flex flex-wrap gap-2.5 items-center justify-start">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
                <Input
                  placeholder="Tìm theo tên sản phẩm, mã sản phẩm..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    updateUrlParam({ search: e.target.value });
                  }}
                  className="pl-10 rounded-xl bg-surface-soft text-xs h-10"
                />
              </div>

              <FilterSelect
                value={currentSortOption.value}
                options={SORT_OPTIONS}
                onChange={(val) => {
                  const opt = SORT_OPTIONS.find((o) => o.value === val);
                  if (opt) {
                    setSortField(opt.field);
                    setSortOrder(opt.order);
                    updateUrlParam({ sort: opt.value });
                  }
                }}
                ariaLabel="Sắp xếp danh sách tồn kho"
                icon={<ArrowUpDown className="w-3.5 h-3.5 text-muted shrink-0" />}
              />

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  statusFilter === "ALL" &&
                  !searchTerm.trim() &&
                  sortField === "available" &&
                  sortOrder === "asc"
                }
                onClick={() => {
                  setStatusFilter("ALL");
                  setSearchTerm("");
                  setSortField("available");
                  setSortOrder("asc");
                  setPage(1);
                  updateUrlParam({ status: null, search: null, sort: null });
                }}
                className="h-10 w-10 p-0 rounded-xl flex items-center justify-center shrink-0"
                aria-label="Đặt lại bộ lọc"
                title="Đặt lại bộ lọc"
              >
                <RotateCcw className="w-4 h-4" />
              </Button>
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left" aria-label="Bảng tồn kho">
                <thead className="text-xs font-bold text-muted bg-surface-soft border-b border-border">
                  <tr>
                    <th
                      className="px-5 py-3.5 cursor-pointer select-none"
                      onClick={() => handleToggleSort("name")}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>Sản phẩm</span>
                        <ArrowUpDown className="w-3 h-3 text-muted" />
                      </div>
                    </th>
                    <th className="px-5 py-3.5">Mã sản phẩm</th>
                    <th
                      className="px-5 py-3.5 text-right cursor-pointer select-none"
                      onClick={() => handleToggleSort("quantity")}
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        <span>Tổng tồn</span>
                        <ArrowUpDown className="w-3 h-3 text-muted" />
                      </div>
                    </th>
                    <th className="px-5 py-3.5 text-right">Đang giữ chỗ</th>
                    <th
                      className="px-5 py-3.5 text-right cursor-pointer select-none"
                      onClick={() => handleToggleSort("available")}
                    >
                      <div className="flex items-center justify-end gap-1.5 text-primary-dark">
                        <span>Khả dụng</span>
                        <ArrowUpDown className="w-3 h-3 text-primary-dark" />
                      </div>
                    </th>
                    <th className="px-5 py-3.5 text-center">Trạng thái</th>
                    {canRestock && <th className="px-5 py-3.5 text-right">Thao tác</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        <td className="px-5 py-3.5"><Skeleton className="h-4 w-40" /></td>
                        <td className="px-5 py-3.5"><Skeleton className="h-4 w-20" /></td>
                        <td className="px-5 py-3.5 text-right"><Skeleton className="h-4 w-12 ml-auto" /></td>
                        <td className="px-5 py-3.5 text-right"><Skeleton className="h-4 w-12 ml-auto" /></td>
                        <td className="px-5 py-3.5 text-right"><Skeleton className="h-4 w-12 ml-auto" /></td>
                        <td className="px-5 py-3.5 text-center"><Skeleton className="h-6 w-20 mx-auto rounded-full" /></td>
                        {canRestock && <td className="px-5 py-3.5 text-right"><Skeleton className="h-8 w-20 ml-auto rounded-xl" /></td>}
                      </tr>
                    ))
                  ) : filteredInventory.length === 0 ? (
                    <tr>
                      <td colSpan={canRestock ? 7 : 6} className="px-6 py-12 text-center text-xs text-muted">
                        Không tìm thấy sản phẩm nào trong kho chi nhánh này phù hợp với bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    paginatedInventory.map((item) => {
                      const isOut = item.available <= 0;
                      const isLow = item.available > 0 && item.available <= 5;

                      return (
                        <tr key={item.id} className="hover:bg-surface-soft/60 transition-colors">
                          <td className="px-5 py-3.5 max-w-[260px]">
                            <div
                              className="font-bold text-foreground text-sm truncate"
                              title={item.product_name}
                            >
                              {item.product_name}
                            </div>
                          </td>

                          <td className="px-5 py-3.5 max-w-[140px]">
                            <span
                              className="block font-mono text-xs text-muted truncate"
                              title={item.sku}
                            >
                              {item.sku}
                            </span>
                          </td>

                          <td className="px-5 py-3.5 text-right font-bold text-foreground">
                            {item.quantity}
                          </td>

                          <td className="px-5 py-3.5 text-right text-xs font-semibold text-purple-700">
                            {item.reserved_quantity > 0 ? `+${item.reserved_quantity}` : "0"}
                          </td>

                          <td className="px-5 py-3.5 text-right">
                            <span
                              className={`font-black text-sm ${
                                isOut
                                  ? "text-danger-dark"
                                  : isLow
                                  ? "text-warning-dark"
                                  : "text-primary-dark"
                              }`}
                            >
                              {item.available}
                            </span>
                          </td>

                          <td className="px-5 py-3.5 text-center">
                            {isOut ? (
                              <Badge variant="destructive">Hết hàng</Badge>
                            ) : isLow ? (
                              <Badge variant="warning">Sắp hết</Badge>
                            ) : (
                              <Badge variant="success">Còn hàng</Badge>
                            )}
                          </td>

                          {canRestock && (
                            <td className="px-5 py-3.5 text-right whitespace-nowrap">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openRestockPage(item.product_id)}
                                className="rounded-xl border-primary/25 hover:bg-primary-tint text-primary-dark text-xs font-bold h-8 whitespace-nowrap"
                              >
                                + Nhập
                              </Button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-border/60">
              {paginatedInventory.map((item) => {
                const isOut = item.available <= 0;
                const isLow = item.available > 0 && item.available <= 5;
                return (
                  <div key={item.id} className="p-4 space-y-3 bg-surface">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-bold text-foreground truncate" title={item.product_name}>
                          {item.product_name}
                        </h4>
                        <p className="text-[11px] font-mono text-muted truncate" title={item.sku}>
                          SKU: {item.sku}
                        </p>
                      </div>
                      {isOut ? (
                        <Badge variant="destructive">Hết hàng</Badge>
                      ) : isLow ? (
                        <Badge variant="warning">Sắp hết</Badge>
                      ) : (
                        <Badge variant="success">Còn hàng</Badge>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-2xl bg-surface-soft text-center text-xs border border-border/60">
                      <div>
                        <span className="text-[10px] text-muted block">Tổng tồn</span>
                        <strong className="font-bold text-foreground">{item.quantity}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-purple-700 block">Đang giữ</span>
                        <strong className="font-bold text-purple-700">
                          {item.reserved_quantity > 0 ? `+${item.reserved_quantity}` : "0"}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-primary-dark block font-semibold">Khả dụng</span>
                        <strong className="font-black text-primary-dark">{item.available}</strong>
                      </div>
                    </div>

                    {canRestock && (
                      <div className="flex justify-end pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openRestockPage(item.product_id)}
                          className="rounded-xl text-xs font-semibold gap-1.5 h-8 border-primary/30 text-primary-dark hover:bg-primary-tint"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Nhập
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Phân trang */}
            <Pagination
              page={page}
              pageSize={pageSize}
              total={filteredInventory.length}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              className="px-4 py-3 border-t border-border bg-surface-soft/40"
            />
          </Card>
        </>
      ) : (
        /* KHỐI LỊCH SỬ GIAO DỊCH KHO */
        <Card className="rounded-3xl border border-border shadow-card bg-surface">
          {/* Bộ lọc lịch sử giao dịch */}
          <div className="p-4 sm:p-5 border-b border-border flex flex-wrap gap-2.5 items-center justify-start">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
              <Input
                placeholder="Tìm theo chi nhánh, mã đơn hàng..."
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                className="pl-10 rounded-xl bg-surface-soft text-xs h-10"
              />
            </div>

            <FilterSelect
              value={txTypeFilter}
              options={TX_TYPE_OPTIONS}
              onChange={setTxTypeFilter}
              ariaLabel="Lọc theo loại giao dịch"
            />

            <DateRangePicker
              startDate={txDateFrom}
              endDate={txDateTo}
              onChange={({ startDate, endDate }) => {
                setTxDateFrom(startDate);
                setTxDateTo(endDate);
              }}
              placeholder="Chọn khoảng ngày..."
              aria-label="Lọc theo khoảng ngày"
              triggerClassName="h-10"
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!txSearch.trim() && txTypeFilter === "ALL" && !txDateFrom && !txDateTo}
              onClick={() => {
                setTxSearch("");
                setTxTypeFilter("ALL");
                setTxDateFrom("");
                setTxDateTo("");
                setTxPage(1);
              }}
              className="h-10 w-10 p-0 rounded-xl flex items-center justify-center shrink-0"
              aria-label="Đặt lại bộ lọc lịch sử"
              title="Đặt lại bộ lọc"
            >
              <RotateCcw className="w-4 h-4" />
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" aria-label="Bảng lịch sử giao dịch kho">
              <thead className="bg-surface-soft text-xs font-bold text-muted border-b border-border">
                <tr>
                  <th scope="col" className="py-3.5 px-4">Thời gian</th>
                  <th scope="col" className="py-3.5 px-4">Loại giao dịch</th>
                  <th scope="col" className="py-3.5 px-4">Số lượng</th>
                  <th scope="col" className="py-3.5 px-4">Chi nhánh</th>
                  <th scope="col" className="py-3.5 px-4">Mã đơn hàng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {loadingTx ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="py-3.5 px-4"><Skeleton className="h-4 w-32" /></td>
                      <td className="py-3.5 px-4"><Skeleton className="h-6 w-20 rounded-full" /></td>
                      <td className="py-3.5 px-4"><Skeleton className="h-4 w-12" /></td>
                      <td className="py-3.5 px-4"><Skeleton className="h-4 w-32" /></td>
                      <td className="py-3.5 px-4"><Skeleton className="h-4 w-40" /></td>
                    </tr>
                  ))
                ) : filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-muted">
                      Không tìm thấy giao dịch kho nào phù hợp với bộ lọc.
                    </td>
                  </tr>
                ) : (
                  paginatedTransactions.map((tx) => {
                    const isPlus = tx.type === "IN";
                    const isMinus = tx.type === "OUT";
                    const createdDate = new Date(tx.created_at);
                    return (
                      <tr key={tx.id} className="hover:bg-surface-soft/60 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-foreground">
                            {createdDate.toLocaleDateString("vi-VN")}
                          </div>
                          <div className="text-[11px] text-muted">
                            {createdDate.toLocaleTimeString("vi-VN")}
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              tx.type === "IN"
                                ? "bg-pastel-mint text-success-dark border border-success/30"
                                : tx.type === "OUT"
                                ? "bg-danger-pastel text-danger-dark border border-danger/30"
                                : tx.type === "RESERVE"
                                ? "bg-warning-pastel text-warning-dark border border-warning/30"
                                : "bg-primary-tint text-primary-dark border border-primary/30"
                            }`}
                          >
                            {tx.type === "IN"
                              ? "Nhập kho"
                              : tx.type === "OUT"
                              ? "Xuất kho"
                              : tx.type === "RESERVE"
                              ? "Giữ chỗ"
                              : "Hoàn kho"}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 font-black">
                          <span className={isPlus ? "text-success-dark" : isMinus ? "text-danger-dark" : "text-muted"}>
                            {isPlus ? `+${tx.quantity}` : isMinus ? `-${tx.quantity}` : `${tx.quantity}`}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-xs font-medium text-foreground">
                          {stockBranchMap.get(tx.stock_id) || "-"}
                        </td>

                        <td
                          className="py-3.5 px-4 font-mono text-[11px] text-muted"
                          title={tx.reference_id || undefined}
                        >
                          {tx.reference_id ? `#${tx.reference_id.slice(0, 8)}` : "-"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {!loadingTx && (
            <Pagination
              page={txPage}
              pageSize={txPageSize}
              total={filteredTransactions.length}
              onPageChange={setTxPage}
              onPageSizeChange={(size) => {
                setTxPageSize(size);
                setTxPage(1);
              }}
              className="px-4 py-3 border-t border-border bg-surface-soft/40"
            />
          )}
        </Card>
      )}
    </div>
  );
}
