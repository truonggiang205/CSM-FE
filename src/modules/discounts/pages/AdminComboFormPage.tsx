import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import {
  ArrowLeft,
  Plus,
  Trash2,
  AlertCircle,
  Package,
  Upload,
  Image as ImageIcon,
  X,
  Loader2,
  ShieldAlert,
  Pencil,
  Layers,
} from "lucide-react";
import { comboApi, Combo, CreateComboPayload } from "../../../api/comboApi";
import { productApi } from "../../../api/productApi";
import { storefrontApi } from "../../../api/storefrontApi";
import { branchApi } from "../../../api/branchApi";
import { inventoryApi } from "../../../api/inventoryApi";
import { BranchStockBreakdown } from "../../../components/admin/BranchStockBreakdown";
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
import { DateTimePicker, getTodayDateStr } from "../../../components/ui/DateTimePicker";
import { StepProgress } from "../../../components/admin/StepProgress";
import { toast } from "../../../store/useToastStore";
import { ProductSearchSelect } from "../../../components/ui/ProductSearchSelect";
import { FieldError, FormErrorSummary, invalidClass } from "../../../components/ui/FieldError";
import { resolveAssetUrl } from "../../../lib/assetUrl";
import { formatDateTimeVN, toDateTimeLocalValue } from "../../../lib/datetime";

type ComboStep = 1 | 2 | 3;
type DiscountMode = "percent" | "fixed";

const COMBO_STEPS: readonly { step: ComboStep; title: string }[] = [
  { step: 1, title: "Thông tin & thời gian" },
  { step: 2, title: "Sản phẩm & giá bán" },
  { step: 3, title: "Xem lại" },
];

const COMBO_LIMITS = {
  nameMin: 3,
  nameMax: 100,
  descriptionMax: 255,
  priceMin: 1000,
  priceMax: 99_999_999,
  itemQtyMax: 99,
  maxQuantityMax: 100_000,
  imageUrlMax: 500,
  maxYear: 2099,
};

const COMBO_FIELD_LABELS: Record<string, string> = {
  name: "Tên Combo",
  description: "Mô tả",
  image: "Ảnh combo",
  items: "Sản phẩm thành phần",
  discount_value: "Mức giảm giá",
  combo_price: "Giá bán Combo",
  start_date: "Ngày bắt đầu",
  end_date: "Ngày kết thúc",
  max_quantity: "Số suất tối đa",
};

const isValidImageUrl = (url: string) => /^https?:\/\/[^\s]+\.[^\s]+$/i.test(url) || url.startsWith("/uploads/");
const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

interface ComboItemRow {
  product_id: string;
  product_name: string;
  product_image?: string;
  original_price: number;
  quantity: number;
}

