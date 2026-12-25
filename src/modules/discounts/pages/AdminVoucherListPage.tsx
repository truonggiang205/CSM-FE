import { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Tag,
  Search,
  Plus,
  ToggleLeft,
  ToggleRight,
  Copy,
  Check,
  AlertCircle,
  Sparkles,
  Trash2,
  CheckCircle2,
  Clock,
  PauseCircle,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Pencil,
  Eye,
  X,
  ArrowUpDown,
} from "lucide-react";
import { discountApi, VoucherItem } from "../../../api/discountApi";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { PageHeader } from "../../../components/admin/PageHeader";
import { RowActionsMenu } from "../../../components/admin/RowActionsMenu";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { FilterSelect, FilterSelectOption } from "../../../components/ui/FilterSelect";
import { DateRangePicker } from "../../../components/ui/DateTimePicker";
import { toast } from "../../../store/useToastStore";
import { useAuthStore } from "../../../store/useAuthStore";
import { formatDateTimeVN } from "../../../lib/datetime";
import { formatDailyWindow, formatVoucherScope, getVoucherGroups, getVoucherKind, VOUCHER_GROUPS } from "../../../lib/voucherConditions";
import { canTogglePromo, getPromoStatus, PromoStatus, PROMO_STATUS_META } from "../../../lib/promoStatus";

type PendingAction = { kind: "toggle" | "delete"; voucher: VoucherItem } | null;

const STATUS_HINT: Record<PromoStatus, string> = {
  ACTIVE: "Đang trong thời gian áp dụng và đang bật",
  UPCOMING: "Chưa tới thời gian bắt đầu, sẽ tự bật khi tới giờ",
  PAUSED: "Đang trong thời gian áp dụng nhưng admin đã tạm ngưng",
  SOLD_OUT: "Đã hết lượt trong thời gian áp dụng — voucher bị vô hiệu hóa và sẽ tự chuyển sang Đã kết thúc khi hết hạn",
  ENDED: "Đã quá thời gian kết thúc",
};

type VoucherSort = "END_ASC" | "USED_DESC";

const TYPE_OPTIONS: readonly FilterSelectOption<string>[] = [
  { value: "ALL", label: "Mọi loại giảm" },
  { value: "FIXED_AMOUNT", label: "Giảm tiền" },
  { value: "PERCENTAGE", label: "Giảm %" },
];

const VOUCHER_SORT_OPTIONS: readonly FilterSelectOption<VoucherSort>[] = [
  { value: "END_ASC", label: "Sắp hết hạn" },
  { value: "USED_DESC", label: "Lượt dùng nhiều nhất" },
];

const STATUS_TABS: { value: "ALL" | PromoStatus; label: string }[] = [
  { value: "ALL", label: "Tất cả" },
  { value: "ACTIVE", label: "Đang diễn ra" },
  { value: "UPCOMING", label: "Sắp diễn ra" },
  { value: "PAUSED", label: "Tạm ngưng" },
  { value: "SOLD_OUT", label: "Hết lượt" },
  { value: "ENDED", label: "Đã kết thúc" },
];

const getVoucherStatus = (v: VoucherItem, nowMs: number): PromoStatus =>
  getPromoStatus({
    isActive: v.is_active,
    startMs: new Date(v.start_date).getTime(),
    endMs: new Date(v.end_date).getTime(),
    exhausted: !!v.usage_limit && (v.used_count || 0) >= v.usage_limit,
    nowMs,
  });

