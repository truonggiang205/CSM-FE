import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import {
  ArrowLeft,
  Zap,
  Plus,
  Clock,
  Trash2,
  AlertCircle,
  Package,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldAlert,
  Pencil,
  Check,
  ClipboardCheck,
} from "lucide-react";
import {
  flashSaleApi,
  FlashSaleCampaign,
  CreateFlashSalePayload,
  FlashSaleDiscountType,
  formatFlashSaleDiscount,
} from "../../../api/flashSaleApi";
import { productApi } from "../../../api/productApi";
import { Product } from "../../../types/product";
import { useAuthStore } from "../../../store/useAuthStore";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Label } from "../../../components/ui/Label";
import { Badge } from "../../../components/ui/Badge";
import { Skeleton } from "../../../components/ui/Skeleton";
import { NumberInput } from "../../../components/ui/NumberInput";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { ExpandableText } from "../../../components/ui/ExpandableText";
import { DateTimePicker } from "../../../components/ui/DateTimePicker";
import { StepProgress } from "../../../components/admin/StepProgress";
import { toast } from "../../../store/useToastStore";
import { ProductSearchSelect, ProductOption } from "../../../components/ui/ProductSearchSelect";
import { FieldError, FormErrorSummary, invalidClass } from "../../../components/ui/FieldError";
import { formatDateTimeVN, toLocalMs } from "../../../lib/datetime";
import { getStockSummaries, StockSummary } from "../../../lib/stock";
import { BranchStockBreakdown } from "../../../components/admin/BranchStockBreakdown";

interface ItemRow {
  product_id: string;
  product_name: string;
  original_price: number;
  sale_price: number;
  discount_percentage: number;
  discount_type: FlashSaleDiscountType;
  discount_value: number | null;
  quantity_limit: number | null;
  max_per_user: number | null;
  sold_count?: number;
}

function applyDiscount(row: ItemRow): ItemRow {
  const orig = Math.max(0, Number(row.original_price) || 0);
  const value = Math.max(0, Number(row.discount_value) || 0);
  const sale =
    row.discount_type === "FIXED_AMOUNT" ? orig - value : Math.round(orig * (1 - value / 100));
  const pct = orig > 0 ? Math.round(((orig - sale) / orig) * 100) : 0;
  return { ...row, sale_price: sale, discount_percentage: pct };
}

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

const CREATE_STEPS: { step: 1 | 2 | 3; title: string }[] = [
  { step: 1, title: "Thông tin & khung giờ" },
  { step: 2, title: "Sản phẩm ưu đãi" },
  { step: 3, title: "Xem lại" },
];

