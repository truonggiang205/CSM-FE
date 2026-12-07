import { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Building2,
  Search,
  Plus,
  MapPin,
  Phone,
  Trash2,
  AlertCircle,
  Copy,
  ExternalLink,
  X,
  RotateCcw,
  CheckCircle2,
  PauseCircle,
  Eye,
  Pencil,
  ToggleLeft,
  ToggleRight,
  Sparkles,
  ArrowUpDown,
} from "lucide-react";
import { branchApi } from "../../../api/branchApi";
import { Branch } from "../../../types/branch";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { FilterSelect, FilterSelectOption } from "../../../components/ui/FilterSelect";
import { toast } from "../../../store/useToastStore";
import { useAuthStore } from "../../../store/useAuthStore";
import { PageHeader } from "../../../components/admin/PageHeader";
import { RowActionsMenu, type RowAction } from "../../../components/admin/RowActionsMenu";

type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";
type CoordFilter = "ALL" | "HAS_COORDS" | "NO_COORDS";
type BranchSort = "NAME_ASC" | "NAME_DESC";

const COORD_OPTIONS: readonly FilterSelectOption<CoordFilter>[] = [
  { value: "ALL", label: "Mọi tọa độ" },
  { value: "HAS_COORDS", label: "Đã gắn tọa độ" },
  { value: "NO_COORDS", label: "Chưa có tọa độ" },
];

const BRANCH_SORT_OPTIONS: readonly FilterSelectOption<BranchSort>[] = [
  { value: "NAME_ASC", label: "Tên A → Z" },
  { value: "NAME_DESC", label: "Tên Z → A" },
];

const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "Tất cả" },
  { value: "ACTIVE", label: "Đang hoạt động" },
  { value: "INACTIVE", label: "Tạm ngưng" },
];

