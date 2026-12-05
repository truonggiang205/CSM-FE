import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import {
  ArrowLeft,
  Building2,
  MapPin,
  Navigation,
  AlertCircle,
  Loader2,
  ShieldAlert,
  ChevronDown,
  Check,
  Pencil,
} from "lucide-react";
import { branchApi, CreateBranchInput, UpdateBranchInput } from "../../../api/branchApi";
import { useAuthStore } from "../../../store/useAuthStore";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Label } from "../../../components/ui/Label";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { ExpandableText } from "../../../components/ui/ExpandableText";
import { StepProgress } from "../../../components/admin/StepProgress";
import { toast } from "../../../store/useToastStore";
import { FieldError, FormErrorSummary, invalidClass } from "../../../components/ui/FieldError";

type BranchStep = 1 | 2;

const BRANCH_STEPS: readonly { step: BranchStep; title: string }[] = [
  { step: 1, title: "Nhập liệu" },
  { step: 2, title: "Xem lại" },
];

const BRANCH_LIMITS = {
  nameMin: 2,
  nameMax: 120,
  addressMin: 5,
  addressMax: 255,
  phoneMax: 20,
};

const COORD_REGEX = /^-?\d+(\.\d+)?$/;
const PHONE_DIGITS_REGEX = /^(0|\+84)[0-9]{8,10}$/;

interface BranchFormData {
  name: string;
  address: string;
  phone: string;
  latitude: string;
  longitude: string;
  is_active: boolean;
}

type BranchField = "name" | "address" | "phone" | "latitude" | "longitude";
const FIELD_ORDER: BranchField[] = ["name", "address", "phone", "latitude", "longitude"];
const FIELD_LABELS: Record<BranchField, string> = {
  name: "Tên chi nhánh",
  address: "Địa chỉ",
  phone: "Số điện thoại",
  latitude: "Vĩ độ",
  longitude: "Kinh độ",
};

const initialFormData: BranchFormData = {
  name: "",
  address: "",
  phone: "",
  latitude: "",
  longitude: "",
  is_active: true,
};

function validateBranchForm(f: BranchFormData): Partial<Record<BranchField, string>> {
  const e: Partial<Record<BranchField, string>> = {};
  const name = f.name.trim();
  const address = f.address.trim();
  const phone = f.phone.trim();
  const latStr = f.latitude.trim();
  const lngStr = f.longitude.trim();

  if (!name) e.name = "Vui lòng nhập tên chi nhánh.";
  else if (name.length < BRANCH_LIMITS.nameMin) e.name = `Tên chi nhánh tối thiểu ${BRANCH_LIMITS.nameMin} ký tự.`;
  else if (name.length > BRANCH_LIMITS.nameMax) e.name = `Tên chi nhánh tối đa ${BRANCH_LIMITS.nameMax} ký tự.`;

  if (!address) e.address = "Vui lòng nhập địa chỉ chi nhánh.";
  else if (address.length < BRANCH_LIMITS.addressMin)
    e.address = `Địa chỉ chi nhánh tối thiểu ${BRANCH_LIMITS.addressMin} ký tự.`;
  else if (address.length > BRANCH_LIMITS.addressMax)
    e.address = `Địa chỉ chi nhánh tối đa ${BRANCH_LIMITS.addressMax} ký tự.`;

  if (phone) {
    const compact = phone.replace(/[\s.-]/g, "");
    if (phone.length > BRANCH_LIMITS.phoneMax || !PHONE_DIGITS_REGEX.test(compact)) {
      e.phone = "Số điện thoại không hợp lệ (bắt đầu bằng 0 hoặc +84, gồm 9–11 chữ số).";
    }
  }

  if (latStr && !lngStr) {
    e.longitude = "Vui lòng nhập đầy đủ cả kinh độ khi đã nhập vĩ độ.";
  } else if (lngStr && !latStr) {
    e.latitude = "Vui lòng nhập đầy đủ cả vĩ độ khi đã nhập kinh độ.";
  }

  if (latStr) {
    const lat = Number(latStr);
    if (!COORD_REGEX.test(latStr) || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      e.latitude = "Vĩ độ phải là số hợp lệ trong khoảng -90 đến 90.";
    }
  }
  if (lngStr) {
    const lng = Number(lngStr);
    if (!COORD_REGEX.test(lngStr) || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      e.longitude = "Kinh độ phải là số hợp lệ trong khoảng -180 đến 180.";
    }
  }
  return e;
}