export function AdminFlashSaleFormPage() {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const isEditMode = Boolean(id) && location.pathname.endsWith("/edit");
  const isViewMode = Boolean(id) && !isEditMode;
  const isCreateMode = !id;
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  const [campaigns, setCampaigns] = useState<FlashSaleCampaign[]>([]);
  const [availableProducts, setAvailableProducts] = useState<Product[]>([]);
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState(getTodayDateStr());
  const [endDate, setEndDate] = useState(getTodayDateStr());
  const [startTime, setStartTime] = useState("11:00");
  const [endTime, setEndTime] = useState("13:00");
  const [isActive, setIsActive] = useState(true);
  const [items, setItems] = useState<ItemRow[]>([]);
  const [collapsedRows, setCollapsedRows] = useState<Record<number, boolean>>({});
  const [stockByProduct, setStockByProduct] = useState<Record<string, number>>({});
  const [branchStockByProduct, setBranchStockByProduct] = useState<Record<string, StockSummary["branches"]>>({});

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmMode, setConfirmMode] = useState<"submit" | "cancel" | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      setLoadingPage(true);
      setLoadError(null);
      try {
        const [allCampaigns, prods] = await Promise.all([
          flashSaleApi.getAll(),
          productApi.getProducts(),
        ]);
        if (cancelled) return;
        setCampaigns(allCampaigns || []);
        setAvailableProducts(prods || []);

        if (id) {
          const target = (allCampaigns || []).find((c) => c.id === id);
          if (!target) {
            setLoadError("Không tìm thấy ca Giờ Vàng cần xem hoặc chỉnh sửa.");
          } else {
            const bounds = getCampaignBounds(target);
            setName(target.name);
            setStartDate(bounds.sDate);
            setEndDate(bounds.eDate);
            setStartTime(target.start_time.slice(0, 5));
            setEndTime(target.end_time.slice(0, 5));
            setIsActive(target.is_active);
            const rows: ItemRow[] = (target.items || []).map((i) => ({
              product_id: i.product_id,
              product_name: i.product_name || "",
              original_price: Number(i.original_price) || 0,
              sale_price: Number(i.sale_price) || 0,
              discount_percentage: Number(i.discount_percentage) || 0,
              discount_type: (i.discount_type === "FIXED_AMOUNT" ? "FIXED_AMOUNT" : "PERCENT") as FlashSaleDiscountType,
              discount_value:
                i.discount_type === "FIXED_AMOUNT"
                  ? Number(i.discount_value) || Math.max(0, Number(i.original_price) - Number(i.sale_price))
                  : Number(i.discount_value) || Number(i.discount_percentage) || 0,
              quantity_limit: Number(i.quantity_limit) || 50,
              max_per_user: Number(i.max_per_user) || 2,
              sold_count: Number(i.sold_count) || 0,
            }));
            setItems(rows);
            setCollapsedRows(Object.fromEntries(rows.map((_, idx) => [idx, !isViewMode && rows.length > 1])));
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.response?.data?.message || err?.message || "Không thể tải dữ liệu ca Giờ Vàng.");
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    }
    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [id, isViewMode]);

  // Tải tồn kho khả dụng cho các món đang chọn để giới hạn số suất mở bán
  useEffect(() => {
    const ids = items.map((i) => i.product_id).filter((pid) => pid && stockByProduct[pid] === undefined);
    if (ids.length === 0) return;
    let cancelled = false;
    getStockSummaries(ids).then((map) => {
      if (cancelled) return;
      setStockByProduct((prev) => {
        const next = { ...prev };
        for (const [pid, s] of Object.entries(map)) next[pid] = s.totalAvailable;
        return next;
      });
      setBranchStockByProduct((prev) => {
        const next = { ...prev };
        for (const [pid, s] of Object.entries(map)) next[pid] = s.branches;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [items, stockByProduct]);

  const productOptions: ProductOption[] = useMemo(
    () =>
      availableProducts.map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        price: p.price,
        available: stockByProduct[p.id],
      })),
    [availableProducts, stockByProduct],
  );

  const isDisabled = submitting || isViewMode;

  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        product_id: "",
        product_name: "",
        original_price: 0,
        sale_price: 0,
        discount_percentage: 0,
        discount_type: "PERCENT",
        discount_value: 20,
        quantity_limit: null,
        max_per_user: 2,
      },
    ]);
    setCollapsedRows((prev) => {
      const next: Record<number, boolean> = { ...prev };
      items.forEach((_, idx) => {
        next[idx] = true;
      });
      next[items.length] = false;
      return next;
    });
    clearError("items");
  };

  const handleUpdateItem = (index: number, patch: Partial<ItemRow>) => {
    setItems((prev) => {
      const next = [...prev];
      let cur: ItemRow = { ...next[index], ...patch };

      if ("discount_type" in patch && patch.discount_type !== next[index].discount_type) {
        const orig = cur.original_price;
        const sale = next[index].sale_price;
        cur.discount_value =
          cur.discount_type === "FIXED_AMOUNT"
            ? Math.max(0, orig - sale)
            : orig > 0
              ? Math.max(0, Math.round(((orig - sale) / orig) * 100))
              : 0;
        cur = applyDiscount(cur);
      } else if ("original_price" in patch || "discount_value" in patch) {
        cur = applyDiscount(cur);
      }

      next[index] = cur;
      return next;
    });
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
    setCollapsedRows((prev) => {
      const next: Record<number, boolean> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const i = Number(k);
        if (i < index) next[i] = v;
        else if (i > index) next[i - 1] = v;
      });
      return next;
    });
    setErrors((prev) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) if (!k.startsWith("item.")) next[k] = v;
      return next;
    });
  };

  const toggleRow = (index: number) => setCollapsedRows((prev) => ({ ...prev, [index]: !prev[index] }));
  const setAllCollapsed = (collapsed: boolean) =>
    setCollapsedRows(Object.fromEntries(items.map((_, idx) => [idx, collapsed])));

  const validateForm = (nowMs: number): Record<string, string> => {
    const errs: Record<string, string> = {};
    const trimmedName = name.trim();
    if (!trimmedName) errs.name = "Vui lòng nhập tên chiến dịch.";
    else if (trimmedName.length > 100) errs.name = "Tên chiến dịch tối đa 100 ký tự.";

    if (!startDate) errs.startDate = "Vui lòng chọn ngày bắt đầu.";
    if (!startTime) errs.startTime = "Vui lòng chọn thời gian bắt đầu.";
    if (!endDate) errs.endDate = "Vui lòng chọn ngày kết thúc.";
    if (!endTime) errs.endTime = "Vui lòng chọn thời gian kết thúc.";

    if (startDate && startTime && endDate && endTime) {
      const startMs = toLocalMs(startDate, startTime);
      const endMs = toLocalMs(endDate, endTime);
      const original = isEditMode && id ? campaigns.find((c) => c.id === id) : undefined;
      const originalStartMs = original ? getCampaignBounds(original).startMs : null;
      const startChanged = originalStartMs === null || originalStartMs !== startMs;

      if (startChanged && startMs < nowMs - 60_000) {
        errs.startTime = `Thời gian bắt đầu (${formatDateTimeVN(startMs)}) không được ở quá khứ.`;
      }
      if (endMs <= startMs) {
        errs.endTime = "Thời gian kết thúc phải sau thời gian bắt đầu.";
      } else if (endMs <= nowMs) {
        errs.endTime = `Thời gian kết thúc (${formatDateTimeVN(endMs)}) đã ở quá khứ.`;
      } else {
        const conflict = campaigns.find((c) => {
          if (isEditMode && id && c.id === id) return false;
          if (!c.is_active || !isActive) return false;
          const b2 = getCampaignBounds(c);
          return startMs < b2.endMs && b2.startMs < endMs;
        });
        if (conflict) {
          const b2 = getCampaignBounds(conflict);
          errs.startTime = `Khung giờ ${formatDateTimeVN(startMs)} → ${formatDateTimeVN(endMs)} bị trùng với ca "${conflict.name}" (${formatDateTimeVN(b2.startMs)} → ${formatDateTimeVN(b2.endMs)}).`;
        }
      }
    }

    if (items.length === 0) errs.items = "Vui lòng thêm ít nhất 1 món tham gia ca sale.";

    items.forEach((row, i) => {
      const label = row.product_name || `Món #${i + 1}`;
      if (!row.product_id) {
        errs[`item.${i}.product`] = `Món #${i + 1}: vui lòng chọn sản phẩm.`;
      }
      const dv = Number(row.discount_value) || 0;
      if (row.discount_value === null) {
        errs[`item.${i}.discount`] = `${label}: vui lòng nhập mức giảm.`;
      } else if (row.discount_type === "PERCENT" && (dv < 1 || dv > 99)) {
        errs[`item.${i}.discount`] = `${label}: mức giảm % phải từ 1 đến 99.`;
      } else if (row.discount_type === "FIXED_AMOUNT" && (dv < 1 || dv >= row.original_price)) {
        errs[`item.${i}.discount`] = `${label}: số tiền giảm phải từ 1đ và nhỏ hơn giá gốc ${formatVND(row.original_price)}.`;
      } else if (row.product_id && (row.sale_price <= 0 || row.sale_price >= row.original_price)) {
        errs[`item.${i}.discount`] = `${label}: giá sale phải lớn hơn 0đ và nhỏ hơn giá gốc.`;
      }

      const stock = row.product_id ? stockByProduct[row.product_id] : undefined;
      const sold = row.sold_count || 0;
      if (!row.quantity_limit || row.quantity_limit < 1) {
        errs[`item.${i}.quantity`] = `${label}: vui lòng nhập số suất mở bán (lớn hơn 0).`;
      } else if (row.quantity_limit < sold) {
        errs[`item.${i}.quantity`] = `${label}: số suất không được nhỏ hơn số suất đã bán (${sold}).`;
      } else if (stock !== undefined && Number.isFinite(stock) && row.quantity_limit - sold > stock) {
        errs[`item.${i}.quantity`] = `${label}: số suất còn mở bán (${row.quantity_limit - sold}) vượt quá tồn kho khả dụng (${stock}).`;
      }

      if (!row.max_per_user || row.max_per_user < 1) {
        errs[`item.${i}.maxPerUser`] = `${label}: vui lòng nhập số suất tối đa / khách (lớn hơn 0).`;
      } else if (row.quantity_limit && row.max_per_user > row.quantity_limit) {
        errs[`item.${i}.maxPerUser`] = `${label}: tối đa / khách không được lớn hơn số suất mở bán (${row.quantity_limit}).`;
      }
    });

    return errs;
  };

  const validateStep = (step: 1 | 2, nowMs: number): Record<string, string> => {
    const all = validateForm(nowMs);
    if (step === 1) {
      const out: Record<string, string> = {};
      (["name", "startDate", "startTime", "endDate", "endTime"] as const).forEach((k) => {
        if (all[k]) out[k] = all[k];
      });
      return out;
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(all)) {
      if (k === "items" || k.startsWith("item.")) out[k] = v;
    }
    return out;
  };

  const handleNextStep = () => {
    setFormError(null);
    if (currentStep < 3) {
      const errs = validateStep(currentStep as 1 | 2, Date.now());
      setErrors(errs);
      if (Object.keys(errs).length > 0) {
        if (currentStep === 2) {
          setCollapsedRows((prev) => {
            const next = { ...prev };
            Object.keys(errs).forEach((k) => {
              const m = /^item\.(\d+)\./.exec(k);
              if (m) next[Number(m[1])] = false;
            });
            return next;
          });
        }
        setTimeout(() => {
          document.getElementById("flashsale-form-errors")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 0);
        return;
      }
      setErrors({});
      setCurrentStep((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : prev));
    }
  };

  const handlePrevStep = () => {
    setErrors({});
    setFormError(null);
    setCurrentStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : prev));
  };

  const handleOpenConfirmSubmit = () => {
    if (isViewMode) return;
    setFormError(null);
    const errs = validateForm(Date.now());
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setCollapsedRows((prev) => {
        const next = { ...prev };
        Object.keys(errs).forEach((k) => {
          const m = /^item\.(\d+)\./.exec(k);
          if (m) next[Number(m[1])] = false;
        });
        return next;
      });
      setTimeout(() => {
        document.getElementById("flashsale-form-errors")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 0);
      return;
    }
    setConfirmMode("submit");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewMode) return;
    if (isCreateMode && currentStep < 3) {
      handleNextStep();
      return;
    }
    if (!isCreateMode) {
      handleOpenConfirmSubmit();
    }
  };

  const handleConfirmSave = async () => {
    setConfirmMode(null);
    setSubmitting(true);
    const payload: CreateFlashSalePayload = {
      name: name.trim(),
      apply_date: startDate,
      start_date: startDate,
      end_date: endDate,
      start_time: startTime.length === 5 ? `${startTime}:00` : startTime,
      end_time: endTime.length === 5 ? `${endTime}:00` : endTime,
      is_active: isActive,
      items: items.map((i) => ({
        product_id: i.product_id,
        product_name: i.product_name,
        original_price: Number(i.original_price),
        sale_price: Number(i.sale_price),
        discount_percentage: Number(i.discount_percentage),
        discount_type: i.discount_type,
        discount_value: Number(i.discount_value),
        quantity_limit: Number(i.quantity_limit),
        max_per_user: Number(i.max_per_user),
      })),
    };

    try {
      if (isEditMode && id) {
        await flashSaleApi.update(id, payload);
        toast.success(`Đã cập nhật ca Giờ Vàng "${name.trim()}" thành công!`);
        navigate("/admin/flash-sales", { replace: true });
      } else {
        await flashSaleApi.create(payload);
        toast.success(`Đã tạo ca Giờ Vàng "${name.trim()}" thành công!`);
        navigate("/admin/flash-sales", { replace: true });
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      const text = (Array.isArray(msg) ? msg.join(" ") : msg) || "Không thể lưu ca Giờ Vàng. Vui lòng thử lại.";
      setFormError(text);
      toast.error(text);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <Card className="p-8 text-center space-y-4 rounded-3xl border-border bg-surface shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-danger-pastel border border-danger/20 flex items-center justify-center text-danger">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Truy cập bị giới hạn</h2>
          <p className="text-sm text-muted">
            Khu vực Quản lý giờ vàng chỉ dành cho vai trò <b className="text-foreground">Quản trị viên (ADMIN)</b>.
          </p>
          <div className="pt-2">
            <Link to="/admin">
              <Button variant="outline" className="rounded-xl">
                &larr; Về Dashboard
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  const totalSlots = items.reduce((acc, row) => acc + (Number(row.quantity_limit) || 0), 0);
  const previewStartMs = startDate && startTime ? toLocalMs(startDate, startTime) : null;
  const previewEndMs = endDate && endTime ? toLocalMs(endDate, endTime) : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/admin/flash-sales")}
              aria-label="Quay lại Quản lý giờ vàng"
              title="Quay lại Quản lý giờ vàng"
              className="w-10 h-10 rounded-2xl bg-surface hover:bg-surface-soft border border-border flex items-center justify-center text-foreground transition-colors cursor-pointer shrink-0 shadow-2xs"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              {isViewMode ? "Chi Tiết Ca Giờ Vàng" : isEditMode ? "Chỉnh Sửa Ca Giờ Vàng" : "Tạo Ca Giờ Vàng Mới"}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted">
            {isViewMode
              ? "Xem thông tin khung giờ và danh sách món ưu đãi trong ca."
              : isEditMode
                ? "Cập nhật khung giờ và danh sách món ưu đãi trong ca Giờ Vàng."
                : "Thiết lập khung giờ và các món ưu đãi giảm giá thần tốc."}
          </p>
        </div>

        {isViewMode && id && !loadingPage && !loadError && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(`/admin/flash-sales/${id}/edit`)}
            className="rounded-xl text-xs font-semibold h-9 px-4 flex items-center gap-1.5 self-start sm:self-center"
          >
            <Pencil className="w-3.5 h-3.5" />
            Chỉnh sửa
          </Button>
        )}
      </div>

      {isCreateMode && !loadError && (
        <StepProgress
          steps={CREATE_STEPS}
          currentStep={currentStep}
          className="max-w-3xl"
          onStepClick={(step) => {
            setErrors({});
            setFormError(null);
            setCurrentStep(step);
          }}
        />
      )}

      {loadError ? (
        <Card className="p-8 rounded-3xl border border-danger/30 bg-danger-pastel/20 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-danger mx-auto" />
          <p className="text-sm font-semibold text-danger-dark">{loadError}</p>
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/flash-sales")} className="rounded-xl text-xs">
            Quay lại danh sách giờ vàng
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {/* Form Card */}
          <Card className="p-5 sm:p-6 rounded-3xl border border-border shadow-card bg-surface">
            {loadingPage ? (
              <div className="space-y-4">
                <Skeleton className="h-10 w-full rounded-xl" />
                <div className="grid grid-cols-2 gap-4">
                  <Skeleton className="h-10 w-full rounded-xl" />
                  <Skeleton className="h-10 w-full rounded-xl" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Skeleton className="h-10 w-full rounded-xl" />
                  <Skeleton className="h-10 w-full rounded-xl" />
                </div>
                <Skeleton className="h-32 w-full rounded-2xl" />
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-6">
                <div id="flashsale-form-errors" className="space-y-2">
                  {formError && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-2xl bg-danger-pastel/70 border border-danger/30 text-danger-dark text-xs font-semibold flex items-center gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}
                  <FormErrorSummary errors={errors} />
                </div>

                {/* Bước 1: Thông tin cơ bản */}
                {(!isCreateMode || currentStep === 1) && (
                  <div className="space-y-4">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-primary" />
                      <span>1. Thông tin cơ bản</span>
                    </div>

                    <div className="space-y-4">
                      <div className="space-y-1.5" data-field="name">
                        <Label htmlFor="campaignName" className="text-xs font-bold text-foreground">
                          Tên chiến dịch *
                        </Label>
                        <Input
                          id="campaignName"
                          value={name}
                          disabled={isDisabled}
                          onChange={(e) => {
                            setName(e.target.value);
                            clearError("name");
                          }}
                          placeholder="VD: Giờ Vàng Bữa Trưa 11h - 13h"
                          className={`rounded-xl text-xs h-9 ${invalidClass(errors.name)}`}
                          aria-invalid={Boolean(errors.name) || undefined}
                        />
                        <FieldError message={errors.name} />
                      </div>

                      <div>
                        <label className="h-9 inline-flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isDisabled}
                            checked={isActive}
                            onChange={(e) => setIsActive(e.target.checked)}
                            className="rounded text-primary focus:ring-0 w-4 h-4 cursor-pointer disabled:cursor-not-allowed"
                          />
                          Kích hoạt ngay khi lưu
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {/* Bước 1 (tiếp): Khung giờ áp dụng */}
                {(!isCreateMode || currentStep === 1) && (
                  <div className="space-y-4 pt-4 border-t border-border">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-primary" />
                      <span>Khung giờ áp dụng</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="startDate">
                        <Label htmlFor="startDateTime" className="text-xs font-bold text-foreground">
                          Thời gian bắt đầu *
                        </Label>
                        <DateTimePicker
                          id="startDateTime"
                          disabled={isDisabled}
                          value={startDate && startTime ? `${startDate}T${startTime}` : ""}
                          min={isViewMode ? undefined : getTodayDateStr()}
                          rangeStart={startDate}
                          rangeEnd={endDate}
                          rangeRole="start"
                          clearable={false}
                          placeholder="Chọn ngày & giờ bắt đầu..."
                          invalid={Boolean(errors.startDate || errors.startTime)}
                          onChange={(val) => {
                            if (!val) {
                              setStartDate("");
                              setStartTime("");
                            } else {
                              const [d, t] = val.split("T");
                              setStartDate(d || "");
                              setStartTime((t || "").slice(0, 5));
                              if (d && endDate && endDate < d) setEndDate(d);
                            }
                            clearError("startDate");
                            clearError("startTime");
                          }}
                        />
                        <FieldError message={errors.startDate || errors.startTime} />
                      </div>

                      <div className="space-y-1.5" data-field="endDate">
                        <Label htmlFor="endDateTime" className="text-xs font-bold text-foreground">
                          Thời gian kết thúc *
                        </Label>
                        <DateTimePicker
                          id="endDateTime"
                          disabled={isDisabled}
                          value={endDate && endTime ? `${endDate}T${endTime}` : ""}
                          min={isViewMode ? undefined : startDate || getTodayDateStr()}
                          rangeStart={startDate}
                          rangeEnd={endDate}
                          rangeRole="end"
                          clearable={false}
                          align="right"
                          placeholder="Chọn ngày & giờ kết thúc..."
                          invalid={Boolean(errors.endDate || errors.endTime)}
                          onChange={(val) => {
                            if (!val) {
                              setEndDate("");
                              setEndTime("");
                            } else {
                              const [d, t] = val.split("T");
                              setEndDate(d || "");
                              setEndTime((t || "").slice(0, 5));
                            }
                            clearError("endDate");
                            clearError("endTime");
                          }}
                        />
                        <FieldError message={errors.endDate || errors.endTime} />
                      </div>
                    </div>
                  </div>
                )}

                {/* Bước 2: Danh sách sản phẩm ưu đãi */}
                {(!isCreateMode || currentStep === 2) && (
                <div className={`space-y-4 ${!isCreateMode ? "pt-4 border-t border-border" : ""}`} data-field="items">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-primary" />
                      <span>3. Danh sách sản phẩm ưu đãi ({items.length})</span>
                    </div>

                    <div className="flex items-center gap-2">
                      {items.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setAllCollapsed(!items.every((_, i) => collapsedRows[i]))}
                          className="rounded-xl text-xs font-semibold gap-1 text-muted"
                        >
                          {items.every((_, i) => collapsedRows[i]) ? (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" /> Mở rộng tất cả
                            </>
                          ) : (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" /> Thu gọn tất cả
                            </>
                          )}
                        </Button>
                      )}
                      {!isViewMode && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleAddItem}
                          disabled={isDisabled}
                          className="rounded-xl text-xs font-bold gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Thêm món
                        </Button>
                      )}
                    </div>
                  </div>
                  <FieldError message={errors.items} />

                  {items.length === 0 ? (
                    <div className="p-6 text-center rounded-2xl border border-dashed border-border text-muted text-xs">
                      Chưa có sản phẩm nào. Bấm <strong>"Thêm món"</strong> để chọn sản phẩm giảm giá cho ca này.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {items.map((row, idx) => {
                        const collapsed = Boolean(collapsedRows[idx]);
                        const rowHasError = Object.keys(errors).some((k) => k.startsWith(`item.${idx}.`));
                        const stock = row.product_id ? stockByProduct[row.product_id] : undefined;
                        return (
                          <div
                            key={idx}
                            data-row={idx}
                            className={`rounded-2xl bg-surface-soft/60 border ${rowHasError ? "border-danger/50" : "border-border"}`}
                          >
                            <div className="flex items-center justify-between gap-2 p-3.5">
                              <button
                                type="button"
                                onClick={() => toggleRow(idx)}
                                className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                                aria-expanded={!collapsed}
                              >
                                {collapsed ? (
                                  <ChevronDown className="w-4 h-4 text-muted shrink-0" />
                                ) : (
                                  <ChevronUp className="w-4 h-4 text-muted shrink-0" />
                                )}
                                <span className="text-xs font-bold text-foreground shrink-0">#{idx + 1}</span>
                                <span className="text-xs font-semibold text-foreground truncate" title={row.product_name}>
                                  {row.product_name || "Chưa chọn sản phẩm"}
                                </span>
                                {collapsed && row.product_id && (
                                  <span className="hidden sm:flex items-center gap-2 text-[11px] text-muted shrink-0">
                                    <span className="px-1.5 py-0.5 rounded-full bg-danger text-white font-black text-[10px]">
                                      {formatFlashSaleDiscount({ ...row, discount_value: row.discount_value ?? 0 })}
                                    </span>
                                    <span className="font-mono font-bold text-danger-dark">
                                      {formatVND(row.sale_price)}
                                    </span>
                                    <span>· {row.quantity_limit ?? 0} suất</span>
                                  </span>
                                )}
                              </button>
                              {!isViewMode && (
                                <button
                                  type="button"
                                  disabled={isDisabled}
                                  onClick={() => handleRemoveItem(idx)}
                                  className="text-danger hover:text-danger-dark text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Xoá</span>
                                </button>
                              )}
                            </div>

                            {!collapsed && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 px-3.5 pb-3.5">
                                <div className="sm:col-span-2 md:col-span-4 space-y-1" data-field={`item.${idx}.product`}>
                                  <Label className="text-[11px] font-bold text-foreground">Sản phẩm *</Label>
                                  <ProductSearchSelect
                                    options={productOptions}
                                    value={row.product_id}
                                    excludeIds={items.map((i) => i.product_id).filter(Boolean)}
                                    disabled={isDisabled}
                                    invalid={Boolean(errors[`item.${idx}.product`])}
                                    onChange={(opt) => {
                                      handleUpdateItem(idx, {
                                        product_id: opt?.id || "",
                                        product_name: opt?.name || "",
                                        original_price: opt?.price || 0,
                                      });
                                      clearError(`item.${idx}.product`);
                                      clearError(`item.${idx}.quantity`);
                                    }}
                                  />
                                  <FieldError message={errors[`item.${idx}.product`]} />
                                </div>

                                <div className="space-y-1">
                                  <Label className="text-[11px] font-bold text-foreground">Giá gốc</Label>
                                  <NumberInput
                                    readOnly
                                    disabled={isViewMode}
                                    tabIndex={-1}
                                    thousandSeparator
                                    suffix="đ"
                                    value={row.original_price}
                                    onValueChange={() => undefined}
                                    className="rounded-xl text-xs h-9 font-mono"
                                  />
                                </div>

                                <div className="space-y-1" data-field={`item.${idx}.discount`}>
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <Label className="text-[11px] font-bold text-foreground whitespace-nowrap">Mức giảm *</Label>
                                    <div
                                      role="radiogroup"
                                      aria-label="Kiểu giảm giá"
                                      className="inline-flex rounded-lg border border-border bg-surface-soft p-0.5 text-[10px] font-bold"
                                    >
                                      {(
                                        [
                                          { value: "PERCENT", label: "%" },
                                          { value: "FIXED_AMOUNT", label: "Tiền mặt" },
                                        ] as const
                                      ).map((opt) => (
                                        <button
                                          key={opt.value}
                                          type="button"
                                          role="radio"
                                          disabled={isDisabled}
                                          aria-checked={row.discount_type === opt.value}
                                          onClick={() => {
                                            handleUpdateItem(idx, { discount_type: opt.value });
                                            clearError(`item.${idx}.discount`);
                                          }}
                                          className={`px-2 py-0.5 rounded-md whitespace-nowrap transition-colors cursor-pointer disabled:cursor-not-allowed ${
                                            row.discount_type === opt.value
                                              ? "bg-primary text-white shadow-xs"
                                              : "text-muted hover:text-foreground"
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                  <NumberInput
                                    disabled={isDisabled}
                                    thousandSeparator={row.discount_type === "FIXED_AMOUNT"}
                                    value={row.discount_value}
                                    onValueChange={(v) => {
                                      handleUpdateItem(idx, { discount_value: v });
                                      clearError(`item.${idx}.discount`);
                                    }}
                                    suffix={row.discount_type === "PERCENT" ? "%" : "đ"}
                                    invalid={Boolean(errors[`item.${idx}.discount`])}
                                    className="rounded-xl text-xs h-9 font-mono font-bold text-primary"
                                    aria-label={row.discount_type === "PERCENT" ? "Phần trăm giảm" : "Số tiền giảm"}
                                  />
                                  <FieldError message={errors[`item.${idx}.discount`]} />
                                </div>

                                <div className="space-y-1">
                                  <Label className="text-[11px] font-bold text-foreground">Giá sale</Label>
                                  <NumberInput
                                    readOnly
                                    disabled={isViewMode}
                                    tabIndex={-1}
                                    thousandSeparator
                                    suffix="đ"
                                    value={row.sale_price}
                                    onValueChange={() => undefined}
                                    className="rounded-xl text-xs h-9 font-mono font-bold"
                                  />
                                </div>

                                <div className="space-y-1" data-field={`item.${idx}.quantity`}>
                                  <Label className="text-[11px] font-bold text-foreground">Số suất *</Label>
                                  <NumberInput
                                    disabled={isDisabled}
                                    value={row.quantity_limit}
                                    onValueChange={(v) => {
                                      handleUpdateItem(idx, { quantity_limit: v });
                                      clearError(`item.${idx}.quantity`);
                                      clearError(`item.${idx}.maxPerUser`);
                                    }}
                                    invalid={Boolean(errors[`item.${idx}.quantity`])}
                                    className="rounded-xl text-xs h-9 font-mono"
                                  />
                                  {row.product_id && stock !== undefined && Number.isFinite(stock) && (
                                    <p className="text-[10px] text-muted">Tổng tồn toàn chuỗi: {stock.toLocaleString("vi-VN")}</p>
                                  )}
                                  <FieldError message={errors[`item.${idx}.quantity`]} />
                                </div>

                                <div className="space-y-1" data-field={`item.${idx}.maxPerUser`}>
                                  <Label className="text-[11px] font-bold text-foreground">Tối đa / khách *</Label>
                                  <NumberInput
                                    disabled={isDisabled}
                                    value={row.max_per_user}
                                    onValueChange={(v) => {
                                      handleUpdateItem(idx, { max_per_user: v });
                                      clearError(`item.${idx}.maxPerUser`);
                                    }}
                                    invalid={Boolean(errors[`item.${idx}.maxPerUser`])}
                                    className="rounded-xl text-xs h-9 font-mono"
                                  />
                                  <FieldError message={errors[`item.${idx}.maxPerUser`]} />
                                </div>
                              </div>
                            )}
                            {!collapsed && row.product_id && (branchStockByProduct[row.product_id]?.length ?? 0) > 0 && (
                              <BranchStockBreakdown
                                className="mt-3"
                                title="Tồn kho theo cửa hàng"
                                unit="sp"
                                entries={branchStockByProduct[row.product_id].map((b) => ({
                                  id: b.id,
                                  name: b.name,
                                  value: b.available,
                                }))}
                                totalLabel={`Số suất là trần chung toàn chuỗi, tối đa bằng tổng tồn kho (${(
                                  stock ?? 0
                                ).toLocaleString("vi-VN")} sp). Khách chỉ mua được ở cửa hàng còn hàng.`}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                )}

                {/* Bước 3: Xem lại (Review) */}
                {isCreateMode && currentStep === 3 && (
                  <div className="space-y-4">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <ClipboardCheck className="w-4 h-4 text-primary" />
                      <span>4. Xem lại thông tin ca Giờ Vàng</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-4 rounded-2xl bg-surface-soft/60 border border-border space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-muted">Thông tin cơ bản</span>
                          <button
                            type="button"
                            onClick={() => setCurrentStep(1)}
                            className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                          >
                            Sửa
                          </button>
                        </div>
                        <p className="text-sm font-bold text-foreground break-words [overflow-wrap:anywhere]">
                          <ExpandableText text={name.trim()} maxChars={80} />
                        </p>
                        <Badge variant={isActive ? "success" : "secondary"}>
                          {isActive ? "Kích hoạt ngay khi lưu" : "Tạm ngưng"}
                        </Badge>
                      </div>

                      <div className="p-4 rounded-2xl bg-surface-soft/60 border border-border space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-muted">Khung giờ áp dụng</span>
                          <button
                            type="button"
                            onClick={() => setCurrentStep(1)}
                            className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                          >
                            Sửa
                          </button>
                        </div>
                        <div className="space-y-1 tabular-nums">
                          <div className="flex justify-between gap-2">
                            <span className="text-muted">Bắt đầu:</span>
                            <strong className="text-foreground">
                              {previewStartMs ? formatDateTimeVN(previewStartMs) : "—"}
                            </strong>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span className="text-muted">Kết thúc:</span>
                            <strong className="text-foreground">
                              {previewEndMs ? formatDateTimeVN(previewEndMs) : "—"}
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-border overflow-hidden">
                      <div className="px-4 py-2.5 bg-surface-soft border-b border-border flex items-center justify-between text-xs">
                        <span className="font-bold text-foreground">
                          Sản phẩm ưu đãi ({items.length} món · {totalSlots.toLocaleString("vi-VN")} suất)
                        </span>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(2)}
                          className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                        >
                          Sửa danh sách
                        </button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-surface-soft/60 text-muted border-b border-border">
                            <tr>
                              <th className="px-3.5 py-2 font-bold">Sản phẩm</th>
                              <th className="px-3.5 py-2 font-bold">Giá gốc</th>
                              <th className="px-3.5 py-2 font-bold">Giảm</th>
                              <th className="px-3.5 py-2 font-bold">Giá sale</th>
                              <th className="px-3.5 py-2 font-bold">Số suất</th>
                              <th className="px-3.5 py-2 font-bold">Tối đa/khách</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {items.map((row, idx) => (
                              <tr key={idx}>
                                <td className="px-3.5 py-2.5 font-semibold text-foreground">{row.product_name}</td>
                                <td className="px-3.5 py-2.5 text-muted tabular-nums">
                                  {formatVND(row.original_price)}
                                </td>
                                <td className="px-3.5 py-2.5">
                                  <span className="px-1.5 py-0.5 rounded-full bg-danger text-white font-bold text-[10px]">
                                    {formatFlashSaleDiscount({ ...row, discount_value: row.discount_value ?? 0 })}
                                  </span>
                                </td>
                                <td className="px-3.5 py-2.5 font-bold text-danger-dark tabular-nums">
                                  {formatVND(row.sale_price)}
                                </td>
                                <td className="px-3.5 py-2.5 tabular-nums">{row.quantity_limit}</td>
                                <td className="px-3.5 py-2.5 tabular-nums">{row.max_per_user}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* Action buttons */}
                {!isViewMode && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
                    <div>
                      {isCreateMode && currentStep > 1 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handlePrevStep}
                          disabled={submitting}
                          className="rounded-xl text-xs font-semibold h-10 px-4 gap-1.5"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          Quay lại
                        </Button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirmMode("cancel")}
                        disabled={submitting}
                        className="rounded-xl text-xs font-semibold h-10 px-4"
                      >
                        Hủy bỏ
                      </Button>
                      {isCreateMode && currentStep < 3 ? (
                        <Button
                          key="flashsale-next-btn"
                          type="button"
                          variant="default"
                          size="sm"
                          onClick={handleNextStep}
                          disabled={submitting}
                          className="rounded-xl text-xs font-bold h-10 px-5 bg-primary hover:bg-primary-dark text-white min-w-[120px]"
                        >
                          Tiếp tục
                        </Button>
                      ) : (
                        <Button
                          key="flashsale-confirm-btn"
                          type="button"
                          variant="default"
                          size="sm"
                          onClick={handleOpenConfirmSubmit}
                          disabled={submitting}
                          className="rounded-xl text-xs font-bold h-10 px-5 bg-primary hover:bg-primary-dark text-white min-w-[120px]"
                        >
                          {submitting ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                              Đang lưu...
                            </>
                          ) : (
                            "Xác nhận"
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </form>
            )}
          </Card>
        </div>
      )}

      {/* Popup xác nhận lưu */}
      <ConfirmDialog
        open={confirmMode === "submit"}
        title={isEditMode ? "Lưu thay đổi ca Giờ Vàng" : "Tạo ca Giờ Vàng mới"}
        subject={name.trim()}
        description={`${items.length} sản phẩm · tổng ${totalSlots} suất mở bán`}
        confirmLabel="Xác nhận"
        cancelLabel="Quay lại"
        loading={submitting}
        onConfirm={handleConfirmSave}
        onCancel={() => {
          if (!submitting) setConfirmMode(null);
        }}
      />

      {/* Popup xác nhận hủy bỏ */}
      <ConfirmDialog
        open={confirmMode === "cancel"}
        title="Xác nhận hủy bỏ"
        description="Bạn có chắc muốn hủy bỏ và quay lại trang Quản lý giờ vàng? Các thông tin chưa lưu sẽ không được giữ lại."
        confirmLabel="Hủy bỏ"
        cancelLabel="Ở lại"
        tone="warning"
        onConfirm={() => {
          setConfirmMode(null);
          navigate("/admin/flash-sales");
        }}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
}

export default AdminFlashSaleFormPage;
