import { useState, useMemo, useEffect } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Package,
} from "lucide-react";
import { inventoryApi } from "../../../api/inventoryApi";
import { branchApi } from "../../../api/branchApi";
import { productApi } from "../../../api/productApi";
import { useAuthStore } from "../../../store/useAuthStore";
import { AddStockPayload } from "../../../types/inventory";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Label } from "../../../components/ui/Label";
import { Card } from "../../../components/ui/Card";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { FieldError, FormErrorSummary, invalidClass } from "../../../components/ui/FieldError";
import { ProductSearchSelect, ProductOption } from "../../../components/ui/ProductSearchSelect";
import { StepProgress } from "../../../components/admin/StepProgress";
import { toast } from "../../../store/useToastStore";

type RestockStep = 1 | 2;

/** Khớp giới hạn mỗi lần nhập kho của BE (MAX_STOCK_QUANTITY). */
const MAX_RESTOCK_QUANTITY = 1_000_000;

const RESTOCK_STEPS: readonly { step: RestockStep; title: string }[] = [
  { step: 1, title: "Nhập liệu" },
  { step: 2, title: "Xem lại" },
];

export function RestockPage() {
  const navigate = useNavigate();
  const location = useLocation();
  // Mở từ Tổng quan thì nút quay lại trả về Tổng quan, còn lại về trang Tồn kho
  const openedFromDashboard = (location.state as { from?: string } | null)?.from === "/admin";
  const backLabel = openedFromDashboard ? "Quay lại Tổng quan" : "Quay lại Quản lý tồn kho";
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const isBranchManager = user?.role === "BRANCH_MANAGER";
  const [currentStep, setCurrentStep] = useState<RestockStep>(1);
  const urlBranchId = searchParams.get("branchId") || "";
  const urlProductId = searchParams.get("productId") || "";

  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    isBranchManager && user?.branch_id ? user.branch_id : urlBranchId
  );
  const [selectedProductId, setSelectedProductId] = useState<string>(urlProductId);
  const [quantity, setQuantity] = useState<string>("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmMode, setConfirmMode] = useState<"submit" | "cancel" | null>(null);

  const validateQuantityValue = (raw: string): string | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return "Vui lòng nhập số lượng thêm";
    const numQty = Number(trimmed);
    if (!Number.isFinite(numQty) || numQty <= 0) return "Số lượng thêm phải lớn hơn 0";
    if (!Number.isInteger(numQty)) return "Số lượng thêm phải là số nguyên";
    if (numQty > MAX_RESTOCK_QUANTITY) {
      return `Số lượng thêm không vượt quá ${MAX_RESTOCK_QUANTITY.toLocaleString("vi-VN")}`;
    }
    return undefined;
  };

  // 1. Lấy danh sách chi nhánh
  const { data: branches = [], isLoading: isLoadingBranches } = useQuery({
    queryKey: ["branches"],
    queryFn: branchApi.getBranches,
  });

  // 2. Lấy danh sách sản phẩm
  const { data: products = [], isLoading: isLoadingProducts } = useQuery({
    queryKey: ["products"],
    queryFn: () => productApi.getProducts(),
    staleTime: 60000,
  });

  // Xác định chi nhánh đang thao tác
  const activeBranchId = useMemo(() => {
    if (isBranchManager && user?.branch_id) {
      return user.branch_id;
    }
    if (selectedBranchId && (branches.length === 0 || branches.some((b) => b.id === selectedBranchId))) {
      return selectedBranchId;
    }
    return "";
  }, [isBranchManager, user?.branch_id, selectedBranchId, branches]);

  const activeBranch = useMemo(
    () => (activeBranchId ? branches.find((b) => b.id === activeBranchId) : undefined),
    [branches, activeBranchId]
  );

  // Đồng bộ URL params khi vào trang từ link khác
  useEffect(() => {
    if (!isBranchManager && urlBranchId && urlBranchId !== selectedBranchId) {
      setSelectedBranchId(urlBranchId);
    }
  }, [urlBranchId, isBranchManager]);

  useEffect(() => {
    if (urlProductId) {
      setSelectedProductId(urlProductId);
    }
  }, [urlProductId]);

  // 3. Lấy tồn kho hiện tại của chi nhánh đang chọn
  const { data: branchInventory = [], isLoading: isLoadingInventory } = useQuery({
    queryKey: ["inventory", "branch", activeBranchId],
    queryFn: () => inventoryApi.getInventoryByBranch(activeBranchId),
    enabled: !!activeBranchId,
  });

  // Map product_id -> thông tin tồn kho tại chi nhánh
  const stockByProductId = useMemo(() => {
    const map = new Map<string, { quantity: number; reserved: number; available: number }>();
    branchInventory.forEach((item) => {
      const qty = Number(item.quantity) || 0;
      const res = Number(item.reserved_quantity) || 0;
      map.set(String(item.product_id), {
        quantity: qty,
        reserved: res,
        available: Math.max(0, qty - res),
      });
    });
    return map;
  }, [branchInventory]);

  // Danh sách options cho ô Chọn chi nhánh
  const branchOptions: ProductOption[] = useMemo(() => {
    return branches.map((b) => ({
      id: b.id,
      name: b.name,
      subtitle: b.address ? `${b.id} · ${b.address}` : b.id,
    }));
  }, [branches]);

  // Danh sách options cho ProductSearchSelect
  const productOptions: ProductOption[] = useMemo(() => {
    return products.map((p) => {
      const st = activeBranchId ? stockByProductId.get(String(p.id)) : undefined;
      return {
        id: p.id,
        name: p.name,
        sku: p.sku || p.id.slice(0, 8),
        price: p.price,
        available: activeBranchId ? (st ? st.available : 0) : undefined,
      };
    });
  }, [products, stockByProductId, activeBranchId]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const currentStock = useMemo(() => {
    if (!selectedProductId) return { quantity: 0, reserved: 0, available: 0 };
    return stockByProductId.get(String(selectedProductId)) ?? { quantity: 0, reserved: 0, available: 0 };
  }, [stockByProductId, selectedProductId]);

  const parsedQty = useMemo(() => {
    const n = Number(quantity);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }, [quantity]);

  const projectedQuantity = currentStock.quantity + parsedQty;
  const projectedAvailable = currentStock.available + parsedQty;

  const restockMutation = useMutation({
    mutationFn: (payload: AddStockPayload) => inventoryApi.addStock(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inventory", "branch", activeBranchId] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });

  const handleBranchChange = (nextBranchId: string) => {
    setSelectedBranchId(nextBranchId);
    setErrorMsg(null);
    setSuccessMsg(null);
    setFieldErrors((prev) => {
      if (!prev.branchId) return prev;
      const next = { ...prev };
      if (nextBranchId) delete next.branchId;
      return next;
    });
    const nextParams = new URLSearchParams(searchParams);
    if (nextBranchId) {
      nextParams.set("branchId", nextBranchId);
    } else {
      nextParams.delete("branchId");
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleProductChange = (opt: ProductOption | null) => {
    const nextId = opt?.id || "";
    setSelectedProductId(nextId);
    setErrorMsg(null);
    setSuccessMsg(null);
    setFieldErrors((prev) => {
      if (!prev.productId) return prev;
      const next = { ...prev };
      if (nextId) delete next.productId;
      return next;
    });
    const nextParams = new URLSearchParams(searchParams);
    if (nextId) {
      nextParams.set("productId", nextId);
    } else {
      nextParams.delete("productId");
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleQuantityChange = (raw: string) => {
    setQuantity(raw);
    setErrorMsg(null);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (raw.trim() === "") {
        delete next.quantity;
      } else {
        const err = validateQuantityValue(raw);
        if (err) {
          next.quantity = err;
        } else {
          delete next.quantity;
        }
      }
      return next;
    });
  };

  const handleBackToInventory = () => {
    if (openedFromDashboard) {
      navigate("/admin");
      return;
    }
    const query = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : "";
    navigate(`/admin/inventory${query}`);
  };

  const validateStep1 = () => {
    const errors: Record<string, string> = {};
    if (!activeBranch) {
      errors.branchId = "Vui lòng chọn chi nhánh";
    }
    if (!selectedProductId || !selectedProduct) {
      errors.productId = "Vui lòng chọn sản phẩm";
    }
    const qtyError = validateQuantityValue(quantity);
    if (qtyError) {
      errors.quantity = qtyError;
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleNextStep = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (validateStep1()) {
      setCurrentStep(2);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (currentStep === 1) {
      if (validateStep1()) {
        setCurrentStep(2);
      }
      return;
    }
  };

  const handleOpenConfirmSubmit = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!validateStep1()) {
      setCurrentStep(1);
      return;
    }
    setConfirmMode("submit");
  };

  const handleConfirmSubmit = async () => {
    if (!activeBranch || !selectedProductId || !selectedProduct) {
      setConfirmMode(null);
      return;
    }

    const numQty = Number(quantity);
    const beforeQty = currentStock.quantity;
    const afterQty = beforeQty + numQty;

    try {
      await restockMutation.mutateAsync({
        branchId: activeBranch.id,
        productId: selectedProductId,
        quantity: numQty,
      });

      setConfirmMode(null);
      setQuantity("");
      setCurrentStep(1);
      const msg = `Nhập thành công ${numQty} "${selectedProduct.name}"! Tồn kho tại ${activeBranch.name} tăng từ ${beforeQty} lên ${afterQty}.`;
      setSuccessMsg(msg);
      toast.success(msg);
    } catch (err: any) {
      setConfirmMode(null);
      const errMsg = err?.response?.data?.message || err?.message || "Không thể nhập kho. Vui lòng thử lại.";
      const text = Array.isArray(errMsg) ? errMsg.join(", ") : errMsg;
      setErrorMsg(text);
      toast.error(text);
    }
  };

  const isLoadingPage = isLoadingBranches || isLoadingProducts;
  const isSubmitting = restockMutation.isPending;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBackToInventory}
              aria-label={backLabel}
              title={backLabel}
              className="w-10 h-10 rounded-2xl bg-surface hover:bg-surface-soft border border-border flex items-center justify-center text-foreground transition-colors cursor-pointer shrink-0 shadow-2xs"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Nhập Hàng Vào Kho
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted">
            Bổ sung số lượng sản phẩm tại chi nhánh.
          </p>
        </div>
      </div>

      {/* Thanh tiến độ 2 bước — nằm bên trên, căn giữa, không khung bọc ngoài, có hiệu ứng tick động */}
      <StepProgress
        steps={RESTOCK_STEPS}
        currentStep={currentStep}
        onStepClick={(step) => {
          setErrorMsg(null);
          setCurrentStep(step);
        }}
      />

      {/* Main Content */}
      <div className="grid grid-cols-1 gap-6">
        {/* Form Card */}
        <Card className="p-5 sm:p-6 rounded-3xl border border-border shadow-card bg-surface">
          {isLoadingPage ? (
            <div className="space-y-4">
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-1/2 rounded-xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <FormErrorSummary
                errors={fieldErrors}
                order={["branchId", "productId", "quantity"]}
                labels={{
                  branchId: "Chọn chi nhánh",
                  productId: "Chọn sản phẩm",
                  quantity: "Số lượng thêm",
                }}
              />

              {errorMsg && (
                <div className="p-3.5 bg-danger-pastel border border-danger/30 rounded-2xl flex items-center gap-2.5 text-xs text-danger-dark">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="p-3.5 bg-pastel-mint border border-success/30 rounded-2xl flex items-center justify-between gap-3 text-xs text-success-dark font-medium">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{successMsg}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleBackToInventory}
                    className="rounded-xl text-[11px] font-bold h-7 shrink-0 bg-surface border-success/30 text-success-dark hover:bg-pastel-mint"
                  >
                    Về danh sách
                  </Button>
                </div>
              )}

              {/* Bước 1: Nhập liệu */}
              {currentStep === 1 && (
                <div className="space-y-5">
                  {/* Chọn chi nhánh */}
                  <div className="space-y-1.5" data-field="branchId">
                    <Label className="text-xs font-bold text-foreground">Chọn chi nhánh</Label>
                    {isBranchManager ? (
                      <div className="h-9 px-2.5 rounded-xl bg-surface-soft border border-border text-xs font-medium text-foreground flex items-center justify-between">
                        <span>
                          {activeBranch?.name || "Chưa xác định"} ({activeBranch?.id})
                        </span>
                        <Lock className="w-3.5 h-3.5 text-muted" />
                      </div>
                    ) : (
                      <ProductSearchSelect
                        options={branchOptions}
                        value={activeBranchId}
                        onChange={(opt) => handleBranchChange(opt?.id || "")}
                        invalid={Boolean(fieldErrors.branchId)}
                        disabled={isSubmitting}
                        placeholder="Gõ tên hoặc mã chi nhánh để tìm nhanh"
                        emptyLabel="Gõ tên hoặc mã chi nhánh để tìm nhanh"
                        notFoundLabel="Không tìm thấy chi nhánh phù hợp"
                        clearable={true}
                      />
                    )}
                    <FieldError message={fieldErrors.branchId} />
                  </div>

                  {/* Chọn sản phẩm */}
                  <div className="space-y-1.5" data-field="productId">
                    <Label className="text-xs font-bold text-foreground">Chọn sản phẩm</Label>
                    <ProductSearchSelect
                      options={productOptions}
                      value={selectedProductId}
                      onChange={handleProductChange}
                      invalid={Boolean(fieldErrors.productId)}
                      disabled={isSubmitting}
                      placeholder="Gõ tên hoặc mã SKU để tìm nhanh sản phẩm"
                      emptyLabel="Gõ tên hoặc mã SKU để tìm nhanh sản phẩm"
                      clearable={true}
                    />
                    <FieldError message={fieldErrors.productId} />
                  </div>

                  {/* Số lượng thêm */}
                  <div className="space-y-1.5" data-field="quantity">
                    <Label htmlFor="restock-quantity-input" className="text-xs font-bold text-foreground">
                      Số lượng thêm
                    </Label>
                    <Input
                      id="restock-quantity-input"
                      type="number"
                      step={1}
                      value={quantity}
                      onChange={(e) => handleQuantityChange(e.target.value)}
                      disabled={isSubmitting}
                      aria-invalid={Boolean(fieldErrors.quantity) || undefined}
                      className={`text-xs font-medium h-9 rounded-xl ${invalidClass(fieldErrors.quantity)}`}
                      placeholder="Nhập số lượng thêm..."
                    />
                    <FieldError message={fieldErrors.quantity} />
                  </div>
                </div>
              )}

              {/* Bước 2: Xem lại */}
              {currentStep === 2 && activeBranch && selectedProduct && (
                <div className="space-y-4">
                  <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-primary" />
                    <span>Xem lại thông tin nhập kho</span>
                  </div>

                  <div className="rounded-2xl border border-border overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <tbody className="divide-y divide-border/70">
                        <tr className="bg-surface-soft/50">
                          <th className="px-4 py-3 font-semibold text-muted w-44">Chi nhánh</th>
                          <td className="px-4 py-3 font-bold text-foreground">
                            {activeBranch.name}
                          </td>
                        </tr>
                        <tr>
                          <th className="px-4 py-3 font-semibold text-muted">Sản phẩm</th>
                          <td className="px-4 py-3">
                            <p className="font-bold text-foreground">{selectedProduct.name}</p>
                            <p className="text-[11px] font-mono text-muted">
                              SKU: {selectedProduct.sku || selectedProduct.id.slice(0, 8)}
                            </p>
                          </td>
                        </tr>
                        <tr className="bg-surface-soft/50">
                          <th className="px-4 py-3 font-semibold text-muted align-top">Tồn kho hiện tại</th>
                          <td className="px-4 py-3 text-xs text-foreground tabular-nums">
                            {isLoadingInventory ? (
                              <Skeleton className="h-4 w-48" />
                            ) : (
                              <div className="flex flex-col space-y-1">
                                <span>
                                  Tồn thực tế: <strong className="font-semibold text-foreground">{currentStock.quantity}</strong>
                                </span>
                                <span>
                                  Đang giữ chỗ: <strong className="font-semibold text-foreground">{currentStock.reserved}</strong>
                                </span>
                                <span>
                                  Khả dụng: <strong className="font-semibold text-foreground">{currentStock.available}</strong>
                                </span>
                              </div>
                            )}
                          </td>
                        </tr>
                        <tr>
                          <th className="px-4 py-3 font-semibold text-muted">Số lượng thêm</th>
                          <td className="px-4 py-3 text-xs font-semibold text-foreground tabular-nums">
                            {parsedQty}
                          </td>
                        </tr>
                        <tr className="bg-surface-soft/50">
                          <th className="px-4 py-3 font-semibold text-muted align-top">Dự kiến sau nhập</th>
                          <td className="px-4 py-3 text-xs text-foreground tabular-nums">
                            {isLoadingInventory ? (
                              <Skeleton className="h-4 w-48" />
                            ) : (
                              <div className="flex flex-col space-y-1">
                                <span>
                                  Tổng tồn: <strong className="font-semibold text-foreground">{projectedQuantity}</strong>
                                </span>
                                <span>
                                  Khả dụng: <strong className="font-semibold text-foreground">{projectedAvailable}</strong>
                                </span>
                              </div>
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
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
                      key="restock-next-btn"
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
                      key="restock-confirm-btn"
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
                          Đang lưu kho...
                        </>
                      ) : (
                        "Xác nhận"
                      )}
                    </Button>
                  )}
                </div>
              </div>
            </form>
          )}
        </Card>
      </div>

      {/* Popup xác nhận nhập kho */}
      <ConfirmDialog
        open={confirmMode === "submit"}
        title="Xác nhận nhập hàng vào kho"
        description={
          selectedProduct && activeBranch ? (
            <>
              Bạn có chắc muốn thêm <strong className="text-foreground">{parsedQty} món</strong> sản phẩm{" "}
              <strong className="text-foreground">{selectedProduct.name}</strong> vào chi nhánh{" "}
              <strong className="text-foreground">{activeBranch.name}</strong>? Tổng tồn sẽ tăng từ{" "}
              <strong className="text-foreground">{currentStock.quantity}</strong> lên{" "}
              <strong className="text-primary-dark">{projectedQuantity} món</strong>.
            </>
          ) : undefined
        }
        confirmLabel="Xác nhận"
        cancelLabel="Quay lại"
        loading={isSubmitting}
        onConfirm={handleConfirmSubmit}
        onCancel={() => {
          if (!isSubmitting) setConfirmMode(null);
        }}
      />

      {/* Popup xác nhận hủy bỏ */}
      <ConfirmDialog
        open={confirmMode === "cancel"}
        title="Xác nhận hủy bỏ"
        description="Bạn có chắc muốn hủy bỏ và quay lại trang Quản lý tồn kho? Các thông tin chưa lưu sẽ không được giữ lại."
        confirmLabel="Hủy bỏ"
        cancelLabel="Ở lại"
        tone="warning"
        onConfirm={() => {
          setConfirmMode(null);
          handleBackToInventory();
        }}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
}