export function AdminVoucherListPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  const navigate = useNavigate();
  const location = useLocation();

  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilterRaw] = useState<"ALL" | PromoStatus>("ALL");
  const [typeFilter, setTypeFilterRaw] = useState<string>("ALL");
  const [groupFilter, setGroupFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortByRaw] = useState<VoucherSort>("END_ASC");

  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeRaw] = useState(10);

  const setStatusFilter = (v: "ALL" | PromoStatus) => {
    setStatusFilterRaw(v);
    setPage(1);
  };
  const setTypeFilter = (v: string) => {
    setTypeFilterRaw(v);
    setPage(1);
  };
  const setPageSize = (v: number) => {
    setPageSizeRaw(v);
    setPage(1);
  };

  // Đồng hồ nội bộ: trạng thái tự chuyển (Sắp diễn ra → Đang diễn ra / Hết lượt → Đã kết thúc) khi tới hạn.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  const [pending, setPending] = useState<PendingAction>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    const state = location.state as { toast?: { type: "success" | "error"; text: string } } | null;
    if (state?.toast) {
      if (state.toast.type === "error") {
        toast.error(state.toast.text);
      } else {
        toast.success(state.toast.text);
      }
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, [location.state]);

  const fetchVouchers = async () => {
    try {
      setLoading(true);
      const data = await discountApi.getAllVouchers();
      setVouchers(Array.isArray(data) ? data : []);
      setNowMs(Date.now());
    } catch (err: any) {
      console.error("Lỗi tải danh sách voucher:", err);
      setPageError("Không tải được danh sách voucher. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVouchers();
  }, []);

  const showNotification = (msg: string) => {
    toast.success(msg);
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    toast.success(`Đã sao chép mã voucher ${code}`);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const readError = (err: any, fallback: string) => {
    const msg = err?.response?.data?.message || err?.message || fallback;
    return Array.isArray(msg) ? msg.join(", ") : msg;
  };

  const handleConfirmAction = async () => {
    if (!pending) return;
    const { kind, voucher } = pending;
    try {
      setActionLoading(true);
      setPageError(null);
      if (kind === "toggle") {
        await discountApi.toggleVoucher(voucher.id);
        showNotification(`Đã ${voucher.is_active ? "tạm ngưng" : "bật lại"} voucher ${voucher.code}!`);
      } else {
        await discountApi.deleteVoucher(voucher.id);
        showNotification(`Đã xoá voucher ${voucher.code}!`);
      }
      setPending(null);
      fetchVouchers();
    } catch (err: any) {
      setPending(null);
      const errText = readError(err, kind === "toggle" ? "Lỗi khi thay đổi trạng thái voucher" : "Xoá voucher thất bại");
      setPageError(errText);
      toast.error(errText);
    } finally {
      setActionLoading(false);
    }
  };

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(amount);

  const withStatus = useMemo(
    () => vouchers.map((v) => ({ voucher: v, status: getVoucherStatus(v, nowMs) })),
    [vouchers, nowMs],
  );

  const filteredVouchers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    const list = withStatus.filter(({ voucher: v, status }) => {
      const matchesSearch =
        !q || v.code.toLowerCase().includes(q) || (v.description || "").toLowerCase().includes(q);
      const matchesStatus = statusFilter === "ALL" || status === statusFilter;
      const matchesType = typeFilter === "ALL" || v.discount_type === typeFilter;
      const matchesGroup = groupFilter === "ALL" || getVoucherGroups(v).some((g) => g.id === groupFilter);
      if (!matchesSearch || !matchesStatus || !matchesType || !matchesGroup) return false;

      if (fromMs !== null || toMs !== null) {
        const sMs = new Date(v.start_date).getTime();
        const eMs = new Date(v.end_date).getTime();
        if (fromMs !== null && eMs < fromMs) return false;
        if (toMs !== null && sMs > toMs) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "USED_DESC") {
        return (b.voucher.used_count || 0) - (a.voucher.used_count || 0);
      }
      return new Date(a.voucher.end_date).getTime() - new Date(b.voucher.end_date).getTime();
    });
    return sorted;
  }, [withStatus, searchQuery, statusFilter, typeFilter, groupFilter, dateFrom, dateTo, sortBy]);

  // Loại mặt hàng lấy từ chính các voucher đang có, tên theo lúc tạo voucher
  const groupOptions = useMemo<FilterSelectOption<string>[]>(() => {
    const labels = new Map(vouchers.flatMap(getVoucherGroups).map((g) => [g.id, g.label]));
    const fixed = Object.values(VOUCHER_GROUPS);
    fixed.forEach((g) => labels.delete(g.id));
    return [
      { value: "ALL", label: "Mọi mặt hàng" },
      ...fixed.map((g) => ({ value: g.id, label: g.label })),
      ...[...labels].map(([value, label]) => ({ value, label })),
    ];
  }, [vouchers]);

  const totalPages = Math.max(1, Math.ceil(filteredVouchers.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedVouchers = paginate(filteredVouchers, currentPage, pageSize);

  const stats = useMemo(() => {
    const count: Record<PromoStatus, number> = { ACTIVE: 0, UPCOMING: 0, PAUSED: 0, SOLD_OUT: 0, ENDED: 0 };
    withStatus.forEach(({ status }) => {
      count[status] += 1;
    });
    return { total: withStatus.length, ...count };
  }, [withStatus]);

  const hasFilters =
    Boolean(searchQuery.trim()) ||
    typeFilter !== "ALL" ||
    groupFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    sortBy !== "END_ASC";

  const resetFilters = () => {
    setSearchQuery("");
    setTypeFilterRaw("ALL");
    setGroupFilter("ALL");
    setStatusFilterRaw("ALL");
    setDateFrom("");
    setDateTo("");
    setSortByRaw("END_ASC");
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản lý voucher"
        subtitle="Quản lý tất cả mã giảm giá và chương trình ưu đãi"
        actions={
          isAdmin ? (
            <Button
              size="sm"
              onClick={() => navigate("/admin/vouchers/new")}
              className="h-9 rounded-xl text-sm font-semibold gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Tạo voucher
            </Button>
          ) : undefined
        }
      />

      {pageError && (
        <div className="p-3.5 rounded-2xl bg-danger-pastel border border-danger/25 text-danger-dark text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{pageError}</span>
          <button type="button" onClick={() => setPageError(null)} className="font-bold cursor-pointer">
            Đóng
          </button>
        </div>
      )}

      {/* 6 Thẻ thống kê nhanh */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5 border border-border shadow-card bg-surface rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-muted text-xs">
            <span className="font-bold">Tổng voucher</span>
            <Tag className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-foreground">
            {loading ? <Skeleton className="h-7 w-14" /> : stats.total.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-success/30 shadow-card bg-pastel-mint/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-success-dark text-xs">
            <span className="font-bold">Đang diễn ra</span>
            <CheckCircle2 className="w-4 h-4 text-success-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-success-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : stats.ACTIVE.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-primary/25 shadow-card bg-primary-tint/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-primary-dark text-xs">
            <span className="font-bold">Sắp diễn ra</span>
            <Clock className="w-4 h-4 text-primary-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-primary-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : stats.UPCOMING.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-warning/30 shadow-card bg-warning-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-warning-dark text-xs">
            <span className="font-bold">Tạm ngưng</span>
            <PauseCircle className="w-4 h-4 text-warning-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-warning-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : stats.PAUSED.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-danger/30 shadow-card bg-danger-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-danger-dark text-xs">
            <span className="font-bold">Hết lượt</span>
            <AlertTriangle className="w-4 h-4 text-danger-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-danger-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : stats.SOLD_OUT.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-border shadow-card bg-surface-soft/70 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-muted text-xs">
            <span className="font-bold">Đã kết thúc</span>
            <XCircle className="w-4 h-4 text-muted" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-muted">
            {loading ? <Skeleton className="h-7 w-14" /> : stats.ENDED.toLocaleString("vi-VN")}
          </div>
        </Card>
      </div>

      {/* Bộ lọc trạng thái bên ngoài khung */}
      <div
        className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
        role="tablist"
        aria-label="Lọc voucher theo trạng thái"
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

      {/* Khung tìm kiếm, bộ lọc và bảng voucher */}
      <Card className="p-4 bg-surface border-border rounded-2xl space-y-4 shadow-2xs">
        <div className="flex flex-wrap gap-2.5 items-center justify-start">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Tìm mã hoặc mô tả..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="pl-9 pr-9 h-10 text-xs rounded-xl bg-surface-soft"
              aria-label="Tìm voucher"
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
                aria-label="Xóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <FilterSelect
            value={typeFilter}
            options={TYPE_OPTIONS}
            onChange={setTypeFilter}
            ariaLabel="Lọc theo loại giảm"
          />

          <FilterSelect
            value={groupFilter}
            options={groupOptions}
            onChange={(v) => {
              setGroupFilter(v);
              setPage(1);
            }}
            ariaLabel="Lọc theo mặt hàng áp dụng"
          />

          <DateRangePicker
            startDate={dateFrom}
            endDate={dateTo}
            onChange={({ startDate, endDate }) => {
              setDateFrom(startDate);
              setDateTo(endDate);
              setPage(1);
            }}
            placeholder="Khoảng ngày áp dụng..."
            aria-label="Lọc theo khoảng ngày áp dụng"
            triggerClassName="h-10"
          />

          <FilterSelect
            value={sortBy}
            options={VOUCHER_SORT_OPTIONS}
            onChange={(v) => {
              setSortByRaw(v);
              setPage(1);
            }}
            ariaLabel="Sắp xếp voucher"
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

        {/* Bảng voucher */}
        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[780px] table-fixed text-left text-sm">
            <thead className="bg-surface-soft border-b border-border text-muted text-xs font-bold">
              <tr>
                <th className="px-4 py-2.5 w-[22%]">Mã voucher</th>
                <th className="px-4 py-2.5 w-[22%]">Mức giảm</th>
                <th className="px-4 py-2.5 w-[14%]">Lượt sử dụng</th>
                <th className="px-4 py-2.5 w-[23%]">Thời gian áp dụng</th>
                <th className="px-4 py-2.5 w-[13%]">Trạng thái</th>
                <th className="px-4 py-2.5 w-[6%]"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-3">
                      <div className="space-y-1.5">
                        <div className="h-4 bg-surface-soft rounded-md w-28" />
                        <div className="h-3 bg-surface-soft rounded-md w-44" />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-1.5">
                        <div className="h-4 bg-surface-soft rounded-md w-24" />
                        <div className="h-3 bg-surface-soft rounded-md w-28" />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 bg-surface-soft rounded-md w-20" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 bg-surface-soft rounded-md w-36" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-5 bg-surface-soft rounded-full w-24" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="h-7 bg-surface-soft rounded-lg w-8 ml-auto" />
                    </td>
                  </tr>
                ))
              ) : pagedVouchers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted">
                    <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary mx-auto mb-2">
                      <Tag className="w-6 h-6" />
                    </div>
                    <p className="font-semibold text-foreground text-sm">
                      {vouchers.length === 0 ? "Chưa có voucher nào" : "Không có voucher phù hợp bộ lọc"}
                    </p>
                    {hasFilters && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={resetFilters}
                        className="mt-3 rounded-xl text-xs"
                      >
                        Xóa bộ lọc
                      </Button>
                    )}
                  </td>
                </tr>
              ) : (
                pagedVouchers.map(({ voucher, status }) => {
                  const percentUsed = Math.min(
                    100,
                    Math.round(((voucher.used_count || 0) / (voucher.usage_limit || 1)) * 100),
                  );
                  const meta = PROMO_STATUS_META[status];
                  const toggleable = canTogglePromo(status);
                  const isOn = status === "ACTIVE";
                  const isDisabledVoucher = status === "SOLD_OUT" || status === "ENDED";

                  return (
                    <tr
                      key={voucher.id}
                      className={`hover:bg-surface-soft/50 transition-colors ${isDisabledVoucher ? "opacity-70" : ""}`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/vouchers/${voucher.id}`)}
                            className="font-mono font-semibold text-sm text-foreground hover:text-primary tracking-wide truncate cursor-pointer text-left"
                            title={voucher.code}
                          >
                            {voucher.code}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(voucher.code)}
                            title="Sao chép mã"
                            className="text-muted hover:text-foreground transition-colors cursor-pointer shrink-0"
                          >
                            {copiedCode === voucher.code ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {voucher.description && (
                          <p className="text-xs text-muted mt-0.5 truncate" title={voucher.description}>
                            {voucher.description}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-foreground tabular-nums">
                          {voucher.discount_type === "FIXED_AMOUNT"
                            ? formatCurrency(Number(voucher.discount_value))
                            : `${Number(voucher.discount_value)}%`}
                          {voucher.discount_type === "PERCENTAGE" && voucher.max_discount_amount ? (
                            <span className="font-normal text-muted">
                              {" "}· tối đa {formatCurrency(Number(voucher.max_discount_amount))}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted">
                          {Number(voucher.min_order_value) > 0
                            ? `${getVoucherKind(voucher) === "ITEM" ? "Mua từ" : "Đơn từ"} ${formatCurrency(Number(voucher.min_order_value))}`
                            : "Mọi đơn"}
                        </div>
                        {getVoucherKind(voucher) !== "ORDER" && (
                          <div className="text-xs text-primary-dark truncate" title={formatVoucherScope(voucher, 100)}>
                            {formatVoucherScope(voucher, 1)}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="space-y-1 w-24">
                          <div className="flex justify-between text-xs tabular-nums">
                            <span className="font-semibold text-foreground">{voucher.used_count || 0}</span>
                            <span className="text-muted">/ {voucher.usage_limit}</span>
                          </div>
                          <div className="w-full h-1.5 bg-surface-soft rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                percentUsed >= 90 ? "bg-red-500" : percentUsed >= 60 ? "bg-amber-500" : "bg-primary"
                              }`}
                              style={{ width: `${percentUsed}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td
                        className="px-4 py-3 text-xs text-foreground whitespace-nowrap tabular-nums"
                        title={`Bắt đầu ${formatDateTimeVN(voucher.start_date)}\nKết thúc ${formatDateTimeVN(voucher.end_date)}`}
                      >
                        <div>{formatDateTimeVN(voucher.start_date)}</div>
                        <div className="text-muted">đến {formatDateTimeVN(voucher.end_date)}</div>
                        {formatDailyWindow(voucher) && (
                          <div className="text-primary-dark">{formatDailyWindow(voucher)}</div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <span
                          title={STATUS_HINT[status]}
                          className={`inline-block px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-right">
                        {isAdmin && (
                          <div className="flex items-center justify-end">
                            <RowActionsMenu
                              label={`Thao tác cho voucher ${voucher.code}`}
                              actions={[
                                {
                                  label: "Xem chi tiết",
                                  icon: Eye,
                                  onClick: () => navigate(`/admin/vouchers/${voucher.id}`),
                                },
                                {
                                  label: "Chỉnh sửa",
                                  icon: Pencil,
                                  disabled: status !== "UPCOMING",
                                  onClick: () => navigate(`/admin/vouchers/${voucher.id}/edit`),
                                },
                                {
                                  label: isOn ? "Tạm ngưng" : "Bật lại",
                                  icon: isOn ? ToggleLeft : ToggleRight,
                                  disabled: !toggleable,
                                  onClick: () => setPending({ kind: "toggle", voucher }),
                                },
                                {
                                  label: "Xoá voucher…",
                                  icon: Trash2,
                                  danger: true,
                                  onClick: () => setPending({ kind: "delete", voucher }),
                                },
                              ]}
                            />
                          </div>
                        )}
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
            total={filteredVouchers.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            className="pt-3 border-t border-border"
          />
        )}
      </Card>

      <ConfirmDialog
        open={!!pending}
        tone={pending?.kind === "delete" ? "danger" : pending?.voucher.is_active ? "warning" : "default"}
        title={
          pending?.kind === "delete"
            ? `Xoá voucher ${pending.voucher.code}?`
            : pending?.voucher.is_active
              ? `Tạm ngưng voucher ${pending?.voucher.code}?`
              : `Bật lại voucher ${pending?.voucher.code}?`
        }
        description={
          pending?.kind === "delete"
            ? "Voucher sẽ bị xoá vĩnh viễn và khách hàng không thể dùng mã này nữa. Thao tác không thể hoàn tác."
            : pending?.voucher.is_active
              ? "Khách hàng sẽ tạm thời không áp dụng được mã này cho tới khi bạn bật lại."
              : "Khách hàng sẽ áp dụng được mã này ngay khi bật lại."
        }
        confirmLabel={
          pending?.kind === "delete" ? "Xoá voucher" : pending?.voucher.is_active ? "Tạm ngưng" : "Bật lại"
        }
        requireText={pending?.kind === "delete" ? pending.voucher.code : undefined}
        loading={actionLoading}
        onConfirm={handleConfirmAction}
        onCancel={() => setPending(null)}
      />
    </div>
  );
}

export default AdminVoucherListPage;
