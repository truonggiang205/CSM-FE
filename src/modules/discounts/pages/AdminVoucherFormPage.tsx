import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import {
  ArrowLeft,
  AlertCircle,
  Loader2,
  ShieldAlert,
  ChevronDown,
  Check,
  Tag,
  Pencil,
} from "lucide-react";
import { discountApi, CreateVoucherPayload, VoucherItem } from "../../../api/discountApi";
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
import { DateTimePicker, getTodayDateStr } from "../../../components/ui/DateTimePicker";
import { StepProgress } from "../../../components/admin/StepProgress";
import { toast } from "../../../store/useToastStore";
import { FieldError, FormErrorSummary, invalidClass } from "../../../components/ui/FieldError";
import { formatDateTimeVN, toDateTimeLocalValue } from "../../../lib/datetime";
import { formatDailyWindow, formatVoucherScope, getVoucherKind } from "../../../lib/voucherConditions";
import { VoucherConditionValues, VoucherScopeField, VoucherWindowField } from "../components/VoucherConditionFields";
import { getPromoStatus, PROMO_STATUS_META } from "../../../lib/promoStatus";

type VoucherStep = 1 | 2;

const VOUCHER_STEPS: readonly { step: VoucherStep; title: string }[] = [
  { step: 1, title: "Nhập liệu" },
  { step: 2, title: "Xem lại" },
];

/** Giới hạn nhập liệu — khớp với kiểu lưu trữ DB (DECIMAL(10,2), VARCHAR, INT) và kiểm tra ở BE. */
const VOUCHER_LIMITS = {
  codeMin: 3,
  codeMax: 20,
  descriptionMax: 255,
  minDiscountVnd: 1000,
  maxMoneyVnd: 99_999_999,
  minOrderVnd: 1000,
  usageMax: 1_000_000,
  perUserMax: 100,
  maxYear: 2099,
};

type FieldKey =
  | "code"
  | "description"
  | "discount_type"
  | "discount_value"
  | "min_order_value"
  | "max_discount_amount"
  | "usage_limit"
  | "max_usage_per_user"
  | "scope_targets"
  | "start_date"
  | "end_date"
  | "daily_window";

const FIELD_ORDER: FieldKey[] = [
  "code",
  "description",
  "scope_targets",
  "discount_type",
  "discount_value",
  "min_order_value",
  "max_discount_amount",
  "usage_limit",
  "max_usage_per_user",
  "start_date",
  "end_date",
  "daily_window",
];

const FIELD_LABELS: Record<FieldKey, string> = {
  code: "Mã voucher",
  description: "Mô tả",
  discount_type: "Loại giảm giá",
  discount_value: "Mức giảm",
  min_order_value: "Đơn tối thiểu",
  max_discount_amount: "Giảm tối đa",
  usage_limit: "Lượt dùng tối đa",
  max_usage_per_user: "Lượt dùng mỗi khách",
  start_date: "Thời gian bắt đầu",
  end_date: "Thời gian kết thúc",
  scope_targets: "Áp dụng cho",
  daily_window: "Khung giờ trong ngày",
};

interface VoucherFormData extends VoucherConditionValues {
  code: string;
  description: string;
  discount_type: "" | "FIXED_AMOUNT" | "PERCENTAGE";
  discount_value: number | null;
  min_order_value: number | null;
  max_discount_amount: number | null;
  usage_limit: number | null;
  max_usage_per_user: number | null;
  start_date: string;
  end_date: string;
}

const buildInitialForm = (voucher?: VoucherItem | null): VoucherFormData => {
  if (voucher) {
    return {
      code: voucher.code,
      description: voucher.description || "",
      discount_type: voucher.discount_type,
      discount_value: Number(voucher.discount_value),
      min_order_value: Number(voucher.min_order_value) || 0,
      max_discount_amount: voucher.max_discount_amount ? Number(voucher.max_discount_amount) : null,
      usage_limit: Number(voucher.usage_limit) || null,
      max_usage_per_user: Number(voucher.max_usage_per_user) || 1,
      start_date: toDateTimeLocalValue(voucher.start_date),
      end_date: toDateTimeLocalValue(voucher.end_date),
      is_freeship: Boolean(voucher.is_freeship),
      scope: voucher.scope || "ALL",
      scope_targets: voucher.scope_targets || [],
      has_daily_window: Boolean(voucher.daily_start_time && voucher.daily_end_time),
      daily_start_time: voucher.daily_start_time || "",
      daily_end_time: voucher.daily_end_time || "",
    };
  }
  return {
    code: "",
    description: "",
    discount_type: "",
    discount_value: null,
    min_order_value: null,
    max_discount_amount: null,
    usage_limit: null,
    max_usage_per_user: null,
    start_date: "",
    end_date: "",
    is_freeship: false,
    scope: "ALL",
    scope_targets: [],
    has_daily_window: false,
    daily_start_time: "",
    daily_end_time: "",
  };
};

