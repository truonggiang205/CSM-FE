import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import {
  ArrowLeft,
  Upload,
  Image as ImageIcon,
  AlertCircle,
  Loader2,
  X,
  ShieldAlert,
  ChevronDown,
  Check,
  Pencil,
  Lock,
  Package,
} from "lucide-react";
import { productApi } from "../../../api/productApi";
import { Category, ProductDetails } from "../../../types/product";
import { useAuthStore } from "../../../store/useAuthStore";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Label } from "../../../components/ui/Label";
import { Skeleton } from "../../../components/ui/Skeleton";
import { NumberInput } from "../../../components/ui/NumberInput";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { ExpandableText } from "../../../components/ui/ExpandableText";
import { ProductSearchSelect } from "../../../components/ui/ProductSearchSelect";
import { FieldError, FormErrorSummary, invalidClass } from "../../../components/ui/FieldError";
import { StepProgress } from "../../../components/admin/StepProgress";
import { toast } from "../../../store/useToastStore";

type ProductStep = 1 | 2;

const PRODUCT_STEPS: readonly { step: ProductStep; title: string }[] = [
  { step: 1, title: "Nhập liệu" },
  { step: 2, title: "Xem lại" },
];

function generateProductSku(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `SKU-${suffix}`;
}

interface ProductFormData {
  name: string;
  sku: string;
  base_price: number | null;
  category_id: string;
  description: string;
  image_url: string;
  is_active: boolean;
  details: ProductDetails;
}

const DETAIL_TEXT_FIELDS: { key: keyof ProductDetails; label: string; max: number; placeholder: string }[] = [
  { key: "origin", label: "Xuất xứ", max: 100, placeholder: "Việt Nam" },
  { key: "brand", label: "Thương hiệu", max: 100, placeholder: "Vinamilk" },
  { key: "manufacturer", label: "Nhà sản xuất", max: 200, placeholder: "Công ty CP Sữa Việt Nam" },
  { key: "certification", label: "Chứng nhận", max: 200, placeholder: "ISO 22000" },
];
const DETAIL_LIST_FIELDS: { key: keyof ProductDetails; label: string }[] = [
  { key: "ingredients", label: "Thành phần" },
  { key: "storage", label: "Hướng dẫn bảo quản" },
  { key: "usage", label: "Hướng dẫn sử dụng" },
  { key: "warnings", label: "Lưu ý" },
];
const DETAIL_NUTRITION_FIELDS: { key: keyof ProductDetails; label: string; max: number; placeholder: string }[] = [
  { key: "servingSize", label: "Khẩu phần", max: 50, placeholder: "1 hộp 180ml" },
  { key: "calories", label: "Năng lượng", max: 30, placeholder: "120 kcal" },
  { key: "protein", label: "Chất đạm", max: 30, placeholder: "5 g" },
  { key: "carbs", label: "Carbohydrate", max: 30, placeholder: "18 g" },
  { key: "fat", label: "Chất béo", max: 30, placeholder: "3 g" },
  { key: "sodium", label: "Natri", max: 30, placeholder: "80 mg" },
  { key: "sugar", label: "Đường", max: 30, placeholder: "12 g" },
];

const PRODUCT_LIMITS = {
  nameMin: 2,
  nameMax: 150,
  descriptionMax: 1000,
  priceMin: 1000,
  priceMax: 100_000_000,
  imageUrlMax: 500,
};

type ProductField = "name" | "sku" | "base_price" | "category_id" | "description" | "image";
const PRODUCT_FIELD_ORDER: ProductField[] = ["name", "sku", "base_price", "category_id", "description", "image"];
const PRODUCT_FIELD_LABELS: Record<ProductField, string> = {
  name: "Tên sản phẩm",
  sku: "Mã sản phẩm",
  base_price: "Giá niêm yết",
  category_id: "Danh mục",
  description: "Mô tả",
  image: "Hình ảnh",
};

const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024; // 2MB
const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