export function BranchFormPage() {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const isEditMode = Boolean(id) && location.pathname.endsWith("/edit");
  const isViewMode = Boolean(id) && !isEditMode;
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";

  const [loadingPage, setLoadingPage] = useState(Boolean(id));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<BranchStep>(1);
  const [formData, setFormData] = useState<BranchFormData>(initialFormData);
  const [errors, setErrors] = useState<Partial<Record<BranchField, string>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmMode, setConfirmMode] = useState<"submit" | "cancel" | null>(null);

  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const statusDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!statusDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(e.target as Node)) {
        setStatusDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setStatusDropdownOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [statusDropdownOpen]);

  useEffect(() => {
    if (!id) {
      setLoadingPage(false);
      return;
    }
    let cancelled = false;
    async function loadBranch() {
      setLoadingPage(true);
      setLoadError(null);
      try {
        const list = await branchApi.getAllBranchesAdmin();
        if (cancelled) return;
        const target = (Array.isArray(list) ? list : []).find((b) => b.id === id);
        if (!target) {
          setLoadError("Không tìm thấy chi nhánh cần xem hoặc chỉnh sửa.");
        } else {
          setFormData({
            name: target.name,
            address: target.address || "",
            phone: target.phone || "",
            latitude: target.latitude !== null && target.latitude !== undefined ? String(target.latitude) : "",
            longitude: target.longitude !== null && target.longitude !== undefined ? String(target.longitude) : "",
            is_active: target.is_active !== false,
          });
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.response?.data?.message || err?.message || "Không thể tải thông tin chi nhánh.");
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    }
    loadBranch();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const isDisabled = submitting || isViewMode;

  const update = (patch: Partial<BranchFormData>) => {
    const next = { ...formData, ...patch };
    setFormData(next);
    setServerError(null);
    if (submitted) setErrors(validateBranchForm(next));
  };

  const handleGetLiveLocation = () => {
    if (!navigator.geolocation) {
      setServerError("Trình duyệt không hỗ trợ xác định toạ độ GPS.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        update({
          latitude: pos.coords.latitude.toFixed(7),
          longitude: pos.coords.longitude.toFixed(7),
        });
      },
      (err) => {
        setServerError(`Không thể lấy toạ độ: ${err.message}`);
      },
      { timeout: 10000, enableHighAccuracy: true },
    );
  };

  const handleNextStep = () => {
    setSubmitted(true);
    setServerError(null);
    const found = validateBranchForm(formData);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSubmitted(false);
    setErrors({});
    setCurrentStep(2);
  };

  const handlePrevStep = () => {
    setServerError(null);
    setSubmitted(false);
    setErrors({});
    setCurrentStep(1);
  };

  const handleOpenConfirmSubmit = () => {
    if (isViewMode) return;
    setSubmitted(true);
    setServerError(null);
    const found = validateBranchForm(formData);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setConfirmMode("submit");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewMode) return;
    if (currentStep === 1) {
      handleNextStep();
    }
  };

  const handleConfirmSave = async () => {
    setConfirmMode(null);
    setSubmitting(true);
    const lat = formData.latitude.trim() ? parseFloat(formData.latitude) : null;
    const lng = formData.longitude.trim() ? parseFloat(formData.longitude) : null;

    try {
      if (isEditMode && id) {
        const payload: UpdateBranchInput = {
          name: formData.name.trim(),
          address: formData.address.trim(),
          phone: formData.phone.trim() || undefined,
          latitude: lat,
          longitude: lng,
          is_active: formData.is_active,
        };
        await branchApi.updateBranch(id, payload);
        toast.success(`Đã cập nhật chi nhánh "${formData.name.trim()}" thành công!`);
        navigate("/admin/branches", { replace: true });
      } else {
        const payload: CreateBranchInput = {
          name: formData.name.trim(),
          address: formData.address.trim(),
          phone: formData.phone.trim() || undefined,
          latitude: lat,
          longitude: lng,
          is_active: formData.is_active,
        };
        await branchApi.createBranch(payload);
        toast.success(`Đã thêm chi nhánh "${formData.name.trim()}" thành công!`);
        navigate("/admin/branches", { replace: true });
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Có lỗi xảy ra khi lưu chi nhánh.";
      const text = Array.isArray(msg) ? msg.join(", ") : msg;
      setServerError(text);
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
            Khu vực Quản lý chi nhánh chỉ dành cho vai trò <b className="text-foreground">Quản trị viên (ADMIN)</b>.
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

  const hasCoords = Boolean(formData.latitude.trim() && formData.longitude.trim());

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/admin/branches")}
              aria-label="Quay lại Quản lý chi nhánh"
              title="Quay lại Quản lý chi nhánh"
              className="w-10 h-10 rounded-2xl bg-surface hover:bg-surface-soft border border-border flex items-center justify-center text-foreground transition-colors cursor-pointer shrink-0 shadow-2xs"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              {isViewMode ? "Chi Tiết Chi Nhánh" : isEditMode ? "Chỉnh Sửa Chi Nhánh" : "Thêm Chi Nhánh Mới"}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted">
            {isViewMode
              ? "Xem thông tin cửa hàng, liên hệ và toạ độ GPS."
              : isEditMode
                ? "Cập nhật thông tin cửa hàng và trạng thái hoạt động."
                : "Thêm cửa hàng mới vào hệ thống chi nhánh CSM."}
          </p>
        </div>

        {isViewMode && id && !loadingPage && !loadError && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(`/admin/branches/${id}/edit`)}
            className="rounded-xl text-xs font-semibold h-9 px-4 flex items-center gap-1.5 self-start sm:self-center"
          >
            <Pencil className="w-3.5 h-3.5" />
            Chỉnh sửa
          </Button>
        )}
      </div>

      {!isViewMode && !loadError && (
        <StepProgress
          steps={BRANCH_STEPS}
          currentStep={currentStep}
          className="max-w-lg"
          onStepClick={(step) => {
            setServerError(null);
            setSubmitted(false);
            setErrors({});
            setCurrentStep(step);
          }}
        />
      )}

      {loadError ? (
        <Card className="p-8 rounded-3xl border border-danger/30 bg-danger-pastel/20 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-danger mx-auto" />
          <p className="text-sm font-semibold text-danger-dark">{loadError}</p>
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/branches")} className="rounded-xl text-xs">
            Quay lại danh sách chi nhánh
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
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                {serverError && (
                  <div className="p-3.5 rounded-2xl bg-danger-pastel border border-danger/25 text-danger-dark text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{serverError}</span>
                  </div>
                )}

                {submitted && <FormErrorSummary errors={errors} order={FIELD_ORDER} labels={FIELD_LABELS} />}

                {(isViewMode || currentStep === 1) && (
                  <div className="space-y-5">
                    <div className="space-y-1.5" data-field="name">
                      <Label htmlFor="branchName" className="text-xs font-bold text-foreground">
                        Tên chi nhánh *
                      </Label>
                      <Input
                        id="branchName"
                        disabled={isDisabled}
                        value={formData.name}
                        onChange={(e) => update({ name: e.target.value })}
                        placeholder="VD: CSM Quận 1 - Nguyễn Huệ"
                        className={`rounded-xl h-9 text-xs ${invalidClass(errors.name)}`}
                      />
                      <FieldError message={errors.name} />
                    </div>

                    <div className="space-y-1.5" data-field="address">
                      <Label htmlFor="branchAddress" className="text-xs font-bold text-foreground">
                        Địa chỉ *
                      </Label>
                      <Input
                        id="branchAddress"
                        disabled={isDisabled}
                        value={formData.address}
                        onChange={(e) => update({ address: e.target.value })}
                        placeholder="VD: 123 Nguyễn Huệ, P. Bến Nghé, Q.1, TP.HCM"
                        className={`rounded-xl h-9 text-xs ${invalidClass(errors.address)}`}
                      />
                      <FieldError message={errors.address} />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="phone">
                        <Label htmlFor="branchPhone" className="text-xs font-bold text-foreground">
                          Số điện thoại
                        </Label>
                        <Input
                          id="branchPhone"
                          disabled={isDisabled}
                          value={formData.phone}
                          onChange={(e) => update({ phone: e.target.value })}
                          placeholder="VD: 028 3822 1234"
                          className={`rounded-xl h-9 text-xs ${invalidClass(errors.phone)}`}
                        />
                        <FieldError message={errors.phone} />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="text-xs font-bold text-foreground">Trạng thái</Label>
                        <div ref={statusDropdownRef} className="relative">
                          <button
                            type="button"
                            disabled={isDisabled}
                            aria-haspopup="listbox"
                            aria-expanded={statusDropdownOpen}
                            onClick={() => setStatusDropdownOpen((v) => !v)}
                            className="w-full h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-soft text-xs font-medium text-foreground flex items-center justify-between gap-2 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            <span>{formData.is_active ? "Đang hoạt động" : "Tạm ngưng"}</span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform ${
                                statusDropdownOpen ? "rotate-180" : ""
                              }`}
                            />
                          </button>

                          {statusDropdownOpen && (
                            <ul
                              role="listbox"
                              className="absolute left-0 z-40 mt-1 w-full rounded-xl border border-border bg-surface shadow-modal py-1 overflow-hidden"
                            >
                              {[
                                { active: true, label: "Đang hoạt động" },
                                { active: false, label: "Tạm ngưng" },
                              ].map((opt) => {
                                const isSelected = formData.is_active === opt.active;
                                return (
                                  <li
                                    key={opt.label}
                                    role="option"
                                    aria-selected={isSelected}
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      update({ is_active: opt.active });
                                      setStatusDropdownOpen(false);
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
                      </div>
                    </div>

                    {/* Tọa độ GPS */}
                    <div className="space-y-3 p-4 rounded-2xl bg-surface-soft/60 border border-border">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-primary" /> Toạ độ GPS (tuỳ chọn)
                        </Label>
                        {!isViewMode && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isDisabled}
                            onClick={handleGetLiveLocation}
                            className="rounded-xl text-xs h-8 gap-1.5"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            Lấy vị trí hiện tại
                          </Button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5" data-field="latitude">
                          <Label htmlFor="branchLat" className="text-xs font-bold text-foreground">
                            Vĩ độ (Latitude)
                          </Label>
                          <Input
                            id="branchLat"
                            disabled={isDisabled}
                            value={formData.latitude}
                            onChange={(e) => update({ latitude: e.target.value })}
                            placeholder="VD: 10.776889"
                            className={`rounded-xl h-9 text-xs font-mono ${invalidClass(errors.latitude)}`}
                          />
                          <FieldError message={errors.latitude} />
                        </div>

                        <div className="space-y-1.5" data-field="longitude">
                          <Label htmlFor="branchLng" className="text-xs font-bold text-foreground">
                            Kinh độ (Longitude)
                          </Label>
                          <Input
                            id="branchLng"
                            disabled={isDisabled}
                            value={formData.longitude}
                            onChange={(e) => update({ longitude: e.target.value })}
                            placeholder="VD: 106.700806"
                            className={`rounded-xl h-9 text-xs font-mono ${invalidClass(errors.longitude)}`}
                          />
                          <FieldError message={errors.longitude} />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Bước 2: Xem lại */}
                {!isViewMode && currentStep === 2 && (
                  <div className="space-y-4">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-primary" />
                      <span>Xem lại thông tin chi nhánh</span>
                    </div>

                    <div className="rounded-2xl border border-border overflow-hidden">
                      <table className="w-full table-fixed text-xs text-left">
                        <tbody className="divide-y divide-border/70">
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted w-36 sm:w-44 align-top">Tên chi nhánh</th>
                            <td className="px-4 py-3 font-semibold text-foreground break-words [overflow-wrap:anywhere]">
                              <ExpandableText text={formData.name.trim()} maxChars={80} />
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted align-top">Địa chỉ</th>
                            <td className="px-4 py-3 text-foreground break-words [overflow-wrap:anywhere]">
                              <ExpandableText text={formData.address.trim()} maxChars={140} />
                            </td>
                          </tr>
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted">Số điện thoại</th>
                            <td className="px-4 py-3 text-foreground">
                              {formData.phone.trim() || "Không có"}
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted">Trạng thái</th>
                            <td className="px-4 py-3 font-semibold text-foreground">
                              {formData.is_active ? "Đang hoạt động" : "Tạm ngưng"}
                            </td>
                          </tr>
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted align-top">Toạ độ GPS</th>
                            <td className="px-4 py-3 text-xs text-foreground tabular-nums">
                              {hasCoords ? (
                                <div className="flex flex-col space-y-1">
                                  <span>
                                    Vĩ độ: <strong className="font-semibold text-foreground">{formData.latitude.trim()}</strong>
                                  </span>
                                  <span>
                                    Kinh độ: <strong className="font-semibold text-foreground">{formData.longitude.trim()}</strong>
                                  </span>
                                </div>
                              ) : (
                                "Chưa thiết lập"
                              )}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {!isViewMode && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
                    <div>
                      {currentStep === 2 && (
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

                      {currentStep === 1 ? (
                        <Button
                          key="branch-next-btn"
                          type="button"
                          variant="default"
                          size="sm"
                          onClick={handleNextStep}
                          disabled={submitting}
                          className="rounded-xl text-xs font-bold h-10 px-5 bg-primary hover:bg-primary-dark text-white"
                        >
                          Tiếp tục
                        </Button>
                      ) : (
                        <Button
                          key="branch-confirm-btn"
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

      <ConfirmDialog
        open={confirmMode === "submit"}
        title={isEditMode ? "Lưu thay đổi chi nhánh" : "Thêm chi nhánh mới"}
        subject={formData.name.trim()}
        description={formData.address.trim()}
        confirmLabel="Xác nhận"
        cancelLabel="Quay lại"
        loading={submitting}
        onConfirm={handleConfirmSave}
        onCancel={() => {
          if (!submitting) setConfirmMode(null);
        }}
      />

      <ConfirmDialog
        open={confirmMode === "cancel"}
        title="Xác nhận hủy bỏ"
        description="Bạn có chắc muốn hủy bỏ và quay lại trang Quản lý chi nhánh? Các thông tin chưa lưu sẽ không được giữ lại."
        confirmLabel="Hủy bỏ"
        cancelLabel="Ở lại"
        tone="warning"
        onConfirm={() => {
          setConfirmMode(null);
          navigate("/admin/branches");
        }}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
}

export default BranchFormPage;
