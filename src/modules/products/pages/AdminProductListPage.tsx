import { useState, useEffect, useMemo } from "react";
import { useSearchParams, useNavigate, useLocation, Link } from "react-router-dom";
import {
  Package,
  Plus,
  Search,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
  ShieldAlert,
  Eye,
  PauseCircle,
  PlayCircle,
  Pencil,
  RotateCcw,
  ArrowUpDown,
} from "lucide-react";
import { productApi } from "../../../api/productApi";
import { Product, Category } from "../../../types/product";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { useAuthStore } from "../../../store/useAuthStore";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { PageHeader } from "../../../components/admin/PageHeader";
import { RowActionsMenu } from "../../../components/admin/RowActionsMenu";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { ProductSearchSelect } from "../../../components/ui/ProductSearchSelect";
import { FilterSelect, FilterSelectOption } from "../../../components/ui/FilterSelect";
import { getStockSummaries, StockSummary } from "../../../lib/stock";
import { toast } from "../../../store/useToastStore";

type StatusFilter = "ALL" | "ACTIVE" | "INACTIVE";
type ProductSort = "NAME_ASC" | "PRICE_ASC" | "PRICE_DESC";

const PRODUCT_SORT_OPTIONS: readonly FilterSelectOption<ProductSort>[] = [
  { value: "NAME_ASC", label: "Tên A → Z" },
  { value: "PRICE_ASC", label: "Giá thấp → cao" },
  { value: "PRICE_DESC", label: "Giá cao → thấp" },
];

function resolveImageUrl(url?: string): string {
  if (!url) {
    return "https://images.unsplash.com/photo-1548839140-29a749e1bc4e?auto=format&fit=crop&w=150&q=80";
  }
  if (url.startsWith("/uploads/")) {
    const rawApiUrl = import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";
    const origin = rawApiUrl.replace(/\/api\/v1\/?$/, "");
    return `${origin}${url}`;
  }
  return url;
}