const fmtVnd = (n: number) => new Intl.NumberFormat("vi-VN").format(n) + "đ";

function resolveImageUrl(url?: string): string | null {
  if (!url) return null;
  if (url.startsWith("/uploads/")) {
    const rawApiUrl = import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";
    const origin = rawApiUrl.replace(/\/api\/v1\/?$/, "");
    return `${origin}${url}`;
  }
  return url;
}

function validateProductForm(
  f: ProductFormData,
  categoryIds: Set<string>,
  opts: { selectedImageFile: File | null; existingImageUrl: string | null },
): Partial<Record<ProductField, string>> {
  const e: Partial<Record<ProductField, string>> = {};
  const L = PRODUCT_LIMITS;
  const name = f.name.trim();
  if (!name) e.name = "Vui lòng nhập tên sản phẩm.";
  else if (name.length < L.nameMin) e.name = `Tên sản phẩm tối thiểu ${L.nameMin} ký tự.`;
  else if (name.length > L.nameMax) e.name = `Tên sản phẩm tối đa ${L.nameMax} ký tự.`;

  const sku = f.sku.trim();
  if (sku && !/^[A-Z0-9-]{3,40}$/.test(sku)) {
    e.sku = "Mã sản phẩm chỉ gồm chữ in hoa, số, dấu gạch ngang (3–40 ký tự).";
  }

  if (f.base_price === null) e.base_price = "Vui lòng nhập giá niêm yết.";
  else if (f.base_price < L.priceMin) e.base_price = `Giá niêm yết phải từ ${fmtVnd(L.priceMin)} trở lên.`;
  else if (f.base_price > L.priceMax) e.base_price = `Giá niêm yết không vượt quá ${fmtVnd(L.priceMax)}.`;

  if (!f.category_id) e.category_id = "Vui lòng chọn danh mục trong danh sách.";
  else if (!categoryIds.has(f.category_id)) e.category_id = "Danh mục không hợp lệ, vui lòng chọn lại trong danh sách.";

  if (!f.description.trim()) {
    e.description = "Vui lòng nhập mô tả sản phẩm.";
  } else if (f.description.length > L.descriptionMax) {
    e.description = `Mô tả tối đa ${L.descriptionMax} ký tự.`;
  }

  const url = f.image_url.trim();
  if (opts.selectedImageFile && opts.selectedImageFile.size > MAX_IMAGE_SIZE_BYTES) {
    const sizeMB = (opts.selectedImageFile.size / (1024 * 1024)).toFixed(2);
    e.image = `Dung lượng ảnh vượt quá 2MB (tệp hiện tại: ${sizeMB}MB). Vui lòng chọn ảnh nhỏ hơn.`;
  } else if (url) {
    if (url.length > L.imageUrlMax) e.image = `URL hình ảnh tối đa ${L.imageUrlMax} ký tự.`;
    else if (!/^https?:\/\/\S+$/i.test(url) && !url.startsWith("/uploads/")) {
      e.image = "URL hình ảnh phải bắt đầu bằng http:// hoặc https://.";
    }
  } else if (!opts.selectedImageFile && !opts.existingImageUrl) {
    e.image = "Vui lòng tải lên hình ảnh sản phẩm (≤ 2MB) hoặc nhập URL hình ảnh.";
  }
  return e;
}