export function BranchesPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  const navigate = useNavigate();
  const location = useLocation();

  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilterRaw] = useState<StatusFilter>("ALL");
  const [coordFilter, setCoordFilterRaw] = useState<CoordFilter>("ALL");
  const [sortBy, setSortByRaw] = useState<BranchSort>("NAME_ASC");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeRaw] = useState(10);

  const [deletingBranch, setDeletingBranch] = useState<Branch | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const setStatusFilter = (v: StatusFilter) => {
    setStatusFilterRaw(v);
    setPage(1);
  };
  const setPageSize = (v: number) => {
    setPageSizeRaw(v);
    setPage(1);
  };

  const showToast = (msg: string) => {
    toast.success(msg);
  };

  useEffect(() => {
    const state = location.state as { toast?: { type: "success" | "error"; text: string } } | null;
    if (state?.toast) {
      if (state.toast.type === "error") toast.error(state.toast.text);
      else toast.success(state.toast.text);
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, [location.state]);

  const fetchBranches = async () => {
    setLoading(true);
    try {
      const data = await branchApi.getAllBranchesAdmin();
      setBranches(Array.isArray(data) ? data : []);
    } catch {
      setBranches([]);
      setPageError("Không thể tải danh sách chi nhánh. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBranches();
  }, []);

  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    toast.success("Đã sao chép ID chi nhánh");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleToggleActive = async (branch: Branch) => {
    setPageError(null);
    const nextStatus = branch.is_active === false;
    try {
      await branchApi.updateBranch(branch.id, { is_active: nextStatus });
      showToast(`Đã ${nextStatus ? "kích hoạt lại" : "tạm ngưng"} chi nhánh "${branch.name}"!`);
      await fetchBranches();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Không thể thay đổi trạng thái chi nhánh.";
      const errText = Array.isArray(msg) ? msg.join(", ") : msg;
      setPageError(errText);
      toast.error(errText);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingBranch) return;
    setIsDeleting(true);
    setPageError(null);
    try {
      await branchApi.deleteBranch(deletingBranch.id);
      showToast(`Đã vô hiệu hoá chi nhánh "${deletingBranch.name}"!`);
      setDeletingBranch(null);
      await fetchBranches();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Không thể vô hiệu hoá chi nhánh này.";
      const errText = Array.isArray(msg) ? msg.join(", ") : msg;
      setPageError(errText);
      toast.error(errText);
      setDeletingBranch(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const stats = useMemo(() => {
    const active = branches.filter((b) => b.is_active !== false).length;
    return { total: branches.length, active, inactive: branches.length - active };
  }, [branches]);

  const filteredBranches = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const list = branches.filter((b) => {
      const matchesSearch =
        !q ||
        b.name.toLowerCase().includes(q) ||
        (b.address && b.address.toLowerCase().includes(q)) ||
        (b.phone && b.phone.toLowerCase().includes(q)) ||
        b.id.toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && b.is_active !== false) ||
        (statusFilter === "INACTIVE" && b.is_active === false);
      const hasCoords = b.latitude != null && b.longitude != null;
      const matchesCoord =
        coordFilter === "ALL" ||
        (coordFilter === "HAS_COORDS" && hasCoords) ||
        (coordFilter === "NO_COORDS" && !hasCoords);
      return matchesSearch && matchesStatus && matchesCoord;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "NAME_DESC") return b.name.localeCompare(a.name, "vi");
      return a.name.localeCompare(b.name, "vi");
    });
    return sorted;
  }, [branches, searchQuery, statusFilter, coordFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredBranches.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedBranches = paginate(filteredBranches, currentPage, pageSize);

  const hasFilters =
    Boolean(searchQuery.trim()) || statusFilter !== "ALL" || coordFilter !== "ALL" || sortBy !== "NAME_ASC";
  const resetFilters = () => {
    setSearchQuery("");
    setStatusFilterRaw("ALL");
    setCoordFilterRaw("ALL");
    setSortByRaw("NAME_ASC");
    setPage(1);
  };

  const buildRowActions = (b: Branch): RowAction[] => {
    const isActive = b.is_active !== false;
    const actions: RowAction[] = [
      { label: "Xem chi tiết", icon: Eye, onClick: () => navigate(`/admin/branches/${b.id}`) },
    ];
    if (isAdmin) {
      actions.push(
        { label: "Chỉnh sửa", icon: Pencil, onClick: () => navigate(`/admin/branches/${b.id}/edit`) },
        {
          label: isActive ? "Tạm ngưng" : "Kích hoạt lại",
          icon: isActive ? ToggleLeft : ToggleRight,
          onClick: () => handleToggleActive(b),
        },
      );
    }
    actions.push({
      label: copiedId === b.id ? "Đã sao chép ID" : "Sao chép ID",
      icon: Copy,
      onClick: () => handleCopyId(b.id),
    });
    if (b.latitude !== null && b.latitude !== undefined && b.longitude !== null && b.longitude !== undefined) {
      actions.push({
        label: "Mở trên Google Maps",
        icon: ExternalLink,
        onClick: () => window.open(`https://www.google.com/maps?q=${b.latitude},${b.longitude}`, "_blank"),
      });
    }
    if (isAdmin && isActive) {
      actions.push({
        label: "Vô hiệu hoá chi nhánh…",
        icon: Trash2,
        danger: true,
        onClick: () => setDeletingBranch(b),
      });
    }
    return actions;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản lý chi nhánh"
        subtitle="Quản lý danh sách cửa hàng và vị trí chi nhánh"
        actions={
          isAdmin ? (
            <Button
              onClick={() => navigate("/admin/branches/new")}
              className="h-9 rounded-xl gap-1.5 text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm chi nhánh</span>
            </Button>
          ) : undefined
        }
      />

      {pageError && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-danger-pastel/70 border border-danger/30 text-danger-dark text-xs font-semibold flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{pageError}</span>
          <button
            type="button"
            onClick={() => setPageError(null)}
            className="p-1 rounded hover:bg-danger/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3 Thẻ thống kê nhanh */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5 border border-border shadow-card bg-surface rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-muted text-xs">
            <span className="font-bold">Tổng chi nhánh</span>
            <Building2 className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-foreground">
            {loading ? <Skeleton className="h-7 w-14" /> : stats.total.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-success/30 shadow-card bg-pastel-mint/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-success-dark text-xs">
            <span className="font-bold">Đang hoạt động</span>
            <CheckCircle2 className="w-4 h-4 text-success-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-success-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : stats.active.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-warning/30 shadow-card bg-warning-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-warning-dark text-xs">
            <span className="font-bold">Tạm ngưng</span>
            <PauseCircle className="w-4 h-4 text-warning-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-warning-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : stats.inactive.toLocaleString("vi-VN")}
          </div>
        </Card>
      </div>

      {/* Bộ lọc trạng thái bên ngoài khung */}
      <div
        className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
        role="tablist"
        aria-label="Lọc chi nhánh theo trạng thái"
      >
        {STATUS_TABS.map((tab) => {
          const isActive = statusFilter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setStatusFilter(tab.value)}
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

      {/* Khung tìm kiếm & bảng chi nhánh */}
      <Card className="p-4 bg-surface border-border rounded-2xl space-y-4 shadow-2xs">
        <div className="flex flex-wrap gap-2.5 items-center justify-start">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Tìm tên, địa chỉ hoặc số điện thoại..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Tìm chi nhánh"
              className="pl-9 pr-9 h-10 rounded-xl text-xs bg-surface-soft"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setPage(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-muted hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
                title="Xóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <FilterSelect
            value={coordFilter}
            options={COORD_OPTIONS}
            onChange={(v) => {
              setCoordFilterRaw(v);
              setPage(1);
            }}
            ariaLabel="Lọc theo tọa độ"
            icon={<MapPin className="w-3.5 h-3.5 text-muted shrink-0" />}
          />

          <FilterSelect
            value={sortBy}
            options={BRANCH_SORT_OPTIONS}
            onChange={(v) => {
              setSortByRaw(v);
              setPage(1);
            }}
            ariaLabel="Sắp xếp chi nhánh"
            icon={<ArrowUpDown className="w-3.5 h-3.5 text-muted shrink-0" />}
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasFilters}
            onClick={resetFilters}
            className="h-10 w-10 p-0 rounded-xl flex items-center justify-center shrink-0"
            aria-label="Đặt lại bộ lọc"
            title="Đặt lại bộ lọc"
          >
            <RotateCcw className="w-4 h-4" />
          </Button>
        </div>

        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[760px] table-fixed text-left text-sm">
            <thead className="bg-surface-soft border-b border-border text-muted text-xs font-bold">
              <tr>
                <th className="px-4 py-2.5 w-[24%]">Chi nhánh</th>
                <th className="px-4 py-2.5 w-[32%]">Địa chỉ</th>
                <th className="px-4 py-2.5 w-[15%]">Điện thoại</th>
                <th className="px-4 py-2.5 w-[11%]">Tọa độ</th>
                <th className="px-4 py-2.5 w-[12%]">Trạng thái</th>
                <th className="px-4 py-2.5 w-[6%]"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-36" /></td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-52" /></td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-24" /></td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-16" /></td>
                    <td className="px-4 py-3"><div className="h-5 bg-surface-soft rounded-full w-24" /></td>
                    <td className="px-4 py-3 text-right"><div className="h-7 bg-surface-soft rounded-lg w-8 ml-auto" /></td>
                  </tr>
                ))
              ) : paginatedBranches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted">
                    <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary mx-auto mb-2">
                      <Building2 className="w-6 h-6" />
                    </div>
                    <p className="font-semibold text-foreground text-sm">
                      {branches.length === 0 ? "Chưa có chi nhánh nào" : "Không có chi nhánh phù hợp bộ lọc"}
                    </p>
                    {hasFilters && (
                      <Button variant="outline" size="sm" onClick={resetFilters} className="mt-3 rounded-xl text-xs">
                        Xóa bộ lọc
                      </Button>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedBranches.map((b) => {
                  const isActive = b.is_active !== false;
                  const hasCoords =
                    b.latitude !== null && b.latitude !== undefined && b.longitude !== null && b.longitude !== undefined;

                  return (
                    <tr key={b.id} className="hover:bg-surface-soft/50 transition-colors">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/admin/branches/${b.id}`)}
                          className="font-semibold text-sm text-foreground hover:text-primary truncate block w-full text-left cursor-pointer"
                          title={b.name}
                        >
                          {b.name}
                        </button>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 text-xs text-foreground min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-muted shrink-0" />
                          <span className="truncate" title={b.address}>
                            {b.address || "—"}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-xs text-foreground whitespace-nowrap">
                        {b.phone ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-muted" />
                            {b.phone}
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-xs">
                        {hasCoords ? (
                          <a
                            href={`https://www.google.com/maps?q=${b.latitude},${b.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline font-semibold"
                          >
                            Bản đồ <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {isActive ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-success-pastel text-success-dark whitespace-nowrap">
                            Đang hoạt động
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-surface-soft text-muted border border-border whitespace-nowrap">
                            Tạm ngưng
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end">
                          <RowActionsMenu label={`Thao tác cho ${b.name}`} actions={buildRowActions(b)} />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!loading && (
          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={filteredBranches.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            className="pt-3 border-t border-border"
          />
        )}
      </Card>

      <ConfirmDialog
        open={!!deletingBranch}
        tone="danger"
        title={`Vô hiệu hoá chi nhánh "${deletingBranch?.name || ""}"?`}
        description="Chi nhánh sẽ tạm ngưng hoạt động và ẩn khỏi danh sách đặt hàng của khách."
        confirmLabel="Vô hiệu hoá"
        cancelLabel="Hủy bỏ"
        loading={isDeleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => {
          if (!isDeleting) setDeletingBranch(null);
        }}
      />
    </div>
  );
}

export default BranchesPage;