const fmtVnd = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ";

function validateVoucherForm(
  f: VoucherFormData,
  nowMs: number,
  original?: VoucherItem | null,
): Partial<Record<FieldKey, string>> {
  const e: Partial<Record<FieldKey, string>> = {};
  const L = VOUCHER_LIMITS;

  const code = f.code.trim();
  if (!code) e.code = "Vui lòng nhập mã voucher.";
  else if (/\s/.test(f.code.trim())) e.code = "Mã voucher không được chứa khoảng trắng.";
  else if (code.length < L.codeMin || code.length > L.codeMax)
    e.code = `Mã voucher phải từ ${L.codeMin} đến ${L.codeMax} ký tự.`;
  else if (!/^[A-Z0-9_-]+$/.test(code)) e.code = "Mã chỉ gồm chữ in hoa không dấu, số, dấu gạch ngang hoặc gạch dưới.";

  if (f.description.length > L.descriptionMax)
    e.description = `Mô tả tối đa ${L.descriptionMax} ký tự.`;

  const minOrder = f.min_order_value ?? 0;
  if (!Number.isFinite(minOrder) || !Number.isSafeInteger(minOrder) || minOrder > L.maxMoneyVnd)
    e.min_order_value = `Đơn tối thiểu vượt quá giới hạn có thể lưu (tối đa ${fmtVnd(L.maxMoneyVnd)}).`;
  else if (minOrder < 0)
    e.min_order_value = "Đơn tối thiểu không được âm.";
  else if (minOrder !== 0 && minOrder < L.minOrderVnd)
    e.min_order_value = `Đơn tối thiểu phải bằng 0đ hoặc từ ${fmtVnd(L.minOrderVnd)} trở lên.`;

  const value = f.discount_value;
  if (!f.discount_type) {
    e.discount_type = "Vui lòng chọn loại giảm giá.";
    if (value === null) e.discount_value = "Vui lòng nhập mức giảm.";
  } else if (f.discount_type === "FIXED_AMOUNT") {
    if (value === null) e.discount_value = "Vui lòng nhập mức giảm.";
    else if (!Number.isFinite(value) || !Number.isSafeInteger(value) || value > L.maxMoneyVnd)
      e.discount_value = `Mức giảm vượt quá giới hạn có thể lưu (tối đa ${fmtVnd(L.maxMoneyVnd)}).`;
    else if (value < L.minDiscountVnd) e.discount_value = `Mức giảm phải từ ${fmtVnd(L.minDiscountVnd)} trở lên.`;
    else if (!e.min_order_value && minOrder > 0 && value > minOrder)
      e.discount_value = `Mức giảm (${fmtVnd(value)}) không được lớn hơn đơn tối thiểu (${fmtVnd(minOrder)}).`;
  } else {
    if (value === null) e.discount_value = "Vui lòng nhập phần trăm giảm.";
    else if (!Number.isFinite(value) || !Number.isSafeInteger(value) || value < 1 || value > 100)
      e.discount_value = "Phần trăm giảm phải là số nguyên từ 1% đến 100%.";

    const cap = f.max_discount_amount;
    if (cap === null) e.max_discount_amount = "Vui lòng nhập mức giảm tối đa cho voucher theo %.";
    else if (!Number.isFinite(cap) || !Number.isSafeInteger(cap) || cap > L.maxMoneyVnd)
      e.max_discount_amount = `Giảm tối đa vượt quá giới hạn có thể lưu (tối đa ${fmtVnd(L.maxMoneyVnd)}).`;
    else if (cap < L.minDiscountVnd) e.max_discount_amount = `Giảm tối đa phải từ ${fmtVnd(L.minDiscountVnd)} trở lên.`;
  }

  const used = original?.used_count || 0;
  if (f.usage_limit === null) e.usage_limit = "Vui lòng nhập tổng lượt dùng.";
  else if (!Number.isFinite(f.usage_limit) || !Number.isSafeInteger(f.usage_limit) || f.usage_limit > L.usageMax)
    e.usage_limit = `Tổng lượt dùng vượt quá giới hạn có thể lưu (tối đa ${new Intl.NumberFormat("vi-VN").format(L.usageMax)}).`;
  else if (f.usage_limit < 1) e.usage_limit = "Tổng lượt dùng phải từ 1 trở lên.";
  else if (f.usage_limit < used) e.usage_limit = `Không được nhỏ hơn số lượt đã dùng (${used}).`;

  const perUser = f.max_usage_per_user;
  if (perUser === null) e.max_usage_per_user = "Vui lòng nhập số lượt mỗi khách được dùng.";
  else if (!Number.isFinite(perUser) || !Number.isSafeInteger(perUser) || perUser < 1 || perUser > L.perUserMax)
    e.max_usage_per_user = `Lượt dùng mỗi khách phải từ 1 đến ${L.perUserMax} lượt.`;
  else if (f.usage_limit !== null && Number.isSafeInteger(f.usage_limit) && perUser > f.usage_limit)
    e.max_usage_per_user = "Lượt dùng mỗi khách không được lớn hơn tổng lượt dùng.";

  const startDateObj = f.start_date ? new Date(f.start_date) : null;
  const endDateObj = f.end_date ? new Date(f.end_date) : null;
  const startMs = startDateObj ? startDateObj.getTime() : NaN;
  const endMs = endDateObj ? endDateObj.getTime() : NaN;
  const startChanged = !original || toDateTimeLocalValue(original.start_date) !== f.start_date;
  const endChanged = !original || toDateTimeLocalValue(original.end_date) !== f.end_date;

  if (Number.isNaN(startMs)) e.start_date = "Vui lòng chọn thời gian bắt đầu.";
  else if (startDateObj && startDateObj.getFullYear() > L.maxYear)
    e.start_date = `Năm bắt đầu không được vượt quá ${L.maxYear}.`;
  else if (startChanged && startMs < nowMs - 60_000)
    e.start_date = `Thời gian bắt đầu phải từ thời điểm hiện tại (${formatDateTimeVN(nowMs)}) trở đi.`;

  if (Number.isNaN(endMs)) e.end_date = "Vui lòng chọn thời gian kết thúc.";
  else if (endDateObj && endDateObj.getFullYear() > L.maxYear)
    e.end_date = `Năm kết thúc không được vượt quá ${L.maxYear}.`;
  else if (endChanged && endMs <= nowMs) e.end_date = "Thời gian kết thúc phải ở tương lai.";
  else if (!Number.isNaN(startMs) && endMs <= startMs) e.end_date = "Thời gian kết thúc phải sau thời gian bắt đầu.";

  if (f.scope !== "ALL" && f.scope_targets.length === 0)
    e.scope_targets =
      f.scope === "PRODUCT" ? "Vui lòng chọn ít nhất 1 sản phẩm." : "Vui lòng chọn ít nhất 1 loại mặt hàng.";

  if (f.has_daily_window) {
    if (!f.daily_start_time || !f.daily_end_time) e.daily_window = "Vui lòng chọn đủ giờ bắt đầu và giờ kết thúc.";
    else if (f.daily_start_time === f.daily_end_time) e.daily_window = "Giờ kết thúc phải khác giờ bắt đầu.";
  }

  return e;
}

