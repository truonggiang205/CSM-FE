import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Package,
  Plus,
  Search,
  XCircle,
} from "lucide-react";
import { branchApi } from "../../../api/branchApi";
import { inventoryApi } from "../../../api/inventoryApi";
import { productApi } from "../../../api/productApi";
import { Branch } from "../../../types/branch";
import { useAuthStore } from "../../../store/useAuthStore";
import { RefreshButton } from "../../../components/admin/PageHeader";
import { EmptyState } from "../../../components/admin/EmptyState";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { FilterSelect } from "../../../components/ui/FilterSelect";
import { Input } from "../../../components/ui/Input";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { Skeleton } from "../../../components/ui/Skeleton";

interface StockAlertRow {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  branchId: string;
  branchName: string;
  quantity: number;
  reserved: number;
  available: number;
  status: "OUT_OF_STOCK" | "LOW_STOCK";
}

export function LowStockAlertsPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  const isBranchScoped = !isAdmin && Boolean(user?.branch_id);
  // Hàng do công ty (admin) nhập về; chi nhánh chỉ xem
  const canRestock = isAdmin;

  const [branches, setBranches] = useState<Branch[]>([]);
  const [rows, setRows] = useState<StockAlertRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    isBranchScoped && user?.branch_id ? user.branch_id : "ALL"
  );
  const [statusFilter, setStatusFilter] = useState<"ALL" | "OUT_OF_STOCK" | "LOW_STOCK">("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [branchesRes, productsRes] = await Promise.all([
        branchApi.getBranches().catch(() => []),
        productApi.getProducts().catch(() => []),
      ]);
      setBranches(branchesRes || []);

      const targetBranches =
        isBranchScoped && user?.branch_id
          ? branchesRes.filter((b) => b.id === user.branch_id)
          : branchesRes;

      const productMap = new Map<string, { name?: string; sku?: string }>();
      productsRes.forEach((p) => {
        if (p.id) productMap.set(String(p.id), p);
        if (p.sku) productMap.set(String(p.sku), p);
      });

      const invLists = await Promise.all(
        targetBranches.map((b) => inventoryApi.getInventoryByBranch(b.id).catch(() => []))
      );

      const alerts: StockAlertRow[] = [];
      invLists.forEach((branchStock, idx) => {
        const b = targetBranches[idx];
        branchStock.forEach((item) => {
          const avail =
            typeof item.available === "number"
              ? item.available
              : Number(item.quantity) - Number(item.reserved_quantity);
          if (avail <= 5) {
            const prod =
              productMap.get(String(item.product_id)) ||
              (item.sku ? productMap.get(String(item.sku)) : undefined);
            alerts.push({
              id: item.id || `${b.id}-${item.product_id}`,
              productId: String(item.product_id),
              productName:
                prod?.name ||
                item.product_name ||
                `Sản phẩm ${String(item.product_id).slice(0, 8)}`,
              sku: item.sku || prod?.sku || `SKU-${String(item.product_id).slice(0, 6)}`,
              branchId: b.id,
              branchName: b.name,
              quantity: Number(item.quantity) || 0,
              reserved: Number(item.reserved_quantity) || 0,
              available: Math.max(0, avail),
              status: avail <= 0 ? "OUT_OF_STOCK" : "LOW_STOCK",
            });
          }
        });
      });

      alerts.sort((a, b) => a.available - b.available || a.productName.localeCompare(b.productName, "vi"));
      setRows(alerts);
    } finally {
      setLoading(false);
    }
  }, [isBranchScoped, user?.branch_id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setPage(1);
  }, [selectedBranchId, statusFilter, search]);

  const branchScopedRows = useMemo(() => {
    if (selectedBranchId === "ALL") return rows;
    return rows.filter((r) => r.branchId === selectedBranchId);
  }, [rows, selectedBranchId]);

  const outCount = useMemo(
    () => branchScopedRows.filter((r) => r.status === "OUT_OF_STOCK").length,
    [branchScopedRows]
  );
  const lowCount = useMemo(
    () => branchScopedRows.filter((r) => r.status === "LOW_STOCK").length,
    [branchScopedRows]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branchScopedRows.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (q) {
        const hit =
          r.productName.toLowerCase().includes(q) ||
          r.sku.toLowerCase().includes(q) ||
          r.branchName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [branchScopedRows, statusFilter, search]);

  const paginatedRows = paginate(filteredRows, page, pageSize);
  const showBranchCol = isAdmin && selectedBranchId === "ALL";

  const ownBranchId = user?.branch_id;
  const scopedBranchName = useMemo(() => {
    if (isBranchScoped && ownBranchId) {
      return branches.find((b) => b.id === ownBranchId)?.name ?? ownBranchId;
    }
    if (selectedBranchId !== "ALL") {
      return branches.find((b) => b.id === selectedBranchId)?.name ?? "Chi nhánh đã chọn";
    }
    return "toàn bộ các chi nhánh";
  }, [isBranchScoped, ownBranchId, selectedBranchId, branches]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate("/admin/inventory")}
            aria-label="Quay lại quản lý tồn kho"
            title="Quay lại quản lý tồn kho"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-border bg-surface text-muted hover:text-foreground hover:border-primary/40 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
              Cảnh báo sắp hết / hết hàng
            </h1>
            <p className="text-xs sm:text-sm text-muted mt-0.5">
              Danh sách sản phẩm có tồn khả dụng từ 5 trở xuống tại {scopedBranchName}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isAdmin && (
            <FilterSelect
              value={selectedBranchId}
              onChange={setSelectedBranchId}
              ariaLabel="Lọc theo chi nhánh"
              align="right"
              icon={<Building2 className="w-4 h-4 text-primary shrink-0" />}
              options={[
                { value: "ALL", label: "Tất cả chi nhánh" },
                ...branches.map((b) => ({ value: b.id, label: b.name })),
              ]}
            />
          )}
          <RefreshButton onClick={loadData} loading={loading} />
        </div>
      </div>

      {/* 3 Thẻ thống kê nhanh */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Card className="p-4 rounded-2xl border border-border bg-surface shadow-card flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-muted">Tổng mặt hàng cảnh báo</p>
            <p className="text-2xl font-bold text-foreground tabular-nums mt-1">
              {loading ? <Skeleton className="h-7 w-12" /> : branchScopedRows.length}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-pastel-mint text-primary-dark flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
        </Card>

        <Card className="p-4 rounded-2xl border border-border bg-surface shadow-card flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-muted">Đã hết hàng</p>
            <p className="text-2xl font-bold text-danger-dark tabular-nums mt-1">
              {loading ? <Skeleton className="h-7 w-12" /> : outCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-danger-pastel text-danger-dark flex items-center justify-center shrink-0">
            <XCircle className="w-5 h-5" />
          </div>
        </Card>

        <Card className="p-4 rounded-2xl border border-border bg-surface shadow-card flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-muted">Sắp hết hàng (1 – 5)</p>
            <p className="text-2xl font-bold text-warning-dark tabular-nums mt-1">
              {loading ? <Skeleton className="h-7 w-12" /> : lowCount}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-warning-pastel text-warning-dark flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </Card>
      </div>

      {/* Bảng danh sách */}
      <Card className="rounded-2xl border border-border bg-surface shadow-card overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
            <Input
              placeholder="Tìm theo tên sản phẩm, mã sản phẩm, chi nhánh..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10 rounded-xl bg-surface-soft text-xs h-10"
            />
          </div>

          <div
            className="bg-surface-soft p-1 rounded-xl border border-border flex items-center"
            role="group"
            aria-label="Lọc theo mức tồn kho"
          >
            {(
              [
                ["ALL", "Tất cả"],
                ["OUT_OF_STOCK", "Hết hàng"],
                ["LOW_STOCK", "Sắp hết"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={statusFilter === val}
                onClick={() => setStatusFilter(val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  statusFilter === val
                    ? "bg-surface text-primary-dark shadow-sm"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs" aria-label="Danh sách sản phẩm sắp hết hoặc hết hàng">
            <thead className="bg-surface-soft text-xs font-bold text-muted border-b border-border">
              <tr>
                <th scope="col" className="px-5 py-3.5">Sản phẩm</th>
                <th scope="col" className="px-4 py-3.5">Mã sản phẩm</th>
                {showBranchCol && <th scope="col" className="px-4 py-3.5">Chi nhánh</th>}
                <th scope="col" className="px-4 py-3.5 text-right">Tổng tồn</th>
                <th scope="col" className="px-4 py-3.5 text-right">Đang giữ chỗ</th>
                <th scope="col" className="px-4 py-3.5 text-right text-primary-dark">Khả dụng</th>
                <th scope="col" className="px-4 py-3.5 text-center">Trạng thái</th>
                {canRestock && <th scope="col" className="px-5 py-3.5 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-5 py-3.5"><Skeleton className="h-4 w-44" /></td>
                    <td className="px-4 py-3.5"><Skeleton className="h-4 w-24" /></td>
                    {showBranchCol && <td className="px-4 py-3.5"><Skeleton className="h-4 w-32" /></td>}
                    <td className="px-4 py-3.5 text-right"><Skeleton className="h-4 w-10 ml-auto" /></td>
                    <td className="px-4 py-3.5 text-right"><Skeleton className="h-4 w-10 ml-auto" /></td>
                    <td className="px-4 py-3.5 text-right"><Skeleton className="h-4 w-10 ml-auto" /></td>
                    <td className="px-4 py-3.5 text-center"><Skeleton className="h-6 w-20 mx-auto rounded-full" /></td>
                    {canRestock && <td className="px-5 py-3.5 text-right"><Skeleton className="h-8 w-20 ml-auto rounded-lg" /></td>}
                  </tr>
                ))
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6 + (showBranchCol ? 1 : 0) + (canRestock ? 1 : 0)}>
                    <EmptyState
                      compact
                      icon={Package}
                      title="Không có mặt hàng nào cần cảnh báo"
                      description="Tồn kho tại phạm vi đang chọn hiện đang ổn định."
                    />
                  </td>
                </tr>
              ) : (
                paginatedRows.map((item) => {
                  const isOut = item.status === "OUT_OF_STOCK";
                  return (
                    <tr key={item.id} className="hover:bg-surface-soft/50 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="text-sm font-medium text-foreground truncate max-w-[260px]" title={item.productName}>
                          {item.productName}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-muted whitespace-nowrap">
                        {item.sku}
                      </td>
                      {showBranchCol && (
                        <td className="px-4 py-3.5 font-medium text-foreground whitespace-nowrap">
                          {item.branchName}
                        </td>
                      )}
                      <td className="px-4 py-3.5 text-right font-semibold text-foreground tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="px-4 py-3.5 text-right text-muted tabular-nums">
                        {item.reserved}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-bold tabular-nums ${
                          isOut ? "text-danger-dark" : "text-warning-dark"
                        }`}
                      >
                        {item.available}
                      </td>
                      <td className="px-4 py-3.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            isOut
                              ? "bg-danger-pastel text-danger-dark border border-danger/30"
                              : "bg-warning-pastel text-warning-dark border border-warning/30"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isOut ? "bg-danger-dark" : "bg-warning-dark"
                            }`}
                          />
                          {isOut ? "Hết hàng" : "Sắp hết"}
                        </span>
                      </td>
                      {canRestock && (
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              const params = new URLSearchParams();
                              params.set("branchId", item.branchId);
                              params.set("productId", item.productId);
                              navigate(`/admin/inventory/restock?${params.toString()}`);
                            }}
                            className="h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 hover:bg-primary hover:text-white hover:border-primary"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Nhập kho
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

        {!loading && filteredRows.length > 0 && (
          <Pagination
            page={page}
            pageSize={pageSize}
            total={filteredRows.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            className="px-4 py-3 border-t border-border bg-surface-soft/40"
          />
        )}
      </Card>
    </div>
  );
}

export default LowStockAlertsPage;