const formatVND = (val: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(val);

export function AdminComboFormPage() {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const isEditMode = Boolean(id) && location.pathname.endsWith("/edit");
  const isViewMode = Boolean(id) && !isEditMode;
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";

  const [availableProducts, setAvailableProducts] = useState<Product[]>([]);
  const [originalCombo, setOriginalCombo] = useState<Combo | null>(null);
  const [stockByBranch, setStockByBranch] = useState<Map<string, Record<string, number>> | null>(null);
  const [branchList, setBranchList] = useState<{ id: string; name: string }[]>([]);
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<ComboStep>(1);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [discountMode, setDiscountMode] = useState<DiscountMode>("percent");
  const [discountValue, setDiscountValue] = useState<number | null>(null);
  const [comboPrice, setComboPrice] = useState<number | null>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [maxQuantity, setMaxQuantity] = useState<number | null>(null);
  const [isActive, setIsActive] = useState(true);
  const [items, setItems] = useState<ComboItemRow[]>([]);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmMode, setConfirmMode] = useState<"submit" | "cancel" | null>(null);

  useEffect(() => {
    return () => {
      if (imagePreview && imagePreview.startsWith("blob:")) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      setLoadingPage(true);
      setLoadError(null);
      try {
        const [prods, branches, allCombos] = await Promise.all([
          productApi.getProducts(),
          branchApi.getBranches().catch(() => []),
          id ? comboApi.getAllCombos() : Promise.resolve([]),
        ]);
        if (cancelled) return;
        setAvailableProducts(prods || []);

        if (branches.length > 0) {
          const rows = await Promise.all(branches.map((b) => inventoryApi.getInventoryByBranch(b.id).catch(() => [])));
          if (!cancelled) {
            const map = new Map<string, Record<string, number>>();
            branches.forEach((b, i) => {
              for (const item of rows[i]) {
                if (!item.product_id) continue;
                const pid = String(item.product_id);
                const entry = map.get(pid) || {};
                entry[b.id] = Number(item.available) || 0;
                map.set(pid, entry);
              }
            });
            setBranchList(branches.map((b) => ({ id: b.id, name: b.name || b.id })));
            setStockByBranch(map);
          }
        }

        if (id) {
          const target = (allCombos || []).find((c) => c.id === id) || null;
          if (!target) {
            setLoadError("Không tìm thấy Combo cần xem hoặc chỉnh sửa.");
          } else {
            setOriginalCombo(target);
            setName(target.name);
            setDescription(target.description || "");
            setImageUrl(target.image_url || "");
            const loadedItems = (target.items || []).map((i) => ({
              product_id: i.product_id,
              product_name: i.product_name || i.product_id,
              product_image: i.product_image || undefined,
              original_price: Number(i.original_price) || 0,
              quantity: Number(i.quantity) || 1,
            }));
            const loadedOriginalTotal = loadedItems.reduce((sum, i) => sum + i.original_price * i.quantity, 0);
            const loadedComboPrice = Number(target.combo_price) || null;
            setComboPrice(loadedComboPrice);
            setDiscountMode("fixed");
            setDiscountValue(
              loadedComboPrice !== null && loadedOriginalTotal > 0
                ? Math.max(0, loadedOriginalTotal - loadedComboPrice)
                : null,
            );
            setStartDate(toDateTimeLocalValue(target.start_date));
            setEndDate(toDateTimeLocalValue(target.end_date));
            setMaxQuantity(
              target.max_quantity !== null && target.max_quantity !== undefined ? Number(target.max_quantity) : null,
            );
            setIsActive(target.is_active);
            setItems(loadedItems);
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.response?.data?.message || err?.message || "Không thể tải dữ liệu Combo.");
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

  const bestBranchStock = (productId: string): number | null => {
    if (!stockByBranch) return null;
    const entry = stockByBranch.get(productId);
    if (!entry) return 0;
    return Math.max(0, ...Object.values(entry));
  };

  /**
   * Số combo mỗi chi nhánh ghép được từ tồn kho (issue #90): một đơn combo chỉ lấy hàng ở một chi nhánh,
   * nên = min(tồn món / số lượng món trong combo). Tổng các chi nhánh là trần cho số suất còn mở bán.
   */
  const comboCapacity = useMemo(() => {
    const picked = items.filter((i) => i.product_id);
    if (!stockByBranch || branchList.length === 0 || picked.length === 0) return null;
    let total = 0;
    const entries = branchList.map((b) => {
      let cap = Number.POSITIVE_INFINITY;
      let limiting = "";
      for (const ci of picked) {
        const qty = Math.max(1, Number(ci.quantity) || 1);
        const have = stockByBranch.get(ci.product_id)?.[b.id] ?? 0;
        const n = Math.floor(have / qty);
        if (n < cap) {
          cap = n;
          limiting = ci.product_name || ci.product_id;
        }
      }
      const value = Number.isFinite(cap) ? Math.max(0, cap) : 0;
      total += value;
      return {
        id: b.id,
        name: b.name,
        value,
        note: picked.length > 1 ? `Thiếu nhất: ${limiting}` : undefined,
      };
    });
    return { entries, total };
  }, [items, stockByBranch, branchList]);

  const selectedProductIds = useMemo(() => new Set(items.map((i) => i.product_id).filter(Boolean)), [items]);

  const productOptions = useMemo(
    () =>
      availableProducts
        .filter((p) => {
          const best = bestBranchStock(p.id);
          return best === null || best > 0 || selectedProductIds.has(p.id);
        })
        .map((p) => {
          const best = bestBranchStock(p.id);
          return {
            id: p.id,
            name: p.name,
            sku: p.sku,
            price: Number(p.price) || 0,
            available: best ?? undefined,
            disabled: best === 0,
            disabledReason: best === 0 ? "Hết hàng ở tất cả chi nhánh" : undefined,
          };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [availableProducts, stockByBranch, selectedProductIds],
  );

  // Mốc "bây giờ" chụp lúc mở form (không gọi Date.now() trong lúc render)
  const [nowMs] = useState(() => Date.now());
  const isWithinAllowedTime = useMemo(() => {
    const startMsVal = startDate ? new Date(startDate).getTime() : null;
    const endMsVal = endDate ? new Date(endDate).getTime() : null;
    const afterStart = startMsVal === null || (!Number.isNaN(startMsVal) && nowMs >= startMsVal);
    const beforeEnd = endMsVal === null || (!Number.isNaN(endMsVal) && nowMs <= endMsVal);
    return afterStart && beforeEnd;
  }, [startDate, endDate, nowMs]);

  const effectiveIsActive = isWithinAllowedTime ? isActive : false;

  const calculatedOriginalTotal = useMemo(
    () => items.reduce((sum, item) => sum + item.original_price * item.quantity, 0),
    [items],
  );
  const calculatedSavings =
    comboPrice !== null && calculatedOriginalTotal > 0
      ? Math.max(0, calculatedOriginalTotal - comboPrice)
      : 0;
  const calculatedDiscountPct =
    calculatedOriginalTotal > 0 && calculatedSavings > 0
      ? Math.round((calculatedSavings / calculatedOriginalTotal) * 100)
      : 0;

  const prevOriginalTotalRef = useRef<number>(0);
  useEffect(() => {
    const prevTotal = prevOriginalTotalRef.current;
    prevOriginalTotalRef.current = calculatedOriginalTotal;
    if (loadingPage || prevTotal === calculatedOriginalTotal) return;
    if (calculatedOriginalTotal <= 0) {
      if (discountValue !== null) setComboPrice(null);
      return;
    }
    if (discountValue !== null && Number.isFinite(discountValue) && discountValue >= 0) {
      if (discountMode === "percent") {
        setComboPrice(
          discountValue <= 100
            ? Math.max(0, Math.round(calculatedOriginalTotal * (1 - discountValue / 100)))
            : 0,
        );
      } else {
        setComboPrice(Math.max(0, Math.round(calculatedOriginalTotal - discountValue)));
      }
    }
  }, [calculatedOriginalTotal, discountMode, discountValue, loadingPage]);

  const handleDiscountModeChange = (nextMode: DiscountMode) => {
    if (nextMode === discountMode) return;
    setDiscountMode(nextMode);
    if (calculatedOriginalTotal > 0 && comboPrice !== null && comboPrice <= calculatedOriginalTotal) {
      const savings = Math.max(0, calculatedOriginalTotal - comboPrice);
      setDiscountValue(
        nextMode === "percent" ? Math.round((savings / calculatedOriginalTotal) * 100) : savings,
      );
    } else {
      setDiscountValue(null);
    }
  };

  const handleDiscountValueChange = (val: number | null) => {
    setDiscountValue(val);
    if (val === null || calculatedOriginalTotal <= 0 || !Number.isFinite(val) || val < 0) return;
    if (discountMode === "percent") {
      setComboPrice(
        val <= 100 ? Math.max(0, Math.round(calculatedOriginalTotal * (1 - val / 100))) : 0,
      );
    } else {
      setComboPrice(Math.max(0, Math.round(calculatedOriginalTotal - val)));
    }
  };

  const handleComboPriceChange = (val: number | null) => {
    setComboPrice(val);
    if (val === null || calculatedOriginalTotal <= 0 || !Number.isFinite(val)) {
      setDiscountValue(null);
      return;
    }
    if (val <= calculatedOriginalTotal) {
      const savings = Math.max(0, calculatedOriginalTotal - val);
      setDiscountValue(
        discountMode === "percent" ? Math.round((savings / calculatedOriginalTotal) * 100) : savings,
      );
    } else {
      setDiscountValue(0);
    }
  };

  const isDisabled = submitting || isViewMode;

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes((file.type || "").toLowerCase())) {
      setImageError("Chỉ chấp nhận ảnh định dạng JPG, PNG hoặc WEBP.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setImageError(
        `Ảnh vượt quá 2MB (tệp hiện tại: ${(file.size / 1024 / 1024).toFixed(2)}MB). Vui lòng chọn ảnh nhỏ hơn.`,
      );
      e.target.value = "";
      return;
    }
    setImageError(null);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleAddItemRow = () => {
    setItems((prev) => [
      ...prev,
      { product_id: "", product_name: "", product_image: undefined, original_price: 0, quantity: 1 },
    ]);
  };

  const handleSelectProduct = (idx: number, productId: string | null) => {
    const prod = productId ? availableProducts.find((p) => p.id === productId) : null;
    setItems((prev) =>
      prev.map((row, i) =>
        i === idx
          ? prod
            ? {
                ...row,
                product_id: prod.id,
                product_name: prod.name,
                product_image: prod.images?.[0],
                original_price: Number(prod.price) || 0,
              }
            : { ...row, product_id: "", product_name: "", product_image: undefined, original_price: 0 }
          : row,
      ),
    );
  };

  const validateStep1 = (nowMs: number) => {
    const e: Record<string, string> = {};
    const L = COMBO_LIMITS;
    const n = name.trim();
    if (!n) e.name = "Vui lòng nhập tên Combo.";
    else if (n.length < L.nameMin) e.name = `Tên Combo tối thiểu ${L.nameMin} ký tự.`;
    else if (n.length > L.nameMax) e.name = `Tên Combo tối đa ${L.nameMax} ký tự.`;

    if (!description.trim()) e.description = "Vui lòng nhập mô tả Combo.";
    else if (description.length > L.descriptionMax)
      e.description = `Mô tả tối đa ${L.descriptionMax} ký tự.`;

    const url = imageUrl.trim();
    if (imageError) {
      e.image = imageError;
    } else if (imageFile && imageFile.size > MAX_IMAGE_SIZE_BYTES) {
      e.image = "Dung lượng ảnh vượt quá 2MB. Vui lòng chọn ảnh ≤ 2MB.";
    } else if (!imageFile && url) {
      if (url.length > L.imageUrlMax) e.image = `URL ảnh tối đa ${L.imageUrlMax} ký tự.`;
      else if (!isValidImageUrl(url))
        e.image = "URL ảnh không hợp lệ, cần bắt đầu bằng http:// hoặc https://.";
    } else if (!imageFile && !url && !imagePreview) {
      e.image = "Vui lòng tải lên hình ảnh Combo (≤ 2MB) hoặc nhập URL ảnh.";
    }

    const startDateObj = startDate ? new Date(startDate) : null;
    const endDateObj = endDate ? new Date(endDate) : null;
    const startMs = startDateObj ? startDateObj.getTime() : null;
    const endMs = endDateObj ? endDateObj.getTime() : null;
    const startChanged = !originalCombo || toDateTimeLocalValue(originalCombo.start_date) !== startDate;
    const endChanged = !originalCombo || toDateTimeLocalValue(originalCombo.end_date) !== endDate;
    if (startDateObj && startDateObj.getFullYear() > L.maxYear)
      e.start_date = `Năm bắt đầu không được vượt quá ${L.maxYear}.`;
    else if (startMs !== null && startChanged && startMs < nowMs - 60_000)
      e.start_date = `Ngày bắt đầu không được ở quá khứ (bây giờ là ${formatDateTimeVN(nowMs)}).`;
    if (endDateObj && endDateObj.getFullYear() > L.maxYear)
      e.end_date = `Năm kết thúc không được vượt quá ${L.maxYear}.`;
    else if (endMs !== null && endChanged && endMs <= nowMs)
      e.end_date = "Ngày kết thúc phải ở tương lai.";
    else if (startMs !== null && endMs !== null && endMs <= startMs)
      e.end_date = "Ngày kết thúc phải sau ngày bắt đầu.";

    return e;
  };

  const validateStep2 = () => {
    const e: Record<string, string> = {};
    const L = COMBO_LIMITS;

    if (items.length === 0) e.items = "Vui lòng thêm sản phẩm vào combo.";
    else if (items.some((i) => !i.product_id)) e.items = "Còn dòng chưa chọn sản phẩm. Hãy chọn sản phẩm hoặc xoá dòng đó.";
    else if (
      items.some(
        (i) => !Number.isFinite(i.quantity) || !Number.isSafeInteger(i.quantity) || i.quantity < 1 || i.quantity > L.itemQtyMax,
      )
    )
      e.items = `Số lượng mỗi món phải là số nguyên từ 1 đến ${L.itemQtyMax}.`;
    else if (items.reduce((sum, i) => sum + i.quantity, 0) < 2)
      e.items = "Combo cần có tổng số lượng từ 2 sản phẩm trở lên.";
    else {
      const short = items.find((i) => {
        const best = bestBranchStock(i.product_id);
        return best !== null && i.quantity > best;
      });
      if (short) {
        const best = bestBranchStock(short.product_id) ?? 0;
        e.items =
          best === 0
            ? `"${short.product_name}" đã hết hàng ở tất cả chi nhánh, không thể thêm vào combo.`
            : `"${short.product_name}" chỉ còn tối đa ${best} tại một chi nhánh, không đủ ${short.quantity} cho mỗi suất combo.`;
      }
      else if (comboCapacity && comboCapacity.total === 0)
        e.items = "Không cửa hàng nào còn đủ tất cả món để ghép 1 suất combo (các món đang nằm ở những cửa hàng khác nhau).";
    }

    const fmt = (v: number) => new Intl.NumberFormat("vi-VN").format(v) + "đ";
    if (discountValue !== null) {
      if (discountMode === "percent") {
        if (!Number.isFinite(discountValue) || discountValue < 0 || discountValue >= 100)
          e.discount_value = "Phần trăm giảm giá phải từ 0% đến dưới 100%.";
      } else {
        if (!Number.isFinite(discountValue) || !Number.isSafeInteger(discountValue) || discountValue < 0)
          e.discount_value = "Số tiền giảm không hợp lệ.";
        else if (calculatedOriginalTotal > 0 && discountValue >= calculatedOriginalTotal)
          e.discount_value = `Số tiền giảm (${fmt(discountValue)}) phải nhỏ hơn tổng giá gốc (${fmt(calculatedOriginalTotal)}).`;
      }
    }

    if (comboPrice === null) e.combo_price = "Vui lòng nhập giá bán Combo hoặc mức giảm giá.";
    else if (!Number.isFinite(comboPrice) || !Number.isSafeInteger(comboPrice) || comboPrice > L.priceMax)
      e.combo_price = `Giá bán Combo vượt quá giới hạn có thể lưu (tối đa ${fmt(L.priceMax)}).`;
    else if (comboPrice < L.priceMin) e.combo_price = `Giá bán Combo phải từ ${fmt(L.priceMin)} trở lên.`;
    else if (calculatedOriginalTotal > 0 && comboPrice > calculatedOriginalTotal)
      e.combo_price = `Giá bán Combo (${fmt(comboPrice)}) không được lớn hơn tổng giá gốc (${fmt(calculatedOriginalTotal)}).`;

    if (
      maxQuantity !== null &&
      (!Number.isFinite(maxQuantity) || !Number.isSafeInteger(maxQuantity) || maxQuantity < 1 || maxQuantity > L.maxQuantityMax)
    )
      e.max_quantity = `Số suất tối đa phải từ 1 đến ${new Intl.NumberFormat("vi-VN").format(L.maxQuantityMax)}.`;
    else if (maxQuantity !== null && comboCapacity) {
      const sold = Number(originalCombo?.sold_count || 0);
      const remaining = maxQuantity - sold;
      if (maxQuantity < sold)
        e.max_quantity = `Số suất tối đa không được nhỏ hơn số suất đã bán (${sold.toLocaleString("vi-VN")}).`;
      else if (remaining > comboCapacity.total)
        e.max_quantity = `Số suất còn mở bán (${remaining.toLocaleString("vi-VN")}) vượt quá số combo các cửa hàng ghép được từ tồn kho (${comboCapacity.total.toLocaleString("vi-VN")}).`;
    }

    return e;
  };

  const validateCombo = (nowMs: number) => ({
    ...validateStep1(nowMs),
    ...validateStep2(),
  });

  useEffect(() => {
    if (!formSubmitted) return;
    if (currentStep === 1) setFieldErrors(validateStep1(Date.now()));
    else if (currentStep === 2) setFieldErrors(validateStep2());
    else setFieldErrors(validateCombo(Date.now()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formSubmitted, currentStep, name, description, imageUrl, imageFile, imageError, items, discountMode, discountValue, comboPrice, startDate, endDate, maxQuantity]);

  const handleNextStep = () => {
    setFormError(null);
    setFormSubmitted(true);
    const found = currentStep === 1 ? validateStep1(Date.now()) : validateStep2();
    setFieldErrors(found);
    if (Object.keys(found).length > 0) return;
    setFormSubmitted(false);
    setFieldErrors({});
    setCurrentStep((prev) => (prev < 3 ? ((prev + 1) as ComboStep) : prev));
  };

  const handlePrevStep = () => {
    setFormError(null);
    setFormSubmitted(false);
    setFieldErrors({});
    setCurrentStep((prev) => (prev > 1 ? ((prev - 1) as ComboStep) : prev));
  };

  const handleOpenConfirmSubmit = () => {
    if (isViewMode) return;
    setFormError(null);
    setFormSubmitted(true);
    const found = validateCombo(Date.now());
    setFieldErrors(found);
    if (Object.keys(found).length > 0) return;
    setConfirmMode("submit");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isViewMode) return;
    if (currentStep < 3) {
      handleNextStep();
    }
  };

  const handleConfirmSave = async () => {
    setConfirmMode(null);
    setSubmitting(true);
    let finalImageUrl = imageUrl.trim();
    if (imageFile) {
      try {
        finalImageUrl = await storefrontApi.uploadImage(imageFile);
      } catch (err: any) {
        const msg = err?.response?.data?.message || err?.message || "Tải ảnh combo thất bại";
        setImageError(Array.isArray(msg) ? msg.join(", ") : msg);
        setSubmitting(false);
        return;
      }
    }

    const payload: CreateComboPayload = {
      name: name.trim(),
      description: description.trim() || undefined,
      image_url: finalImageUrl || undefined,
      combo_price: Number(comboPrice),
      original_price: calculatedOriginalTotal,
      start_date: startDate ? new Date(startDate).toISOString() : null,
      end_date: endDate ? new Date(endDate).toISOString() : null,
      max_quantity: maxQuantity,
      is_active: effectiveIsActive,
      items: items.map((i) => ({
        product_id: i.product_id,
        product_name: i.product_name,
        product_image: i.product_image,
        original_price: i.original_price,
        quantity: i.quantity,
      })),
    };

    try {
      if (isEditMode && id) {
        await comboApi.updateCombo(id, payload);
        toast.success(`Đã cập nhật combo "${name.trim()}" thành công!`);
        navigate("/admin/combos", { replace: true });
      } else {
        await comboApi.createCombo(payload);
        toast.success(`Đã tạo combo "${name.trim()}" thành công!`);
        navigate("/admin/combos", { replace: true });
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Không thể lưu Combo";
      const text = Array.isArray(msg) ? msg.join(", ") : msg;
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
            Khu vực Quản lý combo chỉ dành cho vai trò <b className="text-foreground">Quản trị viên (ADMIN)</b>.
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

  const effectivePreviewImg = imagePreview || (imageUrl.trim() ? resolveAssetUrl(imageUrl.trim()) : null);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/admin/combos")}
              aria-label="Quay lại Quản lý combo"
              title="Quay lại Quản lý combo"
              className="w-10 h-10 rounded-2xl bg-surface hover:bg-surface-soft border border-border flex items-center justify-center text-foreground transition-colors cursor-pointer shrink-0 shadow-2xs"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              {isViewMode ? "Chi Tiết Combo" : isEditMode ? "Chỉnh Sửa Combo" : "Tạo Combo Mới"}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted">
            {isViewMode
              ? "Xem thông tin gói combo ưu đãi và các sản phẩm thành phần."
              : isEditMode
                ? "Cập nhật thông tin gói combo ưu đãi và sản phẩm thành phần."
                : "Thiết lập gói combo tiết kiệm gồm nhiều sản phẩm ưu đãi."}
          </p>
        </div>

        {isViewMode && id && !loadingPage && !loadError && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(`/admin/combos/${id}/edit`)}
            className="rounded-xl text-xs font-semibold h-9 px-4 flex items-center gap-1.5 self-start sm:self-center"
          >
            <Pencil className="w-3.5 h-3.5" />
            Chỉnh sửa
          </Button>
        )}
      </div>

      {!isViewMode && !loadError && (
        <StepProgress
          steps={COMBO_STEPS}
          currentStep={currentStep}
          className="max-w-3xl"
          onStepClick={(step) => {
            setFormError(null);
            setFormSubmitted(false);
            setFieldErrors({});
            setCurrentStep(step);
          }}
        />
      )}

      {loadError ? (
        <Card className="p-8 rounded-3xl border border-danger/30 bg-danger-pastel/20 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-danger mx-auto" />
          <p className="text-sm font-semibold text-danger-dark">{loadError}</p>
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/combos")} className="rounded-xl text-xs">
            Quay lại danh sách combo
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
                <Skeleton className="h-28 w-full rounded-2xl" />
                <div className="grid grid-cols-2 gap-4">
                  <Skeleton className="h-10 w-full rounded-xl" />
                  <Skeleton className="h-10 w-full rounded-xl" />
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                {formError && (
                  <div className="p-3.5 rounded-2xl bg-danger-pastel border border-danger/30 text-danger-dark text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {formSubmitted && <FormErrorSummary errors={fieldErrors} labels={COMBO_FIELD_LABELS} />}

                {/* Bước 1: Thông tin & thời gian */}
                {(isViewMode || currentStep === 1) && (
                  <div className="space-y-5">
                    {/* Tên & Mô tả */}
                    <div className="space-y-4">
                      <div className="space-y-1.5" data-field="name">
                        <Label htmlFor="comboName" className="text-xs font-bold text-foreground">
                          Tên Combo *
                        </Label>
                        <Input
                          id="comboName"
                          disabled={isDisabled}
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="VD: Combo Bữa Sáng Năng Lượng"
                          className={`rounded-xl h-9 text-xs ${invalidClass(fieldErrors.name)}`}
                        />
                        <FieldError message={fieldErrors.name} />
                      </div>

                      <div className="space-y-1.5" data-field="description">
                        <Label htmlFor="comboDesc" className="text-xs font-bold text-foreground">
                          Mô tả *
                        </Label>
                        <textarea
                          id="comboDesc"
                          rows={3}
                          disabled={isDisabled}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="Mô tả ngắn về gói combo..."
                          className={`w-full px-3 py-2 rounded-xl bg-surface border border-border text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary/25 resize-none disabled:opacity-60 disabled:cursor-not-allowed ${invalidClass(fieldErrors.description)}`}
                        />
                        <FieldError message={fieldErrors.description} />
                      </div>
                    </div>

                    {/* Thời gian áp dụng */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5" data-field="start_date">
                        <Label htmlFor="comboStartDate" className="text-xs font-bold text-foreground">
                          Thời gian bắt đầu
                        </Label>
                        <DateTimePicker
                          id="comboStartDate"
                          disabled={isDisabled}
                          value={startDate}
                          onChange={(v) => {
                            setStartDate(v);
                            if (v && endDate && v.slice(0, 10) > endDate.slice(0, 10)) setEndDate("");
                          }}
                          min={isViewMode ? undefined : getTodayDateStr()}
                          rangeStart={startDate}
                          rangeEnd={endDate}
                          rangeRole="start"
                          placeholder="Chọn ngày & giờ bắt đầu..."
                          invalid={!!fieldErrors.start_date}
                        />
                        <FieldError message={fieldErrors.start_date} />
                      </div>

                      <div className="space-y-1.5" data-field="end_date">
                        <Label htmlFor="comboEndDate" className="text-xs font-bold text-foreground">
                          Thời gian kết thúc
                        </Label>
                        <DateTimePicker
                          id="comboEndDate"
                          disabled={isDisabled}
                          value={endDate}
                          onChange={setEndDate}
                          min={isViewMode ? undefined : startDate || getTodayDateStr()}
                          rangeStart={startDate}
                          rangeEnd={endDate}
                          rangeRole="end"
                          placeholder="Chọn ngày & giờ kết thúc..."
                          invalid={!!fieldErrors.end_date}
                          align="right"
                        />
                        <FieldError message={fieldErrors.end_date} />
                      </div>
                    </div>

                    {/* Hình ảnh */}
                    <div
                      data-field="image"
                      className={`space-y-2.5 p-4 rounded-2xl bg-surface-soft/60 border ${
                        fieldErrors.image ? "border-danger ring-1 ring-danger/30" : "border-border"
                      }`}
                    >
                      <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-primary" /> Hình ảnh Combo *
                      </Label>

                      {isViewMode ? (
                        effectivePreviewImg ? (
                          <div className="w-44 h-44 rounded-2xl border border-border bg-surface overflow-hidden">
                            <img src={effectivePreviewImg} alt={name} className="w-full h-full object-cover" />
                          </div>
                        ) : (
                          <p className="text-xs text-muted">Chưa có hình ảnh</p>
                        )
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
                                disabled={isDisabled}
                                onChange={handleImageFileChange}
                              />
                            </label>
                            {imageFile && (
                              <div className="flex items-center gap-1.5 text-xs text-primary font-medium">
                                <span className="truncate max-w-[200px]">{imageFile.name}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setImageFile(null);
                                    setImagePreview(null);
                                    if (fileInputRef.current) fileInputRef.current.value = "";
                                  }}
                                  className="p-0.5 rounded hover:bg-surface text-muted hover:text-foreground cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                          <Input
                            value={imageUrl}
                            disabled={isDisabled}
                            onChange={(e) => {
                              setImageUrl(e.target.value);
                              setImageError(null);
                            }}
                            placeholder="Hoặc nhập URL ảnh (https://...)"
                            className="rounded-xl h-9 text-xs"
                          />
                          <FieldError message={fieldErrors.image} />
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label
                        className={`h-9 inline-flex items-center gap-2 text-xs font-semibold ${
                          isDisabled || !isWithinAllowedTime
                            ? "text-muted cursor-not-allowed"
                            : "text-foreground cursor-pointer"
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={isDisabled || !isWithinAllowedTime}
                          checked={effectiveIsActive}
                          onChange={(e) => setIsActive(e.target.checked)}
                          className="rounded text-primary focus:ring-0 w-4 h-4 cursor-pointer disabled:cursor-not-allowed"
                        />
                        Mở bán ngay khi lưu
                      </label>
                      {!isWithinAllowedTime && (
                        <p className="text-[11px] text-muted">
                          Chỉ có thể mở bán ngay khi thời điểm hiện tại nằm trong khoảng thời gian áp dụng.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Bước 2: Sản phẩm & giá bán */}
                {(isViewMode || currentStep === 2) && (
                  <div className={`space-y-5 ${isViewMode ? "pt-4 border-t border-border" : ""}`}>
                    {/* Sản phẩm thành phần */}
                    <div className="space-y-3" data-field="items">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                          <Package className="w-4 h-4 text-primary" /> Sản phẩm thành phần ({items.length}) *
                        </Label>
                        {!isViewMode && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isDisabled}
                            onClick={handleAddItemRow}
                            className="rounded-xl text-xs font-bold gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> Thêm sản phẩm
                          </Button>
                        )}
                      </div>
                      <FieldError message={fieldErrors.items} />

                      {items.length === 0 ? (
                        <div className="p-6 text-center rounded-2xl border border-dashed border-border text-muted text-xs">
                          Chưa có sản phẩm nào. Bấm <strong>"Thêm sản phẩm"</strong> để chọn các món trong combo.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {items.map((row, idx) => (
                            <div
                              key={idx}
                              className="p-3 rounded-2xl bg-surface-soft/60 border border-border flex flex-col sm:flex-row sm:items-center gap-2.5"
                            >
                              <div className="flex-1 min-w-0">
                                <ProductSearchSelect
                                  options={productOptions}
                                  value={row.product_id}
                                  excludeIds={items.map((i) => i.product_id).filter((pid) => pid && pid !== row.product_id)}
                                  disabled={isDisabled}
                                  onChange={(opt) => handleSelectProduct(idx, opt?.id || null)}
                                />
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="w-24">
                                  <NumberInput
                                    disabled={isDisabled}
                                    value={row.quantity}
                                    onValueChange={(v) =>
                                      setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: v ?? 0 } : r)))
                                    }
                                    placeholder="SL"
                                    className="rounded-xl h-9 text-xs font-mono"
                                  />
                                </div>
                                <span className="text-xs font-mono font-semibold text-muted w-24 text-right tabular-nums">
                                  {formatVND(row.original_price * row.quantity)}
                                </span>
                                {!isViewMode && (
                                  <button
                                    type="button"
                                    disabled={isDisabled}
                                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                                    className="p-1.5 rounded-xl text-danger hover:bg-danger-pastel/60 transition-colors cursor-pointer"
                                    aria-label="Xoá món"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Tổng tiền, Giảm giá & Giá bán */}
                    <div className="space-y-4 pt-4 border-t border-border">
                      {/* Bảng tính nhanh */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-surface-soft/70 border border-border">
                        <div className="space-y-0.5">
                          <span className="text-[11px] font-semibold text-muted">Tổng tiền gốc</span>
                          <p className="text-sm font-bold text-foreground font-mono tabular-nums">
                            {formatVND(calculatedOriginalTotal)}
                          </p>
                        </div>
                        <div className="space-y-0.5">
                          <span className="text-[11px] font-semibold text-muted">Số tiền được giảm</span>
                          <p
                            className={`text-sm font-bold font-mono tabular-nums ${
                              calculatedSavings > 0 ? "text-primary" : "text-foreground"
                            }`}
                          >
                            {calculatedSavings > 0
                              ? `- ${formatVND(calculatedSavings)} (${calculatedDiscountPct}%)`
                              : formatVND(0)}
                          </p>
                        </div>
                        <div className="space-y-0.5">
                          <span className="text-[11px] font-semibold text-muted">Giá bán Combo</span>
                          <p className="text-sm font-extrabold text-primary font-mono tabular-nums">
                            {comboPrice !== null ? formatVND(comboPrice) : "—"}
                          </p>
                        </div>
                      </div>

                      {/* Giảm giá theo % hoặc tiền mặt */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-bold text-foreground">Hình thức giảm giá</Label>
                          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-surface-soft border border-border h-7">
                            <button
                              type="button"
                              disabled={isDisabled}
                              onClick={() => handleDiscountModeChange("percent")}
                              className={`rounded-lg text-[11px] font-semibold leading-none transition-all cursor-pointer disabled:cursor-not-allowed ${
                                discountMode === "percent"
                                  ? "bg-primary text-white shadow-2xs"
                                  : "text-muted hover:text-foreground"
                              }`}
                            >
                              Giảm theo %
                            </button>
                            <button
                              type="button"
                              disabled={isDisabled}
                              onClick={() => handleDiscountModeChange("fixed")}
                              className={`rounded-lg text-[11px] font-semibold leading-none transition-all cursor-pointer disabled:cursor-not-allowed ${
                                discountMode === "fixed"
                                  ? "bg-primary text-white shadow-2xs"
                                  : "text-muted hover:text-foreground"
                              }`}
                            >
                              Giảm tiền mặt
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1.5" data-field="discount_value">
                          <Label htmlFor="comboDiscountValue" className="text-xs font-bold text-foreground">
                            {discountMode === "percent" ? "Mức giảm (%)" : "Số tiền giảm (đ)"}
                          </Label>
                          <NumberInput
                            id="comboDiscountValue"
                            disabled={isDisabled}
                            value={discountValue}
                            onValueChange={handleDiscountValueChange}
                            thousandSeparator={discountMode === "fixed"}
                            suffix={discountMode === "percent" ? "%" : "đ"}
                            placeholder={discountMode === "percent" ? "VD: 15" : "VD: 20.000"}
                            invalid={!!fieldErrors.discount_value}
                            className="rounded-xl h-9 text-xs font-mono"
                          />
                          <FieldError message={fieldErrors.discount_value} />
                        </div>
                      </div>

                      {/* Giá bán & Số suất */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5" data-field="combo_price">
                          <Label htmlFor="comboPrice" className="text-xs font-bold text-foreground">
                            Giá bán Combo *
                          </Label>
                          <NumberInput
                            id="comboPrice"
                            disabled={isDisabled}
                            value={comboPrice}
                            onValueChange={handleComboPriceChange}
                            thousandSeparator
                            suffix="đ"
                            placeholder=""
                            invalid={!!fieldErrors.combo_price}
                            className="rounded-xl h-9 text-xs font-mono"
                          />
                          <FieldError message={fieldErrors.combo_price} />
                        </div>

                        <div className="space-y-1.5" data-field="max_quantity">
                          <Label htmlFor="maxQuantity" className="text-xs font-bold text-foreground">
                            Số suất tối đa
                          </Label>
                          <NumberInput
                            id="maxQuantity"
                            disabled={isDisabled}
                            value={maxQuantity}
                            onValueChange={setMaxQuantity}
                            thousandSeparator
                            placeholder="Để trống nếu không giới hạn"
                            invalid={!!fieldErrors.max_quantity}
                            className="rounded-xl h-9 text-xs font-mono"
                          />
                          <FieldError message={fieldErrors.max_quantity} />
                        </div>
                      </div>

                      {comboCapacity && (
                        <BranchStockBreakdown
                          title="Số combo mỗi cửa hàng ghép được từ tồn kho"
                          unit="combo"
                          entries={comboCapacity.entries}
                          totalLabel={`Tổng toàn chuỗi: ${comboCapacity.total.toLocaleString("vi-VN")} combo. Số suất là trần chung, không được vượt con số này${
                            originalCombo?.sold_count ? ` (đã bán ${Number(originalCombo.sold_count).toLocaleString("vi-VN")} suất, không tính vào)` : ""
                          }. Khách chỉ đặt được ở cửa hàng còn ghép được combo.`}
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Bước 3: Xem lại */}
                {!isViewMode && currentStep === 3 && (
                  <div className="space-y-4">
                    <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-primary" />
                      <span>Xem lại thông tin Combo</span>
                    </div>

                    <div className="rounded-2xl border border-border overflow-hidden">
                      <table className="w-full table-fixed text-xs text-left">
                        <tbody className="divide-y divide-border/70">
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted w-36 sm:w-44 align-top">Hình ảnh</th>
                            <td className="px-4 py-3">
                              {effectivePreviewImg ? (
                                <div className="w-24 h-24 rounded-xl border border-border bg-surface overflow-hidden">
                                  <img src={effectivePreviewImg} alt={name} className="w-full h-full object-cover" />
                                </div>
                              ) : (
                                <span className="text-muted">Chưa có hình ảnh</span>
                              )}
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted align-top">Tên Combo</th>
                            <td className="px-4 py-3 font-semibold text-foreground break-words [overflow-wrap:anywhere]">
                              <ExpandableText text={name.trim()} maxChars={80} />
                            </td>
                          </tr>
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted align-top">Mô tả</th>
                            <td className="px-4 py-3 text-foreground break-words [overflow-wrap:anywhere]">
                              <ExpandableText text={description.trim()} maxChars={180} />
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted align-top">Thời gian áp dụng</th>
                            <td className="px-4 py-3 text-xs text-foreground tabular-nums">
                              <div className="flex flex-col space-y-1">
                                <span>
                                  Bắt đầu:{" "}
                                  <strong className="font-semibold text-foreground">
                                    {startDate ? formatDateTimeVN(startDate) : "Không giới hạn"}
                                  </strong>
                                </span>
                                <span>
                                  Kết thúc:{" "}
                                  <strong className="font-semibold text-foreground">
                                    {endDate ? formatDateTimeVN(endDate) : "Không giới hạn"}
                                  </strong>
                                </span>
                              </div>
                            </td>
                          </tr>
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted">Trạng thái</th>
                            <td className="px-4 py-3 font-semibold text-foreground">
                              {effectiveIsActive
                                ? "Mở bán ngay khi lưu"
                                : !isWithinAllowedTime
                                  ? "Chưa trong thời gian áp dụng"
                                  : "Tạm ngưng"}
                            </td>
                          </tr>
                          <tr>
                            <th className="px-4 py-3 font-semibold text-muted align-top">Giá & số suất</th>
                            <td className="px-4 py-3 text-xs text-foreground tabular-nums">
                              <div className="flex flex-col space-y-1">
                                <span>
                                  Tổng giá gốc:{" "}
                                  <strong className="font-semibold text-foreground">{formatVND(calculatedOriginalTotal)}</strong>
                                </span>
                                <span>
                                  Số tiền được giảm:{" "}
                                  <strong className="font-semibold text-foreground">
                                    {calculatedSavings > 0
                                      ? `${formatVND(calculatedSavings)} (-${calculatedDiscountPct}%)`
                                      : formatVND(0)}
                                  </strong>
                                </span>
                                <span>
                                  Giá bán Combo:{" "}
                                  <strong className="font-semibold text-foreground">
                                    {comboPrice !== null ? formatVND(comboPrice) : "—"}
                                  </strong>
                                </span>
                                <span>
                                  Số suất tối đa:{" "}
                                  <strong className="font-semibold text-foreground">
                                    {maxQuantity !== null ? maxQuantity.toLocaleString("vi-VN") : "Không giới hạn"}
                                  </strong>
                                </span>
                              </div>
                            </td>
                          </tr>
                          <tr className="bg-surface-soft/50">
                            <th className="px-4 py-3 font-semibold text-muted align-top">
                              Sản phẩm thành phần ({items.length})
                            </th>
                            <td className="px-4 py-3 text-xs text-foreground">
                              <div className="flex flex-col space-y-1.5">
                                {items.map((row, idx) => (
                                  <span key={idx} className="tabular-nums">
                                    {row.product_name} ×{" "}
                                    <strong className="font-semibold text-foreground">{row.quantity}</strong> (
                                    {formatVND(row.original_price * row.quantity)})
                                  </span>
                                ))}
                              </div>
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
                      {currentStep > 1 && (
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

                      {currentStep < 3 ? (
                        <Button
                          key="combo-next-btn"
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
                          key="combo-confirm-btn"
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
        title={isEditMode ? "Lưu thay đổi combo" : "Tạo combo mới"}
        subject={name.trim()}
        description={`Giá bán ${formatVND(comboPrice ?? 0)} · ${items.length} sản phẩm thành phần`}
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
        description="Bạn có chắc muốn hủy bỏ và quay lại trang Quản lý combo? Các thông tin chưa lưu sẽ không được giữ lại."
        confirmLabel="Hủy bỏ"
        cancelLabel="Ở lại"
        tone="warning"
        onConfirm={() => {
          setConfirmMode(null);
          navigate("/admin/combos");
        }}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
}

export default AdminComboFormPage;
