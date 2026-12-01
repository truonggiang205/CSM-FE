import { useState, useEffect, useMemo } from "react";
import {
  Tag,
  Search,
  Plus,
  RefreshCw,
  ToggleLeft,
  ToggleRight,
  Copy,
  Check,
  AlertCircle,
  Sparkles,
  Trash2,
} from "lucide-react";
import { discountApi, VoucherItem } from "../../../api/discountApi";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { PageHeader, RefreshButton } from "../../../components/admin/PageHeader";
import { FilterTabs, FilterTabOption } from "../../../components/admin/FilterTabs";
import { RowActionsMenu } from "../../../components/admin/RowActionsMenu";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { useAuthStore } from "../../../store/useAuthStore";
import { formatDateTimeVN } from "../../../lib/datetime";
import { canTogglePromo, getPromoStatus, PromoStatus, PROMO_STATUS_META } from "../../../lib/promoStatus";
import { AdminVoucherFormModal } from "../components/AdminVoucherFormModal";

type PendingAction = { kind: "toggle" | "delete"; voucher: VoucherItem } | null;

const STATUS_HINT: Record<PromoStatus, string> = {
  ACTIVE: "Đang trong thời gian áp dụng và đang bật",
  UPCOMING: "Chưa tới thời gian bắt đầu, sẽ tự bật khi tới giờ",
  PAUSED: "Đang trong thời gian áp dụng nhưng admin đã tạm ngưng",
  SOLD_OUT: "Đã dùng hết tổng lượt, tự tắt cho tới khi tăng thêm lượt",
  ENDED: "Đã quá thời gian kết thúc",
};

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

  const [vouchers, setVouchers] = useState<VoucherItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilterRaw] = useState<"ALL" | PromoStatus>("ALL");
  const [typeFilter, setTypeFilterRaw] = useState<string>("ALL");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeRaw] = useState(10);
  // Đổi bộ lọc / số dòng mỗi trang thì quay về trang 1.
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

  // Đồng hồ nội bộ: trạng thái tự chuyển (Sắp diễn ra → Đang diễn ra → Đã kết thúc) khi tới hạn.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const [formOpen, setFormOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<VoucherItem | null>(null);
  const [pending, setPending] = useState<PendingAction>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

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
    setActionSuccessMsg(msg);
    setTimeout(() => setActionSuccessMsg(null), 3500);
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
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
      setPageError(readError(err, kind === "toggle" ? "Lỗi khi thay đổi trạng thái voucher" : "Xoá voucher thất bại"));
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
    return withStatus.filter(({ voucher: v, status }) => {
      const matchesSearch =
        !q || v.code.toLowerCase().includes(q) || (v.description || "").toLowerCase().includes(q);
      const matchesStatus = statusFilter === "ALL" || status === statusFilter;
      const matchesType = typeFilter === "ALL" || v.discount_type === typeFilter;
      return matchesSearch && matchesStatus && matchesType;
    });
  }, [withStatus, searchQuery, statusFilter, typeFilter]);

  const pagedVouchers = paginate(filteredVouchers, page, pageSize);

  const stats = useMemo(() => {
    const count: Record<PromoStatus, number> = { ACTIVE: 0, UPCOMING: 0, PAUSED: 0, SOLD_OUT: 0, ENDED: 0 };
    withStatus.forEach(({ status }) => {
      count[status] += 1;
    });
    return { total: withStatus.length, ...count };
  }, [withStatus]);

  const statCards: { key: "ALL" | PromoStatus; label: string; value: number; tone?: FilterTabOption<string>["tone"] }[] = [
    { key: "ALL", label: "Tất cả", value: stats.total },
    { key: "ACTIVE", label: "Đang diễn ra", value: stats.ACTIVE, tone: "success" },
    { key: "UPCOMING", label: "Sắp diễn ra", value: stats.UPCOMING, tone: "warning" },
    { key: "PAUSED", label: "Tạm ngưng", value: stats.PAUSED },
    { key: "SOLD_OUT", label: "Hết lượt", value: stats.SOLD_OUT, tone: "danger" },
    { key: "ENDED", label: "Đã kết thúc", value: stats.ENDED },
  ];

  return (
    <div className="space-y-6">
      {actionSuccessMsg && (
        <div className="fixed top-6 right-6 z-50 p-4 rounded-2xl bg-emerald-600 text-white shadow-xl flex items-center gap-2.5 text-xs font-semibold animate-in slide-in-from-top-4 duration-200">
          <Sparkles className="w-4 h-4 text-emerald-200" />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      <PageHeader
        title="Voucher"
        actions={
          <>
            <RefreshButton onClick={fetchVouchers} loading={loading} label="Làm mới danh sách voucher" />
            {isAdmin && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingVoucher(null);
                  setFormOpen(true);
                }}
                className="h-9 rounded-xl text-sm font-semibold gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Tạo voucher
              </Button>
            )}
          </>
        }
      />

      {pageError && (
        <div className="p-3.5 rounded-2xl bg-danger-pastel border border-danger/25 text-danger-dark text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{pageError}</span>
          <button type="button" onClick={() => setPageError(null)} className="font-bold">
            Đóng
          </button>
        </div>
      )}

      {/* Bộ lọc: tab trạng thái có số + tìm kiếm + loại giảm */}
      <div className="flex flex-col gap-3">
        <FilterTabs
          options={statCards.map((c) => ({ value: c.key, label: c.label, count: c.value, tone: c.tone }))}
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          ariaLabel="Lọc voucher theo trạng thái"
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px] sm:w-72 sm:flex-none">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Tìm mã hoặc mô tả…"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="pl-9 h-9 text-sm rounded-xl bg-surface"
              aria-label="Tìm voucher"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Lọc theo loại giảm"
            className="h-9 px-3 rounded-xl text-sm bg-surface border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="ALL">Mọi loại giảm</option>
            <option value="FIXED_AMOUNT">Giảm tiền</option>
            <option value="PERCENTAGE">Giảm %</option>
          </select>
        </div>
      </div>

      {/* Bảng voucher */}
      <div className="bg-surface rounded-2xl border border-border overflow-hidden">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-surface-soft border-b border-border text-muted text-xs">
              <tr>
                <th className="px-4 py-2.5 font-medium">Mã</th>
                <th className="px-4 py-2.5 font-medium">Mức giảm</th>
                <th className="px-4 py-2.5 font-medium">Đã dùng</th>
                <th className="px-4 py-2.5 font-medium">Hiệu lực</th>
                <th className="px-4 py-2.5 font-medium">Trạng thái</th>
                <th className="px-4 py-2.5"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto text-primary mb-2" />
                    Đang tải danh sách voucher...
                  </td>
                </tr>
              ) : pagedVouchers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted">
                    <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary mx-auto mb-2">
                      <Tag className="w-6 h-6" />
                    </div>
                    <p className="font-semibold text-foreground text-sm">
                      {vouchers.length === 0 ? "Chưa có voucher nào" : "Không có voucher phù hợp bộ lọc"}
                    </p>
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

                  return (
                    <tr key={voucher.id} className="hover:bg-surface-soft/40 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-sm text-foreground tracking-wide">
                            {voucher.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(voucher.code)}
                            title="Sao chép mã"
                            className="text-muted hover:text-foreground transition-colors"
                          >
                            {copiedCode === voucher.code ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {voucher.description && (
                          <p className="text-xs text-muted mt-0.5 max-w-xs truncate" title={voucher.description}>
                            {voucher.description}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-foreground">
                          {voucher.discount_type === "FIXED_AMOUNT"
                            ? formatCurrency(Number(voucher.discount_value))
                            : `${Number(voucher.discount_value)}%`}
                          {voucher.discount_type === "PERCENTAGE" && voucher.max_discount_amount ? (
                            <span className="font-normal text-muted"> · tối đa {formatCurrency(Number(voucher.max_discount_amount))}</span>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted">
                          {Number(voucher.min_order_value) > 0
                            ? `Đơn từ ${formatCurrency(Number(voucher.min_order_value))}`
                            : "Mọi đơn"}
                        </div>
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
                        {new Date(voucher.start_date).toLocaleDateString("vi-VN")} – {new Date(voucher.end_date).toLocaleDateString("vi-VN")}
                      </td>

                      <td className="px-4 py-3">
                        <span
                          title={STATUS_HINT[status]}
                          className={`inline-block px-2 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        {isAdmin && (
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setEditingVoucher(voucher);
                                setFormOpen(true);
                              }}
                              className="h-8 px-3 rounded-lg text-xs font-semibold"
                              aria-label={`Sửa voucher ${voucher.code}`}
                            >
                              Sửa
                            </Button>
                            <RowActionsMenu
                              label={`Thao tác khác cho voucher ${voucher.code}`}
                              actions={[
                                {
                                  label: isOn ? "Tạm ngưng" : "Bật lại",
                                  icon: isOn ? ToggleLeft : ToggleRight,
                                  disabled: !toggleable,
                                  onClick: () => setPending({ kind: "toggle", voucher }),
                                },
                                { label: "Xoá voucher…", icon: Trash2, danger: true, onClick: () => setPending({ kind: "delete", voucher }) },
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
        <Pagination
          page={page}
          pageSize={pageSize}
          total={filteredVouchers.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          unit="voucher"
          className="border-t border-border px-5 py-3"
        />
      </div>

      <AdminVoucherFormModal
        open={formOpen}
        voucher={editingVoucher}
        onClose={() => setFormOpen(false)}
        onSaved={(msg) => {
          setFormOpen(false);
          showNotification(msg);
          fetchVouchers();
        }}
      />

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