export function AdminProductFormPage() {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const isEditMode = Boolean(id) && location.pathname.endsWith("/edit");
  const isViewMode = Boolean(id) && !isEditMode;
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";

  const [categories, setCategories] = useState<Category[]>([]);
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<ProductStep>(1);

  const [formData, setFormData] = useState<ProductFormData>(() => ({
    name: "",
    sku: id ? "" : generateProductSku(),
    base_price: null,
    category_id: "",
    description: "",
    image_url: "",
    is_active: true,
    details: {},
  }));

  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ProductField, string>>>({});
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [confirmMode, setConfirmMode] = useState<"submit" | "cancel" | null>(null);

  // Upload ảnh & preview
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Dropdown trạng thái tùy biến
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

  // Tải danh mục (và thông tin sản phẩm nếu đang chỉnh sửa)
  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      setLoadingPage(true);
      setLoadError(null);
      try {
        const fetchedCategories = await productApi.getCategories();
        if (cancelled) return;
        setCategories(fetchedCategories || []);

        if (id) {
          const allProducts = await productApi.getProducts({ all: true, includeInactive: true });
          if (cancelled) return;
          const target = (allProducts || []).find((p) => p.id === id);
          if (!target) {
            setLoadError("Không tìm thấy sản phẩm cần chỉnh sửa.");
          } else {
            const firstImg = target.images?.[0];
            setFormData({
              name: target.name,
              sku: target.sku || `SKU-${target.id.slice(0, 6)}`,
              base_price: target.price,
              category_id: target.category?.id || "",
              description: target.description || "",
              image_url: firstImg && !firstImg.startsWith("/uploads/") ? firstImg : "",
              is_active: target.isActive !== false,
              details: { ...(target.details || {}) },
            });
            const resolved = resolveImageUrl(firstImg);
            setExistingImageUrl(resolved);
            setImagePreviewUrl(resolved);
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.response?.data?.message || err?.message || "Không thể tải dữ liệu sản phẩm.");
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

  // Dọn dẹp object URL preview khi unmount hoặc đổi file
  useEffect(() => {
    return () => {
      if (imagePreviewUrl && imagePreviewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const categoryIds = useMemo(() => new Set(categories.map((c) => c.id)), [categories]);
  const selectedCategoryName = useMemo(
    () => categories.find((c) => c.id === formData.category_id)?.name || "",
    [categories, formData.category_id]
  );

  const updateForm = (patch: Partial<ProductFormData>) => {
    const next = { ...formData, ...patch };
    setFormData(next);
    setFormError(null);
    if (formSubmitted) {
      setFieldErrors((prev) => {
        const v = validateProductForm(next, categoryIds, { selectedImageFile, existingImageUrl });
        if (!v.image && prev.image && !("image_url" in patch)) v.image = prev.image;
        return v;
      });
    }
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
      setSelectedImageFile(null);
      if (imagePreviewUrl && imagePreviewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
      setImagePreviewUrl(existingImageUrl);
      setFieldErrors((prev) => ({
        ...prev,
        image: `Dung lượng ảnh vượt quá 2MB (tệp hiện tại: ${sizeMB}MB). Vui lòng chọn ảnh ≤ 2MB.`,
      }));
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
    const mime = (file.type || "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext) || !ALLOWED_MIME_TYPES.includes(mime)) {
      setSelectedImageFile(null);
      setFieldErrors((prev) => ({ ...prev, image: "Chỉ chấp nhận tệp hình ảnh định dạng JPG, PNG hoặc WEBP." }));
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setFieldErrors((prev) => ({ ...prev, image: undefined }));
    setSelectedImageFile(file);
    if (imagePreviewUrl && imagePreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleClearSelectedImage = () => {
    setSelectedImageFile(null);
    if (imagePreviewUrl && imagePreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    setImagePreviewUrl(existingImageUrl);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const validateStep1 = () => {
    setFormError(null);
    setFormSubmitted(true);
    const found = validateProductForm(formData, categoryIds, { selectedImageFile, existingImageUrl });
    if (!found.image && fieldErrors.image && !selectedImageFile && !formData.image_url.trim()) {
      found.image = fieldErrors.image;
    }
    setFieldErrors(found);
    return !Object.values(found).some(Boolean);
  };

  const handleNextStep = () => {
    if (validateStep1()) {
      setCurrentStep(2);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewMode) return;
    if (currentStep === 1) {
      handleNextStep();
    }
  };

  const handleOpenConfirmSubmit = () => {
    if (!validateStep1()) {
      setCurrentStep(1);
      return;
    }
    setConfirmMode("submit");
  };

  const handleConfirmSave = async () => {
    setConfirmMode(null);
    setFormLoading(true);
    try {
      let savedName = formData.name.trim();
      let toastMessage = "";
      let toastType: "success" | "error" = "success";

      if (isEditMode && id) {
        const savedProduct = await productApi.updateProduct(id, {
          name: formData.name.trim(),
          base_price: Number(formData.base_price),
          is_active: formData.is_active,
          category_id: formData.category_id || undefined,
          description: formData.description.trim() || undefined,
          image_url: formData.image_url.trim() || undefined,
          details: formData.details,
        });
        savedName = savedProduct.name || savedName;

        if (selectedImageFile) {
          try {
            await productApi.uploadProductImage(id, selectedImageFile);
          } catch (uploadErr: any) {
            const msg = uploadErr?.response?.data?.message || uploadErr?.message || "Tải ảnh sản phẩm thất bại";
            toastMessage = `Cập nhật thông tin thành công, nhưng tải ảnh lỗi: ${msg}`;
            toastType = "error";
          }
        }
        if (!toastMessage) {
          toastMessage = `Đã cập nhật sản phẩm "${savedName}" thành công!`;
        }
      } else {
        const savedProduct = await productApi.createProduct({
          name: formData.name.trim(),
          sku: formData.sku.trim() || undefined,
          base_price: Number(formData.base_price),
          is_active: formData.is_active,
          category_id: formData.category_id || undefined,
          description: formData.description.trim() || undefined,
          image_url: formData.image_url.trim() || undefined,
          details: formData.details,
        });
        savedName = savedProduct.name || savedName;

        if (selectedImageFile && savedProduct.id) {
          try {
            await productApi.uploadProductImage(savedProduct.id, selectedImageFile);
          } catch (uploadErr: any) {
            const msg = uploadErr?.response?.data?.message || uploadErr?.message || "Tải ảnh sản phẩm thất bại";
            toastMessage = `Tạo sản phẩm thành công, nhưng tải ảnh lỗi: ${msg}`;
            toastType = "error";
          }
        }
        if (!toastMessage) {
          toastMessage = `Đã tạo sản phẩm mới "${savedName}" thành công!`;
        }
      }

      if (toastType === "error") toast.error(toastMessage);
      else toast.success(toastMessage);

      navigate("/admin/products", { replace: true });
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        "Có lỗi xảy ra khi lưu thông tin sản phẩm trên máy chủ";
      const text = Array.isArray(errMsg) ? errMsg.join(", ") : errMsg;
      setFormError(text);
      toast.error(text);
    } finally {
      setFormLoading(false);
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
            Khu vực Quản lý sản phẩm chỉ dành cho vai trò <b className="text-foreground">Quản trị viên (ADMIN)</b>.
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

  const effectivePreviewImg =
    imagePreviewUrl || (formData.image_url.trim() ? resolveImageUrl(formData.image_url.trim()) : null);
  const isDisabled = formLoading || isViewMode;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/admin/products")}
              aria-label="Quay lại Quản lý sản phẩm"
              title="Quay lại Quản lý sản phẩm"
              className="w-10 h-10 rounded-2xl bg-surface hover:bg-surface-soft border border-border flex items-center justify-center text-foreground transition-colors cursor-pointer shrink-0 shadow-2xs"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              {isViewMode ? "Chi Tiết Sản Phẩm" : isEditMode ? "Chỉnh Sửa Sản Phẩm" : "Thêm Sản Phẩm Mới"}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted">
            {isViewMode
              ? "Xem thông tin chi tiết sản phẩm trong danh mục cửa hàng."
              : isEditMode
                ? "Cập nhật thông tin sản phẩm trong danh mục cửa hàng."
                : "Thêm sản phẩm mới vào danh mục cửa hàng."}
          </p>
        </div>

        {isViewMode && id && !loadingPage && !loadError && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(`/admin/products/${id}/edit`)}
            className="rounded-xl text-xs font-semibold h-9 px-4 flex items-center gap-1.5 self-start sm:self-center"
          >
            <Pencil className="w-3.5 h-3.5" />
            Chỉnh sửa
          </Button>
        )}
      </div>

      {!isViewMode && !loadError && (
        <StepProgress
          steps={PRODUCT_STEPS}
          currentStep={currentStep}
          onStepClick={(step) => {
            setFormError(null);
            setCurrentStep(step);
          }}
        />
      )}

      {loadError ? (
        <Card className="p-8 rounded-3xl border border-danger/30 bg-danger-pastel/20 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-danger mx-auto" />
          <p className="text-sm font-semibold text-danger-dark">{loadError}</p>
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/products")} className="rounded-xl text-xs">
            Quay lại danh sách sản phẩm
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
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-28 w-full rounded-2xl" />
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                {formError && (
                  <div className="p-3.5 bg-danger-pastel border border-danger/30 rounded-2xl flex items-center gap-2.5 text-xs text-danger-dark">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {formSubmitted && (
                  <FormErrorSummary errors={fieldErrors} order={PRODUCT_FIELD_ORDER} labels={PRODUCT_FIELD_LABELS} />
                )}

                {/* Bước 1: Nhập liệu (hoặc toàn bộ ở chế độ Xem chi tiết) */}
                {(isViewMode || currentStep === 1) && (
                  <div className="space-y-5">
                    {/* Tên sản phẩm */}
                    <div className="space-y-1.5" data-field="name">
                      <Label htmlFor="productName" className="text-xs font-bold text-foreground">
                        Tên sản phẩm *
                      </Label>
                      <Input
                        id="productName"
                        placeholder="Ví dụ: Trà Sữa Trân Châu CSM"
                        value={formData.name}
                        onChange={(e) => updateForm({ name: e.target.value })}
                        disabled={isDisabled}
                        aria-invalid={!!fieldErrors.name || undefined}
                        className={`rounded-xl h-9 text-xs font-medium ${invalidClass(fieldErrors.name)}`}
                      />
                      <div className="flex justify-between gap-2">
                        <FieldError message={fieldErrors.name} />
                        <span className="text-[10px] text-muted ml-auto mt-1">
                          {formData.name.length}/{PRODUCT_LIMITS.nameMax}
                        </span>
                      </div>
                    </div>

                    {/* Mã sản phẩm & Giá niêm yết */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="sku">
                        <Label htmlFor="sku" className="text-xs font-bold text-foreground">
                          Mã sản phẩm
                        </Label>
                        <div className="relative">
                          <Input
                            id="sku"
                            readOnly
                            disabled
                            value={formData.sku}
                            aria-invalid={!!fieldErrors.sku || undefined}
                            className={`rounded-xl h-9 text-xs font-mono pr-8 bg-surface-soft text-muted cursor-not-allowed ${invalidClass(fieldErrors.sku)}`}
                          />
                          <Lock className="w-3.5 h-3.5 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                        <FieldError message={fieldErrors.sku} />
                      </div>

                      <div className="space-y-1.5" data-field="base_price">
                        <Label htmlFor="base_price" className="text-xs font-bold text-foreground">
                          Giá niêm yết *
                        </Label>
                        <NumberInput
                          id="base_price"
                          value={formData.base_price}
                          onValueChange={(v) => updateForm({ base_price: v })}
                          thousandSeparator
                          suffix="đ"
                          placeholder=""
                          disabled={isDisabled}
                          invalid={!!fieldErrors.base_price}
                          className="rounded-xl h-9 text-xs font-mono"
                        />
                        <FieldError message={fieldErrors.base_price} />
                      </div>
                    </div>

                    {/* Danh mục & Trạng thái */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="category_id">
                        <Label className="text-xs font-bold text-foreground">Danh mục sản phẩm *</Label>
                        <ProductSearchSelect
                          options={categories.map((c) => ({ id: c.id, name: c.name }))}
                          value={formData.category_id}
                          onChange={(opt) => updateForm({ category_id: opt?.id || "" })}
                          emptyLabel="Gõ tên danh mục để tìm..."
                          placeholder="Gõ tên danh mục để tìm..."
                          notFoundLabel="Không tìm thấy danh mục phù hợp"
                          disabled={isDisabled}
                          invalid={!!fieldErrors.category_id}
                        />
                        <FieldError message={fieldErrors.category_id} />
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
                            className="w-full h-9 px-2.5 rounded-xl border border-border bg-surface hover:bg-surface-soft text-xs font-medium text-foreground flex items-center justify-between gap-2 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            <span>{formData.is_active ? "Đang bán" : "Tạm ngưng"}</span>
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
                                { active: true, label: "Đang bán" },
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
                                      updateForm({ is_active: opt.active });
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

                    {/* Mô tả */}
                    <div className="space-y-1.5" data-field="description">
                      <Label htmlFor="description" className="text-xs font-bold text-foreground">
                        Mô tả sản phẩm *
                      </Label>
                      <textarea
                        id="description"
                        rows={4}
                        placeholder="Nhập thông tin mô tả chi tiết sản phẩm..."
                        value={formData.description}
                        onChange={(e) => updateForm({ description: e.target.value })}
                        disabled={isDisabled}
                        className={`w-full px-3 py-2.5 rounded-xl bg-surface border border-border text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary/25 resize-none disabled:opacity-60 disabled:cursor-not-allowed ${invalidClass(fieldErrors.description)}`}
                      />
                      <div className="flex justify-between gap-2">
                        <FieldError message={fieldErrors.description} />
                        <span className="text-[10px] text-muted ml-auto mt-1">
                          {formData.description.length}/{PRODUCT_LIMITS.descriptionMax}
                        </span>
                      </div>
                    </div>

                    {/* Thông tin chi tiết cho sản phẩm */}
                    <details
                      className="group rounded-2xl border border-border bg-surface-soft/40"
                      open={isViewMode || Object.keys(formData.details).some((k) => formData.details[k as keyof ProductDetails])}
                    >
                      <summary className="cursor-pointer select-none px-4 py-3 text-xs font-bold text-foreground">
                        Thông tin chi tiết cho sản phẩm
                      </summary>
                      <div className="px-4 pb-4 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {DETAIL_TEXT_FIELDS.map((f) => (
                            <div key={f.key} className="space-y-1">
                              <Label htmlFor={`detail-${f.key}`} className="text-xs">{f.label}</Label>
                              <Input
                                id={`detail-${f.key}`}
                                placeholder={f.placeholder}
                                value={formData.details[f.key] || ""}
                                onChange={(e) => updateForm({ details: { ...formData.details, [f.key]: e.target.value } })}
                                disabled={isDisabled}
                                className="rounded-xl h-9 text-xs"
                              />
                            </div>
                          ))}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {DETAIL_LIST_FIELDS.map((f) => (
                            <div key={f.key} className="space-y-1">
                              <Label htmlFor={`detail-${f.key}`} className="text-xs">{f.label}</Label>
                              <textarea
                                id={`detail-${f.key}`}
                                rows={3}
                                value={formData.details[f.key] || ""}
                                onChange={(e) => updateForm({ details: { ...formData.details, [f.key]: e.target.value } })}
                                disabled={isDisabled}
                                className="w-full px-3 py-2 rounded-xl bg-surface border border-border text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary/25 resize-y disabled:opacity-60 disabled:cursor-not-allowed"
                              />
                            </div>
                          ))}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-foreground mb-1.5">Giá trị dinh dưỡng</p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            {DETAIL_NUTRITION_FIELDS.map((f) => (
                              <div key={f.key} className="space-y-1">
                                <Label htmlFor={`detail-${f.key}`} className="text-[11px] text-muted">{f.label}</Label>
                                <Input
                                  id={`detail-${f.key}`}
                                  placeholder={f.placeholder}
                                  value={formData.details[f.key] || ""}
                                  onChange={(e) => updateForm({ details: { ...formData.details, [f.key]: e.target.value } })}
                                  disabled={isDisabled}
                                  className="rounded-xl h-9 text-xs"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </details>

                    {/* Hình ảnh */}
                    <div
                      data-field="image"
                      className={`space-y-2.5 p-4 rounded-2xl bg-surface-soft/60 border ${
                        fieldErrors.image ? "border-danger ring-1 ring-danger/30" : "border-border"
                      }`}
                    >
                      <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-primary" /> Hình ảnh sản phẩm *
                      </Label>

                      {isViewMode ? (
                        <div className="space-y-2.5">
                          {effectivePreviewImg ? (
                            <div className="w-44 h-44 rounded-2xl border border-border bg-surface overflow-hidden flex items-center justify-center">
                              <img
                                src={effectivePreviewImg}
                                alt={formData.name || "Hình ảnh sản phẩm"}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          ) : (
                            <p className="text-xs text-muted">Chưa có hình ảnh</p>
                          )}
                          {formData.image_url && (
                            <Input
                              id="imageUrl"
                              value={formData.image_url}
                              disabled
                              className="rounded-xl text-xs h-9"
                            />
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-border bg-surface hover:bg-border/40 cursor-pointer text-xs font-semibold text-foreground transition-all">
                              <Upload className="w-4 h-4 text-primary" />
                              <span>Chọn tệp ảnh (.jpg, .png, .webp &le; 2MB)</span>
                              <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/png, image/jpeg, image/webp"
                                className="hidden"
                                disabled={formLoading}
                                onChange={handleImageFileChange}
                              />
                            </label>

                            {selectedImageFile && (
                              <div className="flex items-center gap-1.5 text-xs text-primary font-medium">
                                <span className="truncate max-w-[200px]">
                                  {selectedImageFile.name} ({(selectedImageFile.size / 1024).toFixed(0)} KB)
                                </span>
                                <button
                                  type="button"
                                  onClick={handleClearSelectedImage}
                                  className="p-0.5 rounded hover:bg-surface text-muted hover:text-foreground"
                                  aria-label="Gỡ tệp ảnh"
                                  title="Gỡ tệp ảnh"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>

                          <p className="text-[11px] text-muted">Hoặc nhập URL hình ảnh bên ngoài (nếu không tải tệp):</p>
                          <Input
                            id="imageUrl"
                            placeholder="https://... URL hình ảnh"
                            value={formData.image_url}
                            onChange={(e) => updateForm({ image_url: e.target.value })}
                            disabled={formLoading}
                            className="rounded-xl text-xs h-9"
                          />
                          <FieldError message={fieldErrors.image} />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Bước 2: Xem lại */}
                {!isViewMode && currentStep === 2 && (
                  <div className="space-y-4">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-primary" />
                      <span>Xem lại thông tin sản phẩm</span>
                    </div>

                    <div className="rounded-2xl border border-border overflow-hidden">
                      <table className="w-full table-fixed text-xs text-left">
                        <tbody className="divide-y divide-border/70">
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted w-36 sm:w-44 align-top">Hình ảnh</th>
                            <td className="px-4 py-3">
                              {effectivePreviewImg ? (
                                <div className="w-24 h-24 rounded-xl border border-border bg-surface overflow-hidden">
                                  <img
                                    src={effectivePreviewImg}
                                    alt={formData.name || "Hình ảnh sản phẩm"}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              ) : (
                                <span className="text-muted">Chưa có hình ảnh</span>
                              )}
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted align-top">Tên sản phẩm</th>
                            <td className="px-4 py-3 font-semibold text-foreground break-words [overflow-wrap:anywhere]">
                              <ExpandableText text={formData.name.trim()} maxChars={80} />
                            </td>
                          </tr>
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted">Mã sản phẩm</th>
                            <td className="px-4 py-3 font-mono font-semibold text-foreground break-words [overflow-wrap:anywhere]">
                              {formData.sku}
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted">Danh mục</th>
                            <td className="px-4 py-3 font-semibold text-foreground">{selectedCategoryName || "—"}</td>
                          </tr>
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted">Giá niêm yết</th>
                            <td className="px-4 py-3 font-semibold text-foreground tabular-nums">
                              {formData.base_price !== null ? fmtVnd(formData.base_price) : "—"}
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted">Trạng thái</th>
                            <td className="px-4 py-3 font-semibold text-foreground">
                              {formData.is_active ? "Đang bán" : "Tạm ngưng"}
                            </td>
                          </tr>
                          {formData.description.trim() && (
                            <tr className="bg-surface-soft/50">
                              <th className="px-4 py-3 font-semibold text-muted align-top">Mô tả sản phẩm</th>
                              <td className="px-4 py-3 text-foreground break-words [overflow-wrap:anywhere]">
                                <ExpandableText text={formData.description.trim()} maxChars={180} />
                              </td>
                            </tr>
                          )}
                          {Object.values(formData.details).some((v) => v && String(v).trim()) && (
                            <tr>
                              <th className="px-4 py-3 font-semibold text-muted align-top">Thông tin chi tiết</th>
                              <td className="px-4 py-3 text-foreground break-words [overflow-wrap:anywhere]">
                                <div className="flex flex-col space-y-1.5">
                                  {[...DETAIL_TEXT_FIELDS, ...DETAIL_LIST_FIELDS, ...DETAIL_NUTRITION_FIELDS].map((f) => {
                                    const val = formData.details[f.key];
                                    if (!val || !String(val).trim()) return null;
                                    return (
                                      <span key={f.key} className="break-words [overflow-wrap:anywhere]">
                                        {f.label}:{" "}
                                        <ExpandableText
                                          text={String(val).trim()}
                                          maxChars={120}
                                          className="font-semibold text-foreground"
                                        />
                                      </span>
                                    );
                                  })}
                                </div>
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Action buttons */}
                {!isViewMode && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
                    <div>
                      {currentStep === 2 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentStep(1)}
                          disabled={formLoading}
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
                        disabled={formLoading}
                        className="rounded-xl text-xs font-semibold h-10 px-4"
                      >
                        Hủy bỏ
                      </Button>

                      {currentStep === 1 ? (
                        <Button
                          key="product-next-btn"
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
                          key="product-confirm-btn"
                          type="button"
                          variant="default"
                          size="sm"
                          onClick={handleOpenConfirmSubmit}
                          disabled={formLoading}
                          className="rounded-xl text-xs font-bold h-10 px-5 bg-primary hover:bg-primary-dark text-white min-w-[120px]"
                        >
                          {formLoading ? (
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
        title={isEditMode ? "Lưu thay đổi sản phẩm" : "Tạo sản phẩm mới"}
        subject={formData.name.trim()}
        description={`Giá niêm yết ${fmtVnd(formData.base_price ?? 0)}${
          selectedCategoryName ? ` · ${selectedCategoryName}` : ""
        } · ${formData.is_active ? "Đang bán" : "Tạm ngưng"}`}
        confirmLabel="Xác nhận"
        cancelLabel="Quay lại"
        loading={formLoading}
        onConfirm={handleConfirmSave}
        onCancel={() => {
          if (!formLoading) setConfirmMode(null);
        }}
      />

      {/* Popup xác nhận hủy bỏ */}
      <ConfirmDialog
        open={confirmMode === "cancel"}
        title="Xác nhận hủy bỏ"
        description="Bạn có chắc muốn hủy bỏ và quay lại trang Quản lý sản phẩm? Các thông tin chưa lưu sẽ không được giữ lại."
        confirmLabel="Hủy bỏ"
        cancelLabel="Ở lại"
        tone="warning"
        onConfirm={() => {
          setConfirmMode(null);
          navigate("/admin/products");
        }}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
}

export default AdminProductFormPage;
