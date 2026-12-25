import { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Plus,
  Search,
  ToggleLeft,
  ToggleRight,
  Trash2,
  AlertCircle,
  X,
  Layers,
  Sparkles,
  CheckCircle2,
  Clock,
  PauseCircle,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Eye,
  Pencil,
  ArrowUpDown,
} from "lucide-react";
import { comboApi, Combo } from "../../../api/comboApi";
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
import { resolveAssetUrl } from "../../../lib/assetUrl";
import { formatDateTimeVN } from "../../../lib/datetime";
import { canTogglePromo, getPromoStatus, PROMO_STATUS_META, PromoStatus } from "../../../lib/promoStatus";

const STATUS_TABS: { value: "ALL" | PromoStatus; label: string }[] = [
  { value: "ALL", label: "Tất cả" },
  { value: "ACTIVE", label: "Đang diễn ra" },
  { value: "UPCOMING", label: "Sắp diễn ra" },
  { value: "PAUSED", label: "Tạm ngưng" },
  { value: "SOLD_OUT", label: "Hết lượt" },
  { value: "ENDED", label: "Đã kết thúc" },
];

const formatVND = (val: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val);

type ComboSort = "PRICE_ASC" | "PRICE_DESC" | "SOLD_DESC";

const COMBO_SORT_OPTIONS: readonly FilterSelectOption<ComboSort>[] = [
  { value: "PRICE_ASC", label: "Giá thấp → cao" },
  { value: "PRICE_DESC", label: "Giá cao → thấp" },
  { value: "SOLD_DESC", label: "Đã bán nhiều nhất" },
];

