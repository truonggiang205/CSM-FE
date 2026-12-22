import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Zap,
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  AlertCircle,
  X,
  ChevronDown,
  ChevronUp,
  Eye,
  Pencil,
  CheckCircle2,
  Clock,
  PauseCircle,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Sparkles,
  ArrowUpDown,
} from "lucide-react";
import {
  flashSaleApi,
  FlashSaleCampaign,
  formatFlashSaleDiscount,
} from "../../../api/flashSaleApi";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { PageHeader } from "../../../components/admin/PageHeader";
import { RowActionsMenu } from "../../../components/admin/RowActionsMenu";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { FilterSelect } from "../../../components/ui/FilterSelect";
import { DateRangePicker } from "../../../components/ui/DateTimePicker";
import { toast } from "../../../store/useToastStore";
import { formatDateTimeVN } from "../../../lib/datetime";
import { getPromoStatus, canTogglePromo, PROMO_STATUS_META, PromoStatus } from "../../../lib/promoStatus";

type SortBy = "NAME_ASC" | "NAME_DESC" | "SOLD_DESC";

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: "NAME_ASC", label: "Tên A → Z" },
  { value: "NAME_DESC", label: "Tên Z → A" },
  { value: "SOLD_DESC", label: "Đã bán nhiều nhất" },
];

const STATUS_TABS: { value: "ALL" | PromoStatus; label: string }[] = [
  { value: "ALL", label: "Tất cả" },
  { value: "ACTIVE", label: "Đang diễn ra" },
  { value: "UPCOMING", label: "Sắp diễn ra" },
  { value: "PAUSED", label: "Tạm ngưng" },
  { value: "SOLD_OUT", label: "Hết lượt" },
  { value: "ENDED", label: "Đã kết thúc" },
];

const getTodayDateStr = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const getCampaignBounds = (c: FlashSaleCampaign) => {
  const todayStr = getTodayDateStr();
  const sDate = (c.start_date || c.apply_date || todayStr).slice(0, 10);
  const eDate = (c.end_date || c.apply_date || sDate).slice(0, 10);
  const sTime = c.start_time.length === 5 ? `${c.start_time}:00` : c.start_time;
  const eTime = c.end_time.length === 5 ? `${c.end_time}:00` : c.end_time;
  const startMs = new Date(`${sDate}T${sTime}`).getTime();
  const endMs = new Date(`${eDate}T${eTime}`).getTime();
  return { sDate, eDate, sTime, eTime, startMs, endMs };
};

const formatVND = (val: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val);