export function AdminProductListPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  const navigate = useNavigate();
  const location = useLocation();

  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Bộ lọc từ URL
  const urlSearch = searchParams.get("search") || "";
  // Ô tìm kiếm giữ state riêng: URL được router cập nhật trễ một nhịp, nếu gắn thẳng vào input thì gõ nhanh sẽ rơi chữ.
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const selectedCategory = searchParams.get("category") || "ALL";
  const rawStatus = searchParams.get("status");
  const statusFilter: StatusFilter = rawStatus === "ACTIVE" || rawStatus === "INACTIVE" ? rawStatus : "ALL";
  const rawSort = searchParams.get("sort");
  const sortBy: ProductSort =
    rawSort === "PRICE_ASC" || rawSort === "PRICE_DESC" ? rawSort : "NAME_ASC";
  const pageParam = parseInt(searchParams.get("page") || "1", 10);
  const page = isNaN(pageParam) || pageParam < 1 ? 1 : pageParam;
  const sizeParam = parseInt(searchParams.get("size") || "10", 10);
  const pageSize = [10, 20, 50].includes(sizeParam) ? sizeParam : 10;

  // Tạm ngưng / mở bán lại
  const [statusTarget, setStatusTarget] = useState<Product | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [stockMap, setStockMap] = useState<Record<string, StockSummary>>({});

  // Modal xác nhận xóa
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Toast feedback dùng global toast
  const showToast = (text: string, type: "success" | "error" = "success") => {
    if (type === "error") toast.error(text);
    else toast.success(text);
  };

  const updateSearchParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (
      !value ||
      ((key === "category" || key === "status") && value === "ALL") ||
      (key === "sort" && value === "NAME_ASC") ||
      (key === "page" && value === "1") ||
      (key === "size" && value === "10")
    ) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    // Nếu đổi filter thì reset page về 1
    if (key !== "page") {
      next.delete("page");
    }
    setSearchParams(next, { replace: true });
  };

  // Ghi từ khoá lên URL sau khi ngừng gõ (giống trang Đơn hàng)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery !== urlSearch) updateSearchParam("search", searchQuery);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, searchParams]);

  // URL đổi từ bên ngoài (bấm lại menu, quay lại trang) thì cập nhật ô tìm kiếm
  useEffect(() => {
    setSearchQuery(urlSearch);
  }, [urlSearch]);

  const resetFilters = () => {
    setSearchQuery("");
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const formatPrice = (price: number) => {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
    }).format(price);
  };

  // Tải danh sách sản phẩm và danh mục từ API thật
  const fetchData = async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const [fetchedProducts, fetchedCategories] = await Promise.all([
        productApi.getProducts({ all: true, includeInactive: true }),
        productApi.getCategories(),
      ]);
      setProducts(fetchedProducts || []);
      setCategories(fetchedCategories || []);
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        "Không thể tải danh sách sản phẩm từ máy chủ. Vui lòng thử lại.";
      setFetchError(errMsg);
      setProducts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Hiển thị toast trả về sau khi tạo / sửa sản phẩm từ trang riêng
  useEffect(() => {
    const state = location.state as { toast?: { type: "success" | "error"; text: string } } | null;
    if (state?.toast) {
      showToast(state.toast.text, state.toast.type);
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, [location.state]);

  // Lọc sản phẩm theo tìm kiếm và danh mục
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = products.filter((p) => {
      if (q) {
        const name = (p.name || "").toLowerCase();
        const sku = (p.sku || "").toLowerCase();
        const desc = (p.description || "").toLowerCase();
        const matchesSearch = name.includes(q) || sku.includes(q) || desc.includes(q);
        if (!matchesSearch) return false;
      }

      if (selectedCategory !== "ALL") {
        const catId = p.category?.id || (typeof p.category === "string" ? p.category : "");
        const catSlug = p.category?.slug || "";
        const catName = (p.category?.name || "").toLowerCase();

        const matchesCat =
          catId === selectedCategory ||
          catSlug === selectedCategory ||
          catName === selectedCategory.toLowerCase();

        if (!matchesCat) return false;
      }

      if (statusFilter === "ACTIVE" && p.isActive === false) return false;
      if (statusFilter === "INACTIVE" && p.isActive !== false) return false;

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "PRICE_ASC") return Number(a.price || 0) - Number(b.price || 0);
      if (sortBy === "PRICE_DESC") return Number(b.price || 0) - Number(a.price || 0);
      return (a.name || "").localeCompare(b.name || "", "vi");
    });
    return sorted;
  }, [products, searchQuery, selectedCategory, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedProducts = paginate(filteredProducts, currentPage, pageSize);

  const stats = useMemo(() => {
    const inactive = products.filter((p) => p.isActive === false).length;
    return { total: products.length, active: products.length - inactive, inactive };
  }, [products]);

  // Tồn kho của các sản phẩm đang hiển thị (có cache 30 giây ở lib/stock).
  const pageIdsKey = paginatedProducts.map((p) => p.id).join(",");
  useEffect(() => {
    if (!pageIdsKey) return;
    let cancelled = false;
    getStockSummaries(pageIdsKey.split(",")).then((res) => {
      if (!cancelled) setStockMap((prev) => ({ ...prev, ...res }));
    });
    return () => {
      cancelled = true;
    };
  }, [pageIdsKey]);

  const renderStock = (productId: string) => {
    const s = stockMap[productId];
    if (!s) return <span className="text-muted">...</span>;
    if (!Number.isFinite(s.totalAvailable)) return <span className="text-muted">Không rõ</span>;
    if (s.totalAvailable <= 0) return <span className="font-mono text-danger-dark font-semibold">0</span>;
    return <span className="font-mono text-foreground">{s.totalAvailable}</span>;
  };

  const handleConfirmStatus = async () => {
    if (!statusTarget) return;
    const nextActive = statusTarget.isActive === false;
    setStatusLoading(true);
    try {
      const updated = await productApi.updateProductStatus(statusTarget.id, nextActive);
      setProducts((prev) =>
        prev.map((p) => (p.id === statusTarget.id ? { ...p, ...updated, isActive: nextActive } : p)),
      );
      showToast(
        nextActive
          ? `Đã mở bán lại "${statusTarget.name}".`
          : `Đã tạm ngưng "${statusTarget.name}". Khách hàng sẽ không thấy và không đặt được sản phẩm này.`,
        "success",
      );
      setStatusTarget(null);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Không đổi được trạng thái sản phẩm";
      showToast(Array.isArray(msg) ? msg.join(", ") : msg, "error");
    } finally {
      setStatusLoading(false);
    }
  };

  // Điều hướng tới trang xem chi tiết / thêm mới / chỉnh sửa sản phẩm
  const handleOpenViewPage = (p: Product) => {
    navigate(`/admin/products/${p.id}`);
  };

  const handleOpenCreateModal = () => {
    navigate("/admin/products/new");
  };

  const handleOpenEditModal = (p: Product) => {
    navigate(`/admin/products/${p.id}/edit`);
  };

  // Xác nhận xóa sản phẩm qua DELETE /products/:id
  const handleConfirmDelete = async () => {
    if (!deletingProduct) return;
    setDeleteLoading(true);
    try {
      await productApi.deleteProduct(deletingProduct.id);
      setProducts((prev) => prev.filter((p) => p.id !== deletingProduct.id));
      showToast(`Đã xóa sản phẩm "${deletingProduct.name}" thành công!`, "success");
      setDeletingProduct(null);
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        "Không thể xóa sản phẩm. Có thể sản phẩm đang tồn tại trong đơn hàng hoặc tồn kho.";
      showToast(errMsg, "error");
    } finally {
      setDeleteLoading(false);
    }
  };

  // Kiểm tra quyền ADMIN
  if (!isAdmin) {
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <Card className="p-8 text-center space-y-4 rounded-3xl border-border bg-surface shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-danger-pastel border border-danger/20 flex items-center justify-center text-danger">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Truy cập bị giới hạn</h2>
          <p className="text-sm text-muted">
            Khu vực Quản lý sản phẩm chỉ dành cho vai trò <b className="text-foreground">Quản trị viên (ADMIN)</b> của hệ thống CSM.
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
      <PageHeader
        title="Quản lý sản phẩm"
        subtitle="Quản lý tất cả sản phẩm của cửa hàng"
        actions={
          <Button
            onClick={handleOpenCreateModal}
            className="h-9 flex items-center gap-1.5 rounded-xl text-sm font-semibold"
            aria-label="Thêm sản phẩm mới"
          >
            <Plus className="w-4 h-4" /> Thêm sản phẩm
          </Button>
        }
      />

      {/* 3 Thẻ thống kê nhanh */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5 border border-border shadow-card bg-surface rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-muted text-xs">
            <span className="font-bold">Tổng sản phẩm</span>
            <Package className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-foreground">
            {loading ? <Skeleton className="h-7 w-16" /> : stats.total.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-success/30 shadow-card bg-pastel-mint/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-success-dark text-xs">
            <span className="font-bold">Đang bán</span>
            <CheckCircle2 className="w-4 h-4 text-success-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-success-dark">
            {loading ? <Skeleton className="h-7 w-16" /> : stats.active.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-warning/30 shadow-card bg-warning-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-warning-dark text-xs">
            <span className="font-bold">Tạm ngưng</span>
            <PauseCircle className="w-4 h-4 text-warning-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-warning-dark">
            {loading ? <Skeleton className="h-7 w-16" /> : stats.inactive.toLocaleString("vi-VN")}
          </div>
        </Card>
      </div>

      {/* Bộ lọc trạng thái bên ngoài khung */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none" role="tablist" aria-label="Lọc sản phẩm theo trạng thái">
        {(
          [
            { value: "ALL", label: "Tất cả" },
            { value: "ACTIVE", label: "Đang bán" },
            { value: "INACTIVE", label: "Tạm ngưng" },
          ] as { value: StatusFilter; label: string }[]
        ).map((tab) => {
          const isActive = statusFilter === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => updateSearchParam("status", tab.value)}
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

      {/* Thanh công cụ tìm kiếm và lọc */}
      <Card className="p-4 bg-surface border-border rounded-2xl space-y-4 shadow-2xs">
        <div className="flex flex-wrap gap-2.5 items-center justify-start">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              type="text"
              placeholder="Tìm tên hoặc mã sản phẩm..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-9 rounded-xl text-xs h-10 bg-surface-soft"
              aria-label="Tìm kiếm sản phẩm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-muted hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
                title="Xóa tìm kiếm"
                aria-label="Xóa tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <ProductSearchSelect
            className="w-full sm:w-auto sm:min-w-[210px]"
            options={[{ id: "ALL", name: "Tất cả danh mục" }, ...categories.map((c) => ({ id: c.id, name: c.name }))]}
            value={selectedCategory}
            onChange={(opt) => updateSearchParam("category", opt?.id || "ALL")}
            emptyLabel="Tất cả danh mục"
            placeholder="Gõ tên danh mục để tìm..."
            notFoundLabel="Không tìm thấy danh mục phù hợp"
            clearable={false}
          />

          <FilterSelect
            value={sortBy}
            options={PRODUCT_SORT_OPTIONS}
            onChange={(v) => updateSearchParam("sort", v)}
            ariaLabel="Sắp xếp sản phẩm"
            icon={<ArrowUpDown className="w-3.5 h-3.5 text-muted shrink-0" />}
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!searchQuery.trim() && selectedCategory === "ALL" && statusFilter === "ALL" && sortBy === "NAME_ASC"}
            onClick={resetFilters}
            className="h-10 w-10 p-0 rounded-xl flex items-center justify-center shrink-0"
            aria-label="Đặt lại bộ lọc"
            title="Đặt lại bộ lọc"
          >
            <RotateCcw className="w-4 h-4" />
          </Button>
        </div>

        {/* Trạng thái lỗi tải dữ liệu */}
        {fetchError && !loading && (
          <div className="p-6 rounded-2xl bg-danger-pastel/60 border border-danger/25 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-danger mx-auto" />
            <p className="text-sm font-semibold text-danger-dark">{fetchError}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchData}
              className="rounded-xl border-danger/30 text-danger-dark hover:bg-danger-pastel"
            >
              <RefreshCw className="w-4 h-4 mr-1.5" /> Thử lại
            </Button>
          </div>
        )}

        {/* Bảng dữ liệu sản phẩm */}
        {!fetchError && (
          <div className="relative overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-surface-soft text-muted text-xs font-medium border-b border-border">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Sản phẩm</th>
                  <th className="px-4 py-2.5 font-medium">Danh mục</th>
                  <th className="px-4 py-2.5 font-medium">Giá</th>
                  <th className="px-4 py-2.5 font-medium">Tồn kho</th>
                  <th className="px-4 py-2.5 font-medium">Trạng thái</th>
                  <th className="px-4 py-2.5"><span className="sr-only">Thao tác</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-xl bg-surface-soft border border-border shrink-0" />
                          <div className="space-y-1.5 flex-1">
                            <div className="h-4 bg-surface-soft rounded-md w-3/4" />
                            <div className="h-3 bg-surface-soft rounded-md w-1/2" />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-5 bg-surface-soft rounded-full w-24" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-5 bg-surface-soft rounded w-16" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-5 bg-surface-soft rounded w-10" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-5 bg-surface-soft rounded-full w-20" />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="h-7 bg-surface-soft rounded w-16 ml-auto" />
                      </td>
                    </tr>
                  ))
                ) : filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-muted">
                      <Package className="w-10 h-10 text-muted/60 mx-auto mb-2" />
                      <p className="font-semibold text-foreground">Không tìm thấy sản phẩm nào</p>
                      <p className="text-xs text-muted mt-1">
                        Thử đổi từ khóa tìm kiếm hoặc chọn danh mục khác
                      </p>
                      {(searchQuery || selectedCategory !== "ALL" || statusFilter !== "ALL") && (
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
                  paginatedProducts.map((p) => {
                    const imageSrc = resolveImageUrl(p.images?.[0]);

                    return (
                      <tr key={p.id} className="hover:bg-surface-soft/60 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <img
                              src={imageSrc}
                              alt={p.name}
                              className="w-11 h-11 object-cover rounded-xl border border-border bg-surface-soft shrink-0"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = "none";
                              }}
                            />
                            <div className="min-w-0 max-w-[360px]">
                              <button
                                type="button"
                                onClick={() => handleOpenViewPage(p)}
                                className="block w-full text-left font-medium text-foreground hover:text-primary line-clamp-2 cursor-pointer"
                                title={p.name}
                              >
                                {p.name}
                              </button>
                              <p className="text-xs text-muted font-mono">{p.sku || `SKU-${p.id.slice(0, 6)}`}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-foreground">{p.category?.name || "Hàng tổng hợp"}</td>
                        <td className="px-4 py-3 font-semibold text-foreground tabular-nums whitespace-nowrap">
                          {formatPrice(p.price)}
                        </td>
                        <td className="px-4 py-3 text-xs">{renderStock(p.id)}</td>
                        <td className="px-4 py-3">
                          {p.isActive === false ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-surface-soft text-muted border border-border whitespace-nowrap">
                              Tạm ngưng
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-success-pastel text-success-dark whitespace-nowrap">
                              Đang bán
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end">
                            <RowActionsMenu
                              label={`Thao tác cho ${p.name}`}
                              actions={[
                                { label: "Xem chi tiết", icon: Eye, onClick: () => handleOpenViewPage(p) },
                                { label: "Chỉnh sửa", icon: Pencil, onClick: () => handleOpenEditModal(p) },
                                {
                                  label: p.isActive === false ? "Mở bán lại" : "Tạm ngưng bán",
                                  icon: p.isActive === false ? PlayCircle : PauseCircle,
                                  onClick: () => setStatusTarget(p),
                                },
                                { label: "Xoá sản phẩm…", icon: Trash2, danger: true, onClick: () => setDeletingProduct(p) },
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
        )}

        {/* Phân trang sản phẩm */}
        {!fetchError && !loading && (
          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={filteredProducts.length}
            onPageChange={(p) => updateSearchParam("page", String(p))}
            onPageSizeChange={(size) => updateSearchParam("size", String(size))}
            className="pt-3 border-t border-border"
          />
        )}
      </Card>

      {/* Modal xác nhận xóa sản phẩm */}
      {deletingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fade-in">
          <div className="w-full max-w-md bg-surface border border-border rounded-3xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-danger">
              <div className="w-10 h-10 rounded-2xl bg-danger-pastel border border-danger/25 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-danger" />
              </div>
              <div>
                <h3 className="text-base font-bold text-foreground">Xác nhận xóa sản phẩm</h3>
                <p className="text-xs text-muted">Thao tác này sẽ xóa sản phẩm khỏi danh mục hệ thống</p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-surface-soft border border-border text-xs space-y-1">
              <p>
                <b>Tên sản phẩm:</b> {deletingProduct.name}
              </p>
              <p>
                <b>Mã SKU:</b> <span className="font-mono">{deletingProduct.sku}</span>
              </p>
              <p>
                <b>Giá niêm yết:</b> {formatPrice(deletingProduct.price)}
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-warning-pastel/70 border border-warning/25 text-warning-dark text-xs">
              Lưu ý: Nếu sản phẩm đã phát sinh giao dịch tồn kho hoặc đơn hàng trong quá khứ, máy chủ có thể từ chối xóa để đảm bảo toàn vẹn dữ liệu kế toán.
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeletingProduct(null)}
                disabled={deleteLoading}
                className="rounded-xl text-xs"
              >
                Hủy bỏ
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleConfirmDelete}
                disabled={deleteLoading}
                className="rounded-xl text-xs flex items-center gap-1.5"
              >
                {deleteLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                Xác nhận xóa
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!statusTarget}
        tone={statusTarget?.isActive === false ? "default" : "warning"}
        title={statusTarget?.isActive === false ? `Mở bán lại "${statusTarget?.name}"?` : `Tạm ngưng bán "${statusTarget?.name}"?`}
        description={
          statusTarget?.isActive === false
            ? "Sản phẩm sẽ hiện lại ở cửa hàng và khách hàng đặt mua được."
            : "Sản phẩm sẽ bị ẩn khỏi cửa hàng và khách hàng không đặt mua được cho tới khi mở bán lại. Tồn kho vẫn được giữ nguyên."
        }
        confirmLabel={statusTarget?.isActive === false ? "Mở bán lại" : "Tạm ngưng"}
        loading={statusLoading}
        onConfirm={handleConfirmStatus}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}

export default AdminProductListPage;