export function AdminComboListPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const [combos, setCombos] = useState<Combo[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilterRaw] = useState<"ALL" | PromoStatus>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortByRaw] = useState<ComboSort>("PRICE_ASC");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeRaw] = useState(10);

  const [deleteTarget, setDeleteTarget] = useState<Combo | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const setStatusFilter = (v: "ALL" | PromoStatus) => {
    setStatusFilterRaw(v);
    setPage(1);
  };
  const setPageSize = (v: number) => {
    setPageSizeRaw(v);
    setPage(1);
  };

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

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

  const fetchCombos = async () => {
    setLoading(true);
    try {
      const data = await comboApi.getAllCombos();
      setCombos(data || []);
      setNowMs(Date.now());
    } catch {
      setCombos([]);
      setPageError("Không thể tải danh sách combo. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCombos();
  }, []);

  const getComboStatus = (c: Combo): PromoStatus =>
    getPromoStatus({
      isActive: c.is_active,
      startMs: c.start_date ? new Date(c.start_date).getTime() : null,
      endMs: c.end_date ? new Date(c.end_date).getTime() : null,
      exhausted:
        c.max_quantity !== null &&
        c.max_quantity !== undefined &&
        (Number(c.sold_count) || 0) >= Number(c.max_quantity),
      nowMs,
    });

  const stats = useMemo(() => {
    const counts: Record<PromoStatus, number> = { ACTIVE: 0, UPCOMING: 0, PAUSED: 0, SOLD_OUT: 0, ENDED: 0 };
    combos.forEach((c) => {
      counts[getComboStatus(c)] += 1;
    });
    return { total: combos.length, ...counts };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combos, nowMs]);

  const filteredCombos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    const list = combos.filter((c) => {
      const matchesSearch =
        !q || c.name.toLowerCase().includes(q) || (c.description || "").toLowerCase().includes(q);
      const matchesStatus = statusFilter === "ALL" || getComboStatus(c) === statusFilter;
      if (!matchesSearch || !matchesStatus) return false;

      if (fromMs !== null || toMs !== null) {
        const sMs = c.start_date ? new Date(c.start_date).getTime() : -Infinity;
        const eMs = c.end_date ? new Date(c.end_date).getTime() : Infinity;
        if (fromMs !== null && eMs < fromMs) return false;
        if (toMs !== null && sMs > toMs) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "PRICE_DESC") return Number(b.combo_price || 0) - Number(a.combo_price || 0);
      if (sortBy === "SOLD_DESC") return Number(b.sold_count || 0) - Number(a.sold_count || 0);
      return Number(a.combo_price || 0) - Number(b.combo_price || 0);
    });
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combos, searchQuery, statusFilter, dateFrom, dateTo, sortBy, nowMs]);

  const totalPages = Math.max(1, Math.ceil(filteredCombos.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedCombos = paginate(filteredCombos, currentPage, pageSize);

  const handleToggle = async (combo: Combo) => {
    setPageError(null);
    try {
      await comboApi.toggleCombo(combo.id);
      showToast(`Đã ${combo.is_active ? "tạm ngưng" : "bật lại"} combo "${combo.name}"!`);
      await fetchCombos();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Không thể đổi trạng thái combo";
      const errText = Array.isArray(msg) ? msg.join(", ") : msg;
      setPageError(errText);
      toast.error(errText);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await comboApi.deleteCombo(deleteTarget.id);
      showToast(`Đã xoá combo "${deleteTarget.name}"!`);
      setDeleteTarget(null);
      await fetchCombos();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Xoá combo thất bại";
      const errText = Array.isArray(msg) ? msg.join(", ") : msg;
      setPageError(errText);
      toast.error(errText);
      setDeleteTarget(null);
    } finally {
      setDeleteLoading(false);
    }
  };

  const hasFilters =
    Boolean(searchQuery.trim()) || statusFilter !== "ALL" || Boolean(dateFrom) || Boolean(dateTo) || sortBy !== "PRICE_ASC";
  const resetFilters = () => {
    setSearchQuery("");
    setStatusFilterRaw("ALL");
    setDateFrom("");
    setDateTo("");
    setSortByRaw("PRICE_ASC");
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quản lý combo"
        subtitle="Quản lý tất cả các gói combo ưu đãi của cửa hàng"
        actions={
          <Button
            onClick={() => navigate("/admin/combos/new")}
            className="h-9 rounded-xl gap-1.5 text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo combo</span>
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
            <span className="font-bold">Tổng combo</span>
            <Layers className="w-4 h-4 text-primary" />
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
        aria-label="Lọc combo theo trạng thái"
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

      {/* Khung tìm kiếm & bảng combo */}
      <Card className="p-4 bg-surface border-border rounded-2xl space-y-4 shadow-2xs">
        <div className="flex flex-wrap gap-2.5 items-center justify-start">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Tìm tên hoặc mô tả combo..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              aria-label="Tìm combo"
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
            options={COMBO_SORT_OPTIONS}
            onChange={(v) => {
              setSortByRaw(v);
              setPage(1);
            }}
            ariaLabel="Sắp xếp combo"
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
          <table className="w-full min-w-[780px] table-fixed text-left text-sm">
            <thead className="bg-surface-soft border-b border-border text-muted text-xs font-bold">
              <tr>
                <th className="px-4 py-2.5 w-[28%]">Combo</th>
                <th className="px-4 py-2.5 w-[18%]">Giá bán</th>
                <th className="px-4 py-2.5 w-[15%]">Đã bán / suất</th>
                <th className="px-4 py-2.5 w-[21%]">Thời gian áp dụng</th>
                <th className="px-4 py-2.5 w-[12%]">Trạng thái</th>
                <th className="px-4 py-2.5 w-[6%]"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-surface-soft shrink-0" />
                        <div className="space-y-1.5 flex-1">
                          <div className="h-4 bg-surface-soft rounded-md w-36" />
                          <div className="h-3 bg-surface-soft rounded-md w-20" />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-24" /></td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-20" /></td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-32" /></td>
                    <td className="px-4 py-3"><div className="h-5 bg-surface-soft rounded-full w-20" /></td>
                    <td className="px-4 py-3 text-right"><div className="h-7 bg-surface-soft rounded-lg w-8 ml-auto" /></td>
                  </tr>
                ))
              ) : pagedCombos.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted">
                    <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary mx-auto mb-2">
                      <Layers className="w-6 h-6" />
                    </div>
                    <p className="font-semibold text-foreground text-sm">
                      {combos.length === 0 ? "Chưa có Combo nào" : "Không có Combo phù hợp bộ lọc"}
                    </p>
                    {hasFilters && (
                      <Button variant="outline" size="sm" onClick={resetFilters} className="mt-3 rounded-xl text-xs">
                        Xóa bộ lọc
                      </Button>
                    )}
                  </td>
                </tr>
              ) : (
                pagedCombos.map((combo) => {
                  const orig = Number(combo.original_price) || 0;
                  const price = Number(combo.combo_price) || 0;
                  const save = Math.max(0, orig - price);
                  const pct = orig > 0 ? Math.round((save / orig) * 100) : 0;
                  const status = getComboStatus(combo);
                  const meta = PROMO_STATUS_META[status];
                  const toggleable = canTogglePromo(status);
                  const isOn = status === "ACTIVE";
                  const sold = Number(combo.sold_count) || 0;
                  const maxQty = combo.max_quantity ? Number(combo.max_quantity) : null;
                  const pctSold = maxQty ? Math.min(100, Math.round((sold / maxQty) * 100)) : 0;
                  // Combo chưa có ảnh riêng thì lấy ảnh món đầu tiên có ảnh
                  const rawImg = combo.image_url || combo.items?.find((i) => i.product_image)?.product_image;
                  const imgSrc = rawImg ? resolveAssetUrl(rawImg) : null;

                  return (
                    <tr
                      key={combo.id}
                      className={`hover:bg-surface-soft/50 transition-colors ${
                        status === "SOLD_OUT" || status === "ENDED" ? "bg-surface-soft/70" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl border border-border bg-surface-soft overflow-hidden flex items-center justify-center shrink-0">
                            {imgSrc ? (
                              <img src={imgSrc} alt={combo.name} className="w-full h-full object-cover" />
                            ) : (
                              <Layers className="w-4 h-4 text-muted" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => navigate(`/admin/combos/${combo.id}`)}
                              className="font-semibold text-sm text-foreground hover:text-primary truncate block w-full text-left cursor-pointer"
                              title={combo.name}
                            >
                              {combo.name}
                            </button>
                            <p className="text-xs text-muted truncate">{combo.items?.length || 0} sản phẩm</p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-foreground tabular-nums">{formatVND(price)}</div>
                        {pct > 0 && (
                          <div className="text-xs text-muted tabular-nums">
                            <span className="line-through">{formatVND(orig)}</span>{" "}
                            <span className="text-danger-dark font-semibold">-{pct}%</span>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {maxQty ? (
                          <div className="space-y-1 w-24">
                            <div className="flex justify-between text-xs tabular-nums">
                              <span className="font-semibold text-foreground">{sold}</span>
                              <span className="text-muted">/ {maxQty}</span>
                            </div>
                            <div className="w-full h-1.5 bg-surface-soft rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  pctSold >= 90 ? "bg-red-500" : pctSold >= 60 ? "bg-amber-500" : "bg-primary"
                                }`}
                                style={{ width: `${pctSold}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-foreground tabular-nums">{sold} lượt</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-xs text-foreground whitespace-nowrap tabular-nums">
                        {combo.start_date || combo.end_date ? (
                          <>
                            <div>{combo.start_date ? formatDateTimeVN(combo.start_date) : "Ngay lập tức"}</div>
                            <div className="text-muted">
                              đến {combo.end_date ? formatDateTimeVN(combo.end_date) : "Không giới hạn"}
                            </div>
                          </>
                        ) : (
                          <span className="text-muted">Không giới hạn</span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end">
                          <RowActionsMenu
                            label={`Thao tác cho combo ${combo.name}`}
                            actions={[
                              {
                                label: "Xem chi tiết",
                                icon: Eye,
                                onClick: () => navigate(`/admin/combos/${combo.id}`),
                              },
                              {
                                label: "Chỉnh sửa",
                                icon: Pencil,
                                onClick: () => navigate(`/admin/combos/${combo.id}/edit`),
                              },
                              {
                                label: isOn ? "Tạm ngưng" : "Bật lại",
                                icon: isOn ? ToggleLeft : ToggleRight,
                                disabled: !toggleable,
                                onClick: () => handleToggle(combo),
                              },
                              {
                                label: "Xoá combo…",
                                icon: Trash2,
                                danger: true,
                                onClick: () => setDeleteTarget(combo),
                              },
                            ]}
                          />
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
            total={filteredCombos.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            className="pt-3 border-t border-border"
          />
        )}
      </Card>

      <ConfirmDialog
        open={!!deleteTarget}
        tone="danger"
        title={`Xoá combo "${deleteTarget?.name || ""}"?`}
        description="Combo sẽ bị xoá vĩnh viễn và không còn hiển thị cho khách hàng."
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

export default AdminComboListPage;