export function AdminFlashSaleListPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const [campaigns, setCampaigns] = useState<FlashSaleCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilterRaw] = useState<"ALL" | PromoStatus>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortByRaw] = useState<SortBy>("NAME_ASC");

  const [pageError, setPageError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeRaw] = useState(10);
  const [expandedCampaignId, setExpandedCampaignId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FlashSaleCampaign | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  const setStatusFilter = (v: "ALL" | PromoStatus) => {
    setStatusFilterRaw(v);
    setPage(1);
  };
  const setSortBy = (v: SortBy) => {
    setSortByRaw(v);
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

  const fetchCampaigns = async () => {
    setLoading(true);
    try {
      const data = await flashSaleApi.getAll();
      setCampaigns(data || []);
      setNowMs(Date.now());
    } catch {
      setCampaigns([]);
      setPageError("Không thể tải danh sách ca Giờ Vàng. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCampaigns();
  }, []);

  const handleToggle = async (camp: FlashSaleCampaign) => {
    setPageError(null);
    try {
      const updated = await flashSaleApi.toggle(camp.id);
      setCampaigns((prev) => prev.map((c) => (c.id === camp.id ? updated : c)));
      showToast(`Đã ${camp.is_active ? "tạm ngưng" : "bật lại"} ca "${camp.name}"!`);
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      const errText = (Array.isArray(msg) ? msg.join(" ") : msg) || "Không thể bật / tắt ca Giờ Vàng. Vui lòng thử lại.";
      setPageError(errText);
      toast.error(errText);
      fetchCampaigns();
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await flashSaleApi.delete(deleteTarget.id);
      setCampaigns((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      showToast(`Đã xoá ca Giờ Vàng "${deleteTarget.name}"!`);
      setDeleteTarget(null);
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      const errText = (Array.isArray(msg) ? msg.join(" ") : msg) || "Xoá ca Giờ Vàng thất bại.";
      setPageError(errText);
      toast.error(errText);
      setDeleteTarget(null);
      fetchCampaigns();
    } finally {
      setDeleteLoading(false);
    }
  };

  const getCampaignStatus = (c: FlashSaleCampaign): PromoStatus => {
    const { startMs, endMs } = getCampaignBounds(c);
    const items = c.items || [];
    const exhausted =
      items.length > 0 &&
      items.every(
        (i) => (Number(i.quantity_limit) || 0) > 0 && (Number(i.sold_count) || 0) >= Number(i.quantity_limit),
      );
    return getPromoStatus({ isActive: c.is_active, startMs, endMs, exhausted, nowMs });
  };

  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = campaigns.filter((c) => {
      const matchQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.items?.some((i) => (i.product_name || "").toLowerCase().includes(q));
      if (!matchQuery) return false;
      if (statusFilter !== "ALL" && getCampaignStatus(c) !== statusFilter) return false;
      if (dateFrom || dateTo) {
        const { sDate, eDate } = getCampaignBounds(c);
        if (dateFrom && eDate < dateFrom) return false;
        if (dateTo && sDate > dateTo) return false;
      }
      return true;
    });
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "NAME_DESC") return b.name.localeCompare(a.name, "vi");
      if (sortBy === "SOLD_DESC") {
        const soldA = (a.items || []).reduce((sum, i) => sum + (Number(i.sold_count) || 0), 0);
        const soldB = (b.items || []).reduce((sum, i) => sum + (Number(i.sold_count) || 0), 0);
        return soldB - soldA;
      }
      return a.name.localeCompare(b.name, "vi");
    });
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaigns, searchQuery, statusFilter, dateFrom, dateTo, sortBy, nowMs]);

  const totalPages = Math.max(1, Math.ceil(filteredCampaigns.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedCampaigns = paginate(filteredCampaigns, currentPage, pageSize);

  const stats = useMemo(() => {
    const counts: Record<PromoStatus, number> = { ACTIVE: 0, UPCOMING: 0, PAUSED: 0, SOLD_OUT: 0, ENDED: 0 };
    campaigns.forEach((c) => {
      counts[getCampaignStatus(c)]++;
    });
    return { total: campaigns.length, ...counts };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaigns, nowMs]);

  const hasFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    sortBy !== "NAME_ASC";

  const resetFilters = () => {
    setSearchQuery("");
    setStatusFilterRaw("ALL");
    setDateFrom("");
    setDateTo("");
    setSortByRaw("NAME_ASC");
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản lý giờ vàng"
        subtitle="Quản lý các khung giờ giảm giá và số suất ưu đãi"
        actions={
          <Button
            onClick={() => navigate("/admin/flash-sales/new")}
            className="h-9 rounded-xl gap-1.5 text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo ca giờ vàng</span>
          </Button>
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
            aria-label="Đóng thông báo"
            onClick={() => setPageError(null)}
            className="p-1 rounded hover:bg-danger/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 6 Thẻ thống kê nhanh */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5 border border-border shadow-card bg-surface rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-muted text-xs">
            <span className="font-bold">Tổng ca giờ vàng</span>
            <Zap className="w-4 h-4 text-primary" />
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
        aria-label="Lọc ca theo trạng thái"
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

      {/* Khung tìm kiếm, sắp xếp và bảng ca giờ vàng */}
      <Card className="p-4 bg-surface border-border rounded-2xl space-y-4 shadow-2xs">
        <div className="flex flex-wrap gap-2.5 items-center justify-start">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm tên ca hoặc tên sản phẩm..."
              aria-label="Tìm ca giờ vàng"
              className="pl-9 pr-9 rounded-xl text-xs h-10 bg-surface-soft"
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
            options={SORT_OPTIONS}
            onChange={setSortBy}
            ariaLabel="Sắp xếp danh sách ca giờ vàng"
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

        {/* Bảng ca giờ vàng */}
        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[780px] table-fixed text-left text-sm">
            <thead className="bg-surface-soft border-b border-border text-muted text-xs font-bold">
              <tr>
                <th className="px-4 py-2.5 w-[27%]">Tên ca giờ vàng</th>
                <th className="px-4 py-2.5 w-[23%]">Thời gian áp dụng</th>
                <th className="px-4 py-2.5 w-[11%]">Sản phẩm</th>
                <th className="px-4 py-2.5 w-[16%]">Đã bán / suất</th>
                <th className="px-4 py-2.5 w-[13%]">Trạng thái</th>
                <th className="px-4 py-2.5 w-[10%]"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-3">
                      <div className="h-4 bg-surface-soft rounded-md w-44" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-1.5">
                        <div className="h-3.5 bg-surface-soft rounded-md w-32" />
                        <div className="h-3 bg-surface-soft rounded-md w-32" />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 bg-surface-soft rounded-md w-14" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 bg-surface-soft rounded-md w-20" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-5 bg-surface-soft rounded-full w-24" />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="h-7 bg-surface-soft rounded-lg w-12 ml-auto" />
                    </td>
                  </tr>
                ))
              ) : pagedCampaigns.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted">
                    <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary mx-auto mb-2">
                      <Zap className="w-6 h-6" />
                    </div>
                    <p className="font-semibold text-foreground text-sm">
                      {campaigns.length === 0 ? "Chưa có ca Giờ Vàng nào" : "Không có ca Giờ Vàng phù hợp bộ lọc"}
                    </p>
                    {hasFilters && (
                      <Button variant="outline" size="sm" onClick={resetFilters} className="mt-3 rounded-xl text-xs">
                        Xóa bộ lọc
                      </Button>
                    )}
                  </td>
                </tr>
              ) : (
                pagedCampaigns.map((camp) => {
                  const status = getCampaignStatus(camp);
                  const statusInfo = PROMO_STATUS_META[status];
                  const toggleable = canTogglePromo(status);
                  const stateOn = status === "ACTIVE";
                  const isExpanded = expandedCampaignId === camp.id;
                  const bounds = getCampaignBounds(camp);
                  const totalQuantity = (camp.items || []).reduce((acc, cur) => acc + (cur.quantity_limit || 0), 0);
                  const totalSold = (camp.items || []).reduce((acc, cur) => acc + (cur.sold_count || 0), 0);
                  const percentSold = totalQuantity > 0 ? Math.min(100, Math.round((totalSold / totalQuantity) * 100)) : 0;

                  return (
                    <React.Fragment key={camp.id}>
                      <tr
                        className={`hover:bg-surface-soft/50 transition-colors ${
                          status === "SOLD_OUT" || status === "ENDED" ? "bg-surface-soft/70" : ""
                        }`}
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/flash-sales/${camp.id}`)}
                            className="font-semibold text-sm text-foreground hover:text-primary truncate block w-full text-left cursor-pointer"
                            title={camp.name}
                          >
                            {camp.name}
                          </button>
                        </td>

                        <td className="px-4 py-3 text-xs text-foreground whitespace-nowrap tabular-nums">
                          <div>{formatDateTimeVN(bounds.startMs)}</div>
                          <div className="text-muted">đến {formatDateTimeVN(bounds.endMs)}</div>
                        </td>

                        <td className="px-4 py-3 text-xs font-semibold text-foreground tabular-nums">
                          {camp.items?.length || 0} món
                        </td>

                        <td className="px-4 py-3">
                          <div className="space-y-1 w-24">
                            <div className="flex justify-between text-xs tabular-nums">
                              <span className="font-semibold text-foreground">{totalSold}</span>
                              <span className="text-muted">/ {totalQuantity}</span>
                            </div>
                            <div className="w-full h-1.5 bg-surface-soft rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  percentSold >= 90 ? "bg-red-500" : percentSold >= 60 ? "bg-amber-500" : "bg-primary"
                                }`}
                                style={{ width: `${percentSold}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${statusInfo.className}`}
                          >
                            {statusInfo.label}
                          </span>
                        </td>

                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => setExpandedCampaignId(isExpanded ? null : camp.id)}
                              aria-expanded={isExpanded}
                              aria-label={isExpanded ? "Thu gọn danh sách món" : "Xem danh sách món"}
                              title={isExpanded ? "Thu gọn danh sách món" : "Xem danh sách món"}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-soft transition-colors cursor-pointer"
                            >
                              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                            <RowActionsMenu
                              label={`Thao tác cho ca ${camp.name}`}
                              actions={[
                                {
                                  label: "Xem chi tiết",
                                  icon: Eye,
                                  onClick: () => navigate(`/admin/flash-sales/${camp.id}`),
                                },
                                {
                                  label: "Chỉnh sửa",
                                  icon: Pencil,
                                  onClick: () => navigate(`/admin/flash-sales/${camp.id}/edit`),
                                },
                                {
                                  label: stateOn ? "Tạm ngưng ca" : "Bật lại ca",
                                  icon: stateOn ? ToggleLeft : ToggleRight,
                                  disabled: !toggleable,
                                  onClick: () => handleToggle(camp),
                                },
                                {
                                  label: "Xoá ca…",
                                  icon: Trash2,
                                  danger: true,
                                  onClick: () => setDeleteTarget(camp),
                                },
                              ]}
                            />
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-surface-soft/40">
                          <td colSpan={6} className="px-4 py-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto pr-1">
                              {(camp.items || []).map((item, idx) => (
                                <div
                                  key={item.id || idx}
                                  className="p-3 rounded-2xl bg-surface border border-border/80 flex flex-col justify-between space-y-2 shadow-2xs"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span
                                      className="text-xs font-bold text-foreground line-clamp-2 break-words"
                                      title={item.product_name || item.product_id}
                                    >
                                      {item.product_name || `Mã: ${item.product_id}`}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full bg-danger text-white text-[10px] font-black shrink-0">
                                      {formatFlashSaleDiscount(item)}
                                    </span>
                                  </div>
                                  <div className="flex items-baseline justify-between pt-1 border-t border-border/50">
                                    <div>
                                      <div className="text-xs text-muted line-through tabular-nums">
                                        {formatVND(Number(item.original_price))}
                                      </div>
                                      <div className="text-sm font-black text-danger-dark tabular-nums">
                                        {formatVND(Number(item.sale_price))}
                                      </div>
                                    </div>
                                    <div className="text-right text-[11px] text-muted tabular-nums">
                                      <div>
                                        Suất: <strong className="text-foreground">{item.sold_count || 0}/{item.quantity_limit || 0}</strong>
                                      </div>
                                      {(Number(item.quantity_limit) || 0) > 0 &&
                                        (Number(item.sold_count) || 0) >= Number(item.quantity_limit) && (
                                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded-full bg-danger-pastel text-danger-dark border border-danger/30 text-[10px] font-bold">
                                            Hết suất
                                          </span>
                                        )}
                                      <div>
                                        Tối đa: <strong className="text-foreground">{item.max_per_user || 2}</strong>/khách
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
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
            total={filteredCampaigns.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            className="pt-3 border-t border-border"
          />
        )}
      </Card>

      <ConfirmDialog
        open={!!deleteTarget}
        tone="danger"
        title={`Xoá ca Giờ Vàng "${deleteTarget?.name || ""}"?`}
        description="Toàn bộ danh sách ưu đãi và số suất trong ca này sẽ bị xoá vĩnh viễn khỏi hệ thống."
        confirmLabel="Xác nhận xoá"
        cancelLabel="Hủy bỏ"
        loading={deleteLoading}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleteLoading) setDeleteTarget(null);
        }}
      />
    </div>
  );
}

export default AdminFlashSaleListPage;