export function AdminVoucherFormPage() {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const isEditMode = Boolean(id) && location.pathname.endsWith("/edit");
  const isViewMode = Boolean(id) && !isEditMode;
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";

  const [originalVoucher, setOriginalVoucher] = useState<VoucherItem | null>(null);
  const [loadingPage, setLoadingPage] = useState(Boolean(id));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<VoucherStep>(1);

  const [formData, setFormData] = useState<VoucherFormData>(() => buildInitialForm(null));
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmMode, setConfirmMode] = useState<"submit" | "cancel" | null>(null);

  // Dropdown loại giảm giá tùy biến
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const typeDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!typeDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (typeDropdownRef.current && !typeDropdownRef.current.contains(e.target as Node)) {
        setTypeDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTypeDropdownOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [typeDropdownOpen]);

  // Tải thông tin voucher (nếu đang xem/sửa)
  useEffect(() => {
    if (!id) {
      setLoadingPage(false);
      return;
    }
    let cancelled = false;
    async function loadInitial() {
      setLoadingPage(true);
      setLoadError(null);
      try {
        const allVouchers = await discountApi.getAllVouchers();
        if (cancelled) return;
        const target = (allVouchers || []).find((v) => v.id === id) || null;
        if (!target) {
          setLoadError("Không tìm thấy voucher cần xem hoặc chỉnh sửa.");
        } else {
          setOriginalVoucher(target);
          setFormData(buildInitialForm(target));
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.response?.data?.message || err?.message || "Không thể tải dữ liệu voucher.");
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    }
    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const voucherStatus = originalVoucher
    ? getPromoStatus({
        isActive: originalVoucher.is_active,
        startMs: new Date(originalVoucher.start_date).getTime(),
        endMs: new Date(originalVoucher.end_date).getTime(),
        exhausted: !!originalVoucher.usage_limit && (originalVoucher.used_count || 0) >= originalVoucher.usage_limit,
      })
    : null;
  const isLockedNonUpcoming = Boolean(isEditMode && voucherStatus && voucherStatus !== "UPCOMING");
  const canEditVoucher = !id || voucherStatus === "UPCOMING";
  const lockedCore = isEditMode && (originalVoucher?.used_count || 0) > 0;
  const isDisabled = isSubmitting || isViewMode || isLockedNonUpcoming;
  const isPercent = formData.discount_type === "PERCENTAGE";

  const update = (patch: Partial<VoucherFormData>) => {
    const next = { ...formData, ...patch };
    setFormData(next);
    setServerError(null);
    if (submitted) setErrors(validateVoucherForm(next, Date.now(), originalVoucher));
  };

  /** Mã freeship chỉ giảm theo số tiền, nên chuyển sang loại này thì bỏ mức giảm theo % đã nhập */
  const handleScopeChange = (patch: Partial<VoucherConditionValues>) =>
    update({
      ...patch,
      ...(patch.is_freeship && formData.discount_type !== "FIXED_AMOUNT"
        ? { discount_type: "FIXED_AMOUNT", discount_value: null, max_discount_amount: null }
        : {}),
    });

  const minOrderLabel =
    getVoucherKind(formData) === "ITEM" ? "Mua tối thiểu (tính các món được áp dụng)" : "Đơn tối thiểu";

  const validateStep1 = () => {
    setSubmitted(true);
    setServerError(null);
    const found = validateVoucherForm(formData, Date.now(), originalVoucher);
    setErrors(found);
    return Object.keys(found).length === 0;
  };

  const handleNextStep = () => {
    if (validateStep1()) {
      setCurrentStep(2);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewMode || isLockedNonUpcoming) return;
    if (currentStep === 1) {
      handleNextStep();
    }
  };

  const handleOpenConfirmSubmit = () => {
    if (isViewMode || isLockedNonUpcoming) return;
    if (!validateStep1()) {
      setCurrentStep(1);
      return;
    }
    setConfirmMode("submit");
  };

  const handleConfirmSave = async () => {
    if (!formData.discount_type) return;
    const code = formData.code.trim().toUpperCase();
    const payload: CreateVoucherPayload = {
      code,
      // Gửi null để xoá được mô tả cũ khi sửa (bỏ trống trường thì server giữ nguyên)
      description: formData.description.trim() || null,
      discount_type: formData.discount_type,
      discount_value: Number(formData.discount_value),
      min_order_value: formData.min_order_value ?? 0,
      max_discount_amount:
        formData.discount_type === "PERCENTAGE" ? formData.max_discount_amount : null,
      usage_limit: formData.usage_limit ?? undefined,
      max_usage_per_user: formData.max_usage_per_user ?? 1,
      start_date: new Date(formData.start_date).toISOString(),
      end_date: new Date(formData.end_date).toISOString(),
      is_freeship: formData.is_freeship,
      scope: formData.scope,
      scope_targets: formData.scope === "ALL" ? null : formData.scope_targets,
      daily_start_time: formData.has_daily_window ? formData.daily_start_time : null,
      daily_end_time: formData.has_daily_window ? formData.daily_end_time : null,
    };

    try {
      setIsSubmitting(true);
      setConfirmMode(null);
      if (isEditMode && id) {
        await discountApi.updateVoucher(id, payload);
        toast.success(`Đã cập nhật voucher "${code}" thành công!`);
        navigate("/admin/vouchers", { replace: true });
      } else {
        await discountApi.createVoucher(payload);
        toast.success(`Đã tạo voucher "${code}" thành công!`);
        navigate("/admin/vouchers", { replace: true });
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Lưu voucher thất bại";
      const text = Array.isArray(msg) ? msg.join(", ") : msg;
      setServerError(text);
      toast.error(text);
    } finally {
      setIsSubmitting(false);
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
            Khu vực Quản lý voucher chỉ dành cho vai trò <b className="text-foreground">Quản trị viên (ADMIN)</b>.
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/admin/vouchers")}
              aria-label="Quay lại Quản lý voucher"
              title="Quay lại Quản lý voucher"
              className="w-10 h-10 rounded-2xl bg-surface hover:bg-surface-soft border border-border flex items-center justify-center text-foreground transition-colors cursor-pointer shrink-0 shadow-2xs"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              {isViewMode ? "Chi Tiết Voucher" : isEditMode ? "Chỉnh Sửa Voucher" : "Tạo Voucher Mới"}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted">
            {isViewMode
              ? "Xem thông tin chi tiết mã giảm giá và điều kiện áp dụng."
              : isEditMode
                ? "Cập nhật thông tin mã giảm giá và thời gian áp dụng."
                : "Thiết lập mã giảm giá và điều kiện áp dụng."}
          </p>
        </div>

        {isViewMode && id && !loadingPage && !loadError && canEditVoucher && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(`/admin/vouchers/${id}/edit`)}
            className="rounded-xl text-xs font-semibold h-9 px-4 flex items-center gap-1.5 self-start sm:self-center"
          >
            <Pencil className="w-3.5 h-3.5" />
            Chỉnh sửa
          </Button>
        )}
      </div>

      {!isViewMode && !isLockedNonUpcoming && !loadError && (
        <StepProgress
          steps={VOUCHER_STEPS}
          currentStep={currentStep}
          onStepClick={(step) => {
            setServerError(null);
            setCurrentStep(step);
          }}
        />
      )}

      {loadError ? (
        <Card className="p-8 rounded-3xl border border-danger/30 bg-danger-pastel/20 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-danger mx-auto" />
          <p className="text-sm font-semibold text-danger-dark">{loadError}</p>
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/vouchers")} className="rounded-xl text-xs">
            Quay lại danh sách voucher
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {/* Form Card */}
          <Card className="p-5 sm:p-6 rounded-3xl border border-border shadow-card bg-surface">
            {loadingPage ? (
              <div className="space-y-4">
                <Skeleton className="h-10 w-full rounded-xl" />
                <Skeleton className="h-10 w-full rounded-xl" />
                <div className="grid grid-cols-2 gap-4">
                  <Skeleton className="h-10 w-full rounded-xl" />
                  <Skeleton className="h-10 w-full rounded-xl" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <Skeleton className="h-10 w-full rounded-xl" />
                  <Skeleton className="h-10 w-full rounded-xl" />
                </div>
                <Skeleton className="h-24 w-full rounded-2xl" />
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                {isLockedNonUpcoming && voucherStatus && (
                  <div className="p-3.5 rounded-2xl bg-warning-pastel/70 border border-warning/30 text-warning-dark text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      Chỉ có thể chỉnh sửa voucher khi đang ở trạng thái <b>Sắp diễn ra</b>. Voucher hiện đang ở trạng thái{" "}
                      <b>{PROMO_STATUS_META[voucherStatus].label}</b> nên đã bị vô hiệu hóa chỉnh sửa.
                    </span>
                  </div>
                )}

                {lockedCore && !isLockedNonUpcoming && (
                  <div className="p-3 rounded-2xl bg-warning-pastel/70 border border-warning/30 text-warning-dark text-xs">
                    Voucher đã được dùng {originalVoucher?.used_count} lượt nên không thể đổi mã, kiểu giảm và mức giảm.
                  </div>
                )}

                {serverError && (
                  <div className="p-3.5 rounded-2xl bg-danger-pastel border border-danger/25 text-danger-dark text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{serverError}</span>
                  </div>
                )}

                {submitted && <FormErrorSummary errors={errors} order={FIELD_ORDER} labels={FIELD_LABELS} />}

                {/* Bước 1: Nhập liệu (hoặc toàn bộ ở chế độ Xem chi tiết / bị khóa sửa) */}
                {(isViewMode || isLockedNonUpcoming || currentStep === 1) && (
                  <div className="space-y-5">
                    {/* Mã & Mô tả */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="code">
                        <Label htmlFor="voucherCode" className="text-xs font-bold text-foreground">
                          Mã voucher *
                        </Label>
                        <Input
                          id="voucherCode"
                          disabled={isDisabled || lockedCore}
                          placeholder="VD: CSM50K, SALEHE"
                          value={formData.code}
                          onChange={(e) => update({ code: e.target.value.toUpperCase() })}
                          aria-invalid={!!errors.code || undefined}
                          className={`rounded-xl h-9 text-xs font-mono uppercase font-bold text-primary tracking-wide ${invalidClass(errors.code)}`}
                        />
                        <div className="flex justify-between gap-2">
                          <FieldError message={errors.code} />
                          <span className="text-[10px] text-muted ml-auto mt-1">
                            {formData.code.length}/{VOUCHER_LIMITS.codeMax}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5" data-field="description">
                        <Label htmlFor="voucherDesc" className="text-xs font-bold text-foreground">
                          Mô tả
                        </Label>
                        <Input
                          id="voucherDesc"
                          disabled={isDisabled}
                          placeholder="VD: Giảm 20.000đ cho đơn từ 50.000đ"
                          value={formData.description}
                          onChange={(e) => update({ description: e.target.value })}
                          className={`rounded-xl h-9 text-xs ${invalidClass(errors.description)}`}
                        />
                        <div className="flex justify-between gap-2">
                          <FieldError message={errors.description} />
                          <span className="text-[10px] text-muted ml-auto mt-1">
                            {formData.description.length}/{VOUCHER_LIMITS.descriptionMax}
                          </span>
                        </div>
                      </div>
                    </div>

                    <VoucherScopeField
                      values={formData}
                      error={errors.scope_targets}
                      disabled={isDisabled}
                      onChange={handleScopeChange}
                    />

                    {/* Loại giảm giá & Mức giảm */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="discount_type">
                        <Label className="text-xs font-bold text-foreground">Loại giảm giá *</Label>
                        <div ref={typeDropdownRef} className="relative">
                          <button
                            type="button"
                            disabled={isDisabled || lockedCore || formData.is_freeship}
                            aria-haspopup="listbox"
                            aria-expanded={typeDropdownOpen}
                            onClick={() => setTypeDropdownOpen((v) => !v)}
                            className={`w-full h-9 px-3 rounded-xl border bg-surface hover:bg-surface-soft text-xs font-medium flex items-center justify-between gap-2 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60 disabled:cursor-not-allowed ${
                              formData.discount_type ? "text-foreground" : "text-muted"
                            } ${errors.discount_type ? "border-danger ring-1 ring-danger/30" : "border-border"}`}
                          >
                            <span>
                              {formData.discount_type === "PERCENTAGE"
                                ? "Phần trăm (%)"
                                : formData.discount_type === "FIXED_AMOUNT"
                                  ? "Số tiền cố định"
                                  : "Chọn loại giảm giá"}
                            </span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform ${
                                typeDropdownOpen ? "rotate-180" : ""
                              }`}
                            />
                          </button>

                          {typeDropdownOpen && (
                            <ul
                              role="listbox"
                              className="absolute left-0 z-40 mt-1 w-full rounded-xl border border-border bg-surface shadow-modal py-1 overflow-hidden"
                            >
                              {(
                                [
                                  { value: "FIXED_AMOUNT", label: "Số tiền cố định" },
                                  { value: "PERCENTAGE", label: "Phần trăm (%)" },
                                ] as const
                              ).map((opt) => {
                                const isSelected = formData.discount_type === opt.value;
                                return (
                                  <li
                                    key={opt.value}
                                    role="option"
                                    aria-selected={isSelected}
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      update({
                                        discount_type: opt.value,
                                        discount_value: null,
                                        max_discount_amount: null,
                                      });
                                      setTypeDropdownOpen(false);
                                    }}
                                    className={`px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                      isSelected
                                        ? "bg-primary-tint/60 font-bold text-primary-dark"
                                        : "font-medium text-foreground hover:bg-primary-tint/40"
                                    }`}
                                  >
                                    <span>{opt.label}</span>
                                    {isSelected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                        <FieldError message={errors.discount_type} />
                      </div>

                      <div className="space-y-1.5" data-field="discount_value">
                        <Label htmlFor="discountValue" className="text-xs font-bold text-foreground">
                          {isPercent ? "Mức giảm (%) *" : formData.is_freeship ? "Giảm phí giao hàng tối đa *" : "Mức giảm *"}
                        </Label>
                        <NumberInput
                          id="discountValue"
                          disabled={isDisabled || lockedCore}
                          value={formData.discount_value}
                          onValueChange={(v) => update({ discount_value: v })}
                          thousandSeparator={!isPercent}
                          suffix={isPercent ? "%" : "đ"}
                          invalid={!!errors.discount_value}
                          className="rounded-xl h-9 text-xs font-mono"
                        />
                        <FieldError message={errors.discount_value} />
                      </div>
                    </div>

                    {/* Đơn tối thiểu & Giảm tối đa */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="min_order_value">
                        <Label htmlFor="minOrderValue" className="text-xs font-bold text-foreground">
                          {minOrderLabel}
                        </Label>
                        <NumberInput
                          id="minOrderValue"
                          disabled={isDisabled}
                          value={formData.min_order_value}
                          onValueChange={(v) => update({ min_order_value: v })}
                          thousandSeparator
                          suffix="đ"
                          placeholder=""
                          invalid={!!errors.min_order_value}
                          className="rounded-xl h-9 text-xs font-mono"
                        />
                        <FieldError message={errors.min_order_value} />
                      </div>

                      {isPercent ? (
                        <div className="space-y-1.5" data-field="max_discount_amount">
                          <Label htmlFor="maxDiscountAmount" className="text-xs font-bold text-foreground">
                            Giảm tối đa *
                          </Label>
                          <NumberInput
                            id="maxDiscountAmount"
                            disabled={isDisabled}
                            value={formData.max_discount_amount}
                            onValueChange={(v) => update({ max_discount_amount: v })}
                            thousandSeparator
                            suffix="đ"
                            invalid={!!errors.max_discount_amount}
                            className="rounded-xl h-9 text-xs font-mono"
                          />
                          <FieldError message={errors.max_discount_amount} />
                        </div>
                      ) : (
                        <div />
                      )}
                    </div>

                    {/* Lượt dùng */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="usage_limit">
                        <Label htmlFor="usageLimit" className="text-xs font-bold text-foreground">
                          Lượt dùng tối đa *
                        </Label>
                        <NumberInput
                          id="usageLimit"
                          disabled={isDisabled}
                          value={formData.usage_limit}
                          onValueChange={(v) => update({ usage_limit: v })}
                          thousandSeparator
                          invalid={!!errors.usage_limit}
                          className="rounded-xl h-9 text-xs font-mono"
                        />
                        <FieldError message={errors.usage_limit} />
                      </div>

                      <div className="space-y-1.5" data-field="max_usage_per_user">
                        <Label htmlFor="maxUsagePerUser" className="text-xs font-bold text-foreground">
                          Lượt dùng mỗi khách *
                        </Label>
                        <NumberInput
                          id="maxUsagePerUser"
                          disabled={isDisabled}
                          value={formData.max_usage_per_user}
                          onValueChange={(v) => update({ max_usage_per_user: v })}
                          invalid={!!errors.max_usage_per_user}
                          className="rounded-xl h-9 text-xs font-mono"
                        />
                        <FieldError message={errors.max_usage_per_user} />
                      </div>
                    </div>

                    {/* Thời gian áp dụng */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="start_date">
                        <Label htmlFor="startDate" className="text-xs font-bold text-foreground">
                          Thời gian bắt đầu *
                        </Label>
                        <DateTimePicker
                          id="startDate"
                          disabled={isDisabled}
                          value={formData.start_date}
                          onChange={(v) =>
                            update({
                              start_date: v,
                              ...(v && formData.end_date && v.slice(0, 10) > formData.end_date.slice(0, 10)
                                ? { end_date: "" }
                                : {}),
                            })
                          }
                          min={isViewMode ? undefined : getTodayDateStr()}
                          rangeStart={formData.start_date}
                          rangeEnd={formData.end_date}
                          rangeRole="start"
                          placeholder="Chọn ngày & giờ bắt đầu..."
                          invalid={!!errors.start_date}
                        />
                        <FieldError message={errors.start_date} />
                      </div>

                      <div className="space-y-1.5" data-field="end_date">
                        <Label htmlFor="endDate" className="text-xs font-bold text-foreground">
                          Thời gian kết thúc *
                        </Label>
                        <DateTimePicker
                          id="endDate"
                          disabled={isDisabled}
                          value={formData.end_date}
                          onChange={(v) => update({ end_date: v })}
                          min={isViewMode ? undefined : formData.start_date || getTodayDateStr()}
                          rangeStart={formData.start_date}
                          rangeEnd={formData.end_date}
                          rangeRole="end"
                          placeholder="Chọn ngày & giờ kết thúc..."
                          invalid={!!errors.end_date}
                          align="right"
                        />
                        <FieldError message={errors.end_date} />
                      </div>
                    </div>

                    <VoucherWindowField
                      values={formData}
                      error={errors.daily_window}
                      disabled={isDisabled}
                      onChange={update}
                    />
                  </div>
                )}

                {/* Bước 2: Xem lại */}
                {!isViewMode && !isLockedNonUpcoming && currentStep === 2 && (
                  <div className="space-y-4">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Tag className="w-4 h-4 text-primary" />
                      <span>Xem lại thông tin voucher</span>
                    </div>

                    <div className="rounded-2xl border border-border overflow-hidden">
                      <table className="w-full table-fixed text-xs text-left">
                        <tbody className="divide-y divide-border/70">
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted w-36 sm:w-44 align-top">Mã voucher</th>
                            <td className="px-4 py-3 font-mono font-semibold text-foreground break-words [overflow-wrap:anywhere]">
                              <ExpandableText text={formData.code.trim().toUpperCase()} maxChars={60} />
                            </td>
                          </tr>
                          {formData.description.trim() && (
                            <tr>
                              <th className="px-4 py-3 font-semibold text-muted align-top">Mô tả</th>
                              <td className="px-4 py-3 text-foreground break-words [overflow-wrap:anywhere]">
                                <ExpandableText text={formData.description.trim()} maxChars={160} />
                              </td>
                            </tr>
                          )}
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted">Loại giảm giá</th>
                            <td className="px-4 py-3 font-semibold text-foreground">
                              {isPercent ? "Phần trăm (%)" : "Số tiền cố định"}
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted">Mức giảm</th>
                            <td className="px-4 py-3 font-semibold text-foreground tabular-nums">
                              {formData.discount_value !== null
                                ? isPercent
                                  ? `${formData.discount_value}%`
                                  : fmtVnd(formData.discount_value)
                                : "—"}
                            </td>
                          </tr>
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted">{minOrderLabel}</th>
                            <td className="px-4 py-3 font-semibold text-foreground tabular-nums">
                              {formData.min_order_value ? fmtVnd(formData.min_order_value) : "Không yêu cầu"}
                            </td>
                          </tr>
                          {isPercent && (
                            <tr>
                              <th className="px-4 py-3 font-semibold text-muted">Giảm tối đa</th>
                              <td className="px-4 py-3 font-semibold text-foreground tabular-nums">
                                {formData.max_discount_amount !== null ? fmtVnd(formData.max_discount_amount) : "—"}
                              </td>
                            </tr>
                          )}
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted align-top">Giới hạn lượt dùng</th>
                            <td className="px-4 py-3 text-xs text-foreground tabular-nums">
                              <div className="flex flex-col space-y-1">
                                <span>
                                  Tổng lượt dùng: <strong className="font-semibold text-foreground">{formData.usage_limit ?? "—"}</strong>
                                </span>
                                <span>
                                  Mỗi khách: <strong className="font-semibold text-foreground">{formData.max_usage_per_user ?? "—"}</strong>
                                </span>
                              </div>
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted align-top">Thời gian áp dụng</th>
                            <td className="px-4 py-3 text-xs text-foreground tabular-nums">
                              <div className="flex flex-col space-y-1">
                                <span>
                                  Bắt đầu:{" "}
                                  <strong className="font-semibold text-foreground">
                                    {formData.start_date ? formatDateTimeVN(formData.start_date) : "—"}
                                  </strong>
                                </span>
                                <span>
                                  Kết thúc:{" "}
                                  <strong className="font-semibold text-foreground">
                                    {formData.end_date ? formatDateTimeVN(formData.end_date) : "—"}
                                  </strong>
                                </span>
                              </div>
                            </td>
                          </tr>
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted align-top">Áp dụng cho</th>
                            <td className="px-4 py-3 font-semibold text-foreground break-words">
                              {formatVoucherScope(formData, formData.scope_targets.length)}
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted align-top">Khung giờ trong ngày</th>
                            <td className="px-4 py-3 font-semibold text-foreground tabular-nums">
                              {(formData.has_daily_window && formatDailyWindow(formData)) || "Cả ngày"}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Action buttons */}
                {!isViewMode && !isLockedNonUpcoming && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
                    <div>
                      {currentStep === 2 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentStep(1)}
                          disabled={isSubmitting}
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
                        disabled={isSubmitting}
                        className="rounded-xl text-xs font-semibold h-10 px-4"
                      >
                        Hủy bỏ
                      </Button>

                      {currentStep === 1 ? (
                        <Button
                          key="voucher-next-btn"
                          type="button"
                          variant="default"
                          size="sm"
                          onClick={handleNextStep}
                          className="rounded-xl text-xs font-bold h-10 px-5 bg-primary hover:bg-primary-dark text-white"
                        >
                          Tiếp tục
                        </Button>
                      ) : (
                        <Button
                          key="voucher-confirm-btn"
                          type="button"
                          variant="default"
                          size="sm"
                          onClick={handleOpenConfirmSubmit}
                          disabled={isSubmitting}
                          className="rounded-xl text-xs font-bold h-10 px-5 bg-primary hover:bg-primary-dark text-white min-w-[120px]"
                        >
                          {isSubmitting ? (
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
        title={isEditMode ? "Lưu thay đổi voucher" : "Tạo voucher mới"}
        subject={formData.code.trim().toUpperCase()}
        description={
          isPercent
            ? `Giảm ${formData.discount_value ?? 0}% (tối đa ${fmtVnd(formData.max_discount_amount ?? 0)}) · ${formData.usage_limit ?? 0} lượt dùng`
            : `Giảm ${fmtVnd(formData.discount_value ?? 0)} · ${formData.usage_limit ?? 0} lượt dùng`
        }
        confirmLabel="Xác nhận"
        cancelLabel="Quay lại"
        loading={isSubmitting}
        onConfirm={handleConfirmSave}
        onCancel={() => {
          if (!isSubmitting) setConfirmMode(null);
        }}
      />

      {/* Popup xác nhận hủy bỏ */}
      <ConfirmDialog
        open={confirmMode === "cancel"}
        title="Xác nhận hủy bỏ"
        description="Bạn có chắc muốn hủy bỏ và quay lại trang Quản lý voucher? Các thông tin chưa lưu sẽ không được giữ lại."
        confirmLabel="Hủy bỏ"
        cancelLabel="Ở lại"
        tone="warning"
        onConfirm={() => {
          setConfirmMode(null);
          navigate("/admin/vouchers");
        }}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
}

export default AdminVoucherFormPage;
