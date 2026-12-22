import { useState, useMemo, useEffect } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Search,
  SlidersHorizontal,
  RotateCcw,
  AlertCircle,
  MapPin,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  List,
  X,
  Check,
  Filter,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { ProductCard } from "../components/ProductCard";
import { QuickViewModal } from "../components/QuickViewModal";
import { productApi } from "../../../api/productApi";
import { inventoryApi } from "../../../api/inventoryApi";
import { flashSaleApi, formatFlashSaleDiscount } from "../../../api/flashSaleApi";
import { useBranchStore } from "../../../store/useBranchStore";
import { useActiveBranchId } from "../../../hooks/useActiveBranchId";
import { Input } from "../../../components/ui/Input";
import { Button } from "../../../components/ui/Button";
import { Skeleton } from "../../../components/ui/Skeleton";
import { PromoBannerStrip } from "../../../components/storefront/PromoBannerStrip";
import { Product } from "../../../types/product";

type SortOption = "default" | "newest" | "price-asc" | "price-desc" | "name-asc";
type PriceRangeOption = "all" | "under-50k" | "50k-100k" | "100k-200k" | "above-200k";

const ITEMS_PER_PAGE = 50;
const SIDEBAR_CATEGORY_LIMIT = 6;

function normalizeVietnamese(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

const PRICE_RANGES: { id: PriceRangeOption; label: string }[] = [
  { id: "all", label: "Tất cả mức giá" },
  { id: "under-50k", label: "Dưới 50.000₫" },
  { id: "50k-100k", label: "50.000₫ - 100.000₫" },
  { id: "100k-200k", label: "100.000₫ - 200.000₫" },
  { id: "above-200k", label: "Trên 200.000₫" },
];

export function ProductListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCategory = searchParams.get("category");
  const urlFilter = searchParams.get("filter");
  const urlSort = searchParams.get("sort") as SortOption | null;
  const urlQuery = searchParams.get("q") || "";

  const [searchInput, setSearchInput] = useState(urlQuery);
  const [debouncedSearch, setDebouncedSearch] = useState(urlQuery);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(urlCategory);
  const [priceRange, setPriceRange] = useState<PriceRangeOption>("all");
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>(
    urlSort && ["default", "newest", "price-asc", "price-desc", "name-asc"].includes(urlSort)
      ? urlSort
      : "default"
  );
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);

  // Quick View Modal State
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  // Mobile Filter Drawer State
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  // Category Picker Modal State (kiểu bảng chọn danh mục nhiều cột như Điện Máy Xanh)
  const [isCategoryPickerOpen, setIsCategoryPickerOpen] = useState(false);
  const [categorySearch, setCategorySearch] = useState("");

  const { selectedBranch, openModal } = useBranchStore();
  const shouldReduceMotion = useReducedMotion();

  // Đồng bộ search input & sort khi param trên URL thay đổi
  useEffect(() => {
    const q = searchParams.get("q") || "";
    setSearchInput(q);
    setDebouncedSearch(q);
    const s = searchParams.get("sort") as SortOption | null;
    if (s && ["default", "newest", "price-asc", "price-desc", "name-asc"].includes(s)) {
      setSortBy(s);
    } else if (!s) {
      setSortBy("default");
    }
  }, [searchParams]);

  // Debounce search query 300ms và đồng bộ lên URL searchParams
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setVisibleCount(ITEMS_PER_PAGE);

      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        const currentQ = next.get("q") || "";
        const targetQ = searchInput.trim();
        if (currentQ !== targetQ) {
          if (targetQ) {
            next.set("q", targetQ);
          } else {
            next.delete("q");
          }
          return next;
        }
        return prev;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, setSearchParams]);

  // 1. Fetch categories
  const { data: categories = [], isLoading: isLoadingCategories } = useQuery({
    queryKey: ["categories"],
    queryFn: productApi.getCategories,
  });

  // Đồng bộ category từ URL param (hỗ trợ cả ID hoặc tên danh mục, vd: ?category=Đồ uống)
  useEffect(() => {
    if (!urlCategory) {
      setSelectedCategory(null);
      return;
    }
    const matchedById = categories.find((c) => c.id === urlCategory);
    if (matchedById) {
      setSelectedCategory(matchedById.id);
      return;
    }
    const normalized = urlCategory.trim().toLowerCase();
    const matchedByName = categories.find((c) => c.name.toLowerCase().includes(normalized));
    if (matchedByName) {
      setSelectedCategory(matchedByName.id);
    } else {
      setSelectedCategory(urlCategory);
    }
  }, [urlCategory, categories]);

  const {
    data: products = [],
    isLoading: isLoadingProducts,
    isError: isErrorProducts,
    refetch: refetchProducts,
  } = useQuery({
    queryKey: ["products"],
    queryFn: () => productApi.getProducts(),
  });

  const { data: flashSaleData } = useQuery({
    queryKey: ["active-flash-sale"],
    queryFn: flashSaleApi.getActiveOrUpcoming,
    refetchInterval: 30000,
  });

  const activeBranchId = useActiveBranchId();
  const { data: branchInventory = [] } = useQuery({
    queryKey: ["inventory", "branch", activeBranchId],
    queryFn: () => inventoryApi.getInventoryByBranch(activeBranchId),
    enabled: !!activeBranchId,
  });

  const stockMap = useMemo(() => {
    const map = new Map<string, number>();
    branchInventory.forEach((item) => {
      const avail = item.available ?? Math.max(0, (Number(item.quantity) || 0) - (Number(item.reserved_quantity) || 0));
      if (item.product_id) map.set(String(item.product_id), avail);
      if (item.sku) map.set(String(item.sku), avail);
    });
    return map;
  }, [branchInventory]);

  const activeFlashSaleMap = useMemo(() => {
    const map = new Map<
      string,
      {
        salePrice: number;
        soldCount: number;
        quantityLimit: number;
        isSoldOut: boolean;
        endTime?: string;
        discountLabel: string;
      }
    >();
    if (flashSaleData?.status === "ACTIVE" && flashSaleData.items) {
      for (const item of flashSaleData.items) {
        const sale = Number(item.sale_price);
        const sold = Number(item.sold_count) || 0;
        const limit = Number(item.quantity_limit) || 0;
        const isSoldOut = limit > 0 && sold >= limit;
        if (sale > 0) {
          map.set(String(item.product_id), {
            salePrice: sale,
            soldCount: sold,
            quantityLimit: limit,
            isSoldOut,
            discountLabel: formatFlashSaleDiscount(item),
            endTime: flashSaleData.endDateTime || flashSaleData.endTime || flashSaleData.campaign?.end_time,
          });
        }
      }
    }
    return map;
  }, [flashSaleData]);

  const productsWithFlashSale = useMemo(() => {
    if (activeFlashSaleMap.size === 0) return products;
    return products.map((product) => {
      const fs = activeFlashSaleMap.get(String(product.id));
      if (fs) {
        if (!fs.isSoldOut && fs.salePrice > 0 && fs.salePrice < product.price) {
          return {
            ...product,
            discountPrice: fs.salePrice,
            flashSaleMeta: {
              soldCount: fs.soldCount,
              quantityLimit: fs.quantityLimit,
              endTime: fs.endTime,
              isSoldOut: false,
              discountLabel: fs.discountLabel,
            },
          };
        }
        return {
          ...product,
          discountPrice: undefined,
          flashSaleMeta: {
            soldCount: fs.soldCount,
            quantityLimit: fs.quantityLimit,
            endTime: fs.endTime,
            isSoldOut: true,
          },
        };
      }
      return product;
    });
  }, [products, activeFlashSaleMap]);

  const filteredProducts = useMemo(() => {
    let result = productsWithFlashSale.filter((product) => {
      const matchesSearch =
        product.name.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
        (product.sku && product.sku.toLowerCase().includes(debouncedSearch.toLowerCase()));

      const matchesCategory = selectedCategory ? product.category.id === selectedCategory : true;

      let matchesSpecialFilter = true;
      if (urlFilter === "late-night") {
        const catName = (product.category?.name || "").toLowerCase();
        const prodName = product.name.toLowerCase();
        const lateNightKeywords = [
          "mì",
          "xúc xích",
          "bánh bao",
          "cơm nắm",
          "onigiri",
          "snack",
          "khoai tây",
          "bắp rang",
          "tăng lực",
          "cà phê",
          "bánh mì",
        ];
        matchesSpecialFilter =
          catName.includes("thức ăn nhanh") ||
          catName.includes("snack") ||
          lateNightKeywords.some((kw) => prodName.includes(kw));
      }

      const effectivePrice = product.discountPrice || product.price;
      let matchesPrice = true;
      if (priceRange === "under-50k") {
        matchesPrice = effectivePrice < 50000;
      } else if (priceRange === "50k-100k") {
        matchesPrice = effectivePrice >= 50000 && effectivePrice <= 100000;
      } else if (priceRange === "100k-200k") {
        matchesPrice = effectivePrice >= 100000 && effectivePrice <= 200000;
      } else if (priceRange === "above-200k") {
        matchesPrice = effectivePrice > 200000;
      }

      const available = stockMap.get(String(product.id)) ?? (product.sku ? stockMap.get(String(product.sku)) : undefined) ?? product.stock;
      const matchesInStock = onlyInStock ? available > 0 : true;

      return matchesSearch && matchesCategory && matchesSpecialFilter && matchesPrice && matchesInStock;
    });

    if (sortBy === "newest") {
      result = [...result].sort((a, b) => {
        if (a.createdAt && b.createdAt) {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return b.id.localeCompare(a.id);
      });
    } else if (sortBy === "price-asc") {
      result = [...result].sort((a, b) => (a.discountPrice || a.price) - (b.discountPrice || b.price));
    } else if (sortBy === "price-desc") {
      result = [...result].sort((a, b) => (b.discountPrice || b.price) - (a.discountPrice || a.price));
    } else if (sortBy === "name-asc") {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name, "vi"));
    }

    return result;
  }, [productsWithFlashSale, debouncedSearch, selectedCategory, urlFilter, priceRange, onlyInStock, stockMap, sortBy]);

  // Phân trang
  const displayedProducts = filteredProducts.slice(0, visibleCount);
  const hasMore = visibleCount < filteredProducts.length;

  // Tính số bộ lọc đang áp dụng
  const activeFilterCount =
    (selectedCategory ? 1 : 0) +
    (urlFilter ? 1 : 0) +
    (priceRange !== "all" ? 1 : 0) +
    (onlyInStock ? 1 : 0) +
    (debouncedSearch ? 1 : 0);

  const handleClearSpecialFilter = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("filter");
      return next;
    });
  };

  // Đóng bảng chọn danh mục khi nhấn Escape
  useEffect(() => {
    if (!isCategoryPickerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsCategoryPickerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCategoryPickerOpen]);

  // Đếm số lượng sản phẩm theo từng danh mục 1 lần
  const categoryCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const cid = p.category?.id;
      if (cid) map.set(cid, (map.get(cid) || 0) + 1);
    }
    return map;
  }, [products]);

  // Danh mục rút gọn trên sidebar (tối đa SIDEBAR_CATEGORY_LIMIT, luôn giữ danh mục đang chọn nếu nằm ngoài top)
  const visibleSidebarCategories = useMemo(() => {
    const top = categories.slice(0, SIDEBAR_CATEGORY_LIMIT);
    if (selectedCategory && !top.some((c) => c.id === selectedCategory)) {
      const activeCat = categories.find((c) => c.id === selectedCategory);
      if (activeCat) {
        return [...top.slice(0, SIDEBAR_CATEGORY_LIMIT - 1), activeCat];
      }
    }
    return top;
  }, [categories, selectedCategory]);

  const hiddenCategoryCount = Math.max(0, categories.length - visibleSidebarCategories.length);

  // Lọc danh mục trong bảng chọn theo từ khóa (hỗ trợ có dấu & không dấu)
  const filteredPickerCategories = useMemo(() => {
    const q = normalizeVietnamese(categorySearch.trim());
    if (!q) return categories;
    return categories.filter((c) => normalizeVietnamese(c.name).includes(q));
  }, [categories, categorySearch]);

  const handleCategorySelect = (catId: string | null) => {
    setSelectedCategory(catId);
    setVisibleCount(ITEMS_PER_PAGE);
    setIsCategoryPickerOpen(false);
    setCategorySearch("");
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (catId) {
        next.set("category", catId);
      } else {
        next.delete("category");
      }
      return next;
    });
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setSelectedCategory(null);
    setPriceRange("all");
    setOnlyInStock(false);
    setSortBy("default");
    setVisibleCount(ITEMS_PER_PAGE);
    setSearchParams({});
    setIsMobileFilterOpen(false);
  };

  const isLoading = isLoadingCategories || isLoadingProducts;

  // Nội dung bộ lọc dùng chung cho cả Sidebar Desktop và Drawer Mobile
  const filterControls = (
    <div className="space-y-6">
      {/* Search Input */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted mb-2.5 flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5 text-primary" />
          Tìm kiếm
        </h3>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
          <Input
            type="text"
            placeholder="Tên hoặc mã SKU..."
            className="pl-9 rounded-2xl bg-surface-soft text-xs"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
      </div>

      {/* Khoảng giá */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted mb-2.5 flex items-center justify-between">
          <span>Khoảng giá</span>
          {priceRange !== "all" && (
            <button
              onClick={() => setPriceRange("all")}
              className="text-[10px] text-primary hover:underline font-normal"
            >
              Đặt lại
            </button>
          )}
        </h3>
        <div className="space-y-1">
          {PRICE_RANGES.map((range) => {
            const isSelected = priceRange === range.id;
            return (
              <button
                key={range.id}
                onClick={() => setPriceRange(range.id)}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition-all ${
                  isSelected
                    ? "bg-primary-tint text-primary-dark font-bold border border-primary/25"
                    : "text-muted hover:bg-surface-soft hover:text-foreground"
                }`}
              >
                <span>{range.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tình trạng kho */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted mb-2.5">
          Tình trạng hàng
        </h3>
        <label className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-surface-soft border border-border/60 cursor-pointer hover:bg-surface-soft/80 transition-colors">
          <input
            type="checkbox"
            checked={onlyInStock}
            onChange={(e) => setOnlyInStock(e.target.checked)}
            className="w-4 h-4 rounded text-primary focus:ring-primary border-border cursor-pointer"
          />
          <span className="text-xs font-semibold text-foreground">
            Chỉ xem sản phẩm còn hàng
          </span>
        </label>
      </div>

      {/* Danh mục */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-muted mb-2.5 flex items-center justify-between">
          <span>Danh mục hàng</span>
          {selectedCategory && (
            <button
              onClick={() => handleCategorySelect(null)}
              className="text-[10px] text-primary hover:underline font-normal"
            >
              Xem tất cả
            </button>
          )}
        </h3>
        <ul className="space-y-1">
          <li>
            <button
              onClick={() => handleCategorySelect(null)}
              className={`text-xs w-full text-left px-3 py-2 rounded-xl transition-all ${
                selectedCategory === null
                  ? "bg-primary-tint text-primary-dark font-bold border border-primary/25 shadow-xs"
                  : "text-muted hover:bg-surface-soft hover:text-foreground"
              }`}
            >
              Tất cả danh mục ({products.length})
            </button>
          </li>
          {visibleSidebarCategories.map((cat) => {
            const count = categoryCountMap.get(cat.id) || 0;
            const isSelected = selectedCategory === cat.id;
            return (
              <li key={cat.id}>
                <button
                  onClick={() => handleCategorySelect(cat.id)}
                  className={`text-xs w-full text-left px-3 py-2 rounded-xl transition-all flex items-center justify-between ${
                    isSelected
                      ? "bg-primary-tint text-primary-dark font-bold border border-primary/25 shadow-xs"
                      : "text-muted hover:bg-surface-soft hover:text-foreground"
                  }`}
                >
                  <span className="truncate">{cat.name}</span>
                  <span className="text-[10px] ml-2">({count})</span>
                </button>
              </li>
            );
          })}
        </ul>
        {hiddenCategoryCount > 0 && (
          <button
            type="button"
            onClick={() => setIsCategoryPickerOpen(true)}
            className="mt-2 w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-primary bg-primary-tint/50 hover:bg-primary-tint border border-primary/20 transition-all cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Xem thêm ({hiddenCategoryCount} danh mục)</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Reset button */}
      {activeFilterCount > 0 && (
        <Button
          variant="outline"
          size="sm"
          onClick={handleResetFilters}
          className="w-full rounded-2xl gap-1.5 text-xs font-semibold text-danger hover:text-danger hover:bg-danger-pastel/40 border-danger/25"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Xoá tất cả bộ lọc ({activeFilterCount})</span>
        </Button>
      )}
    </div>
  );

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* ================= DESKTOP SIDEBAR FILTERS ================= */}
        <aside className="hidden lg:block w-64 flex-shrink-0">
          <div className="sticky top-24 max-h-[calc(100vh-7rem)] flex flex-col bg-surface p-5 rounded-3xl border border-border shadow-card">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-border/80 shrink-0">
              <span className="text-sm font-bold text-foreground flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-primary" />
                Bộ lọc tìm kiếm
              </span>
              {activeFilterCount > 0 && (
                <span className="w-5 h-5 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </div>
            <div className="overflow-y-auto flex-1 pr-1 overscroll-contain">
              {filterControls}
            </div>
          </div>
        </aside>

        {/* ================= MAIN PRODUCT AREA ================= */}
        <main className="flex-1 min-w-0">
          <PromoBannerStrip placement="PRODUCTS_TOP" className="mb-6" />
          {/* Top Controls: Title, Mobile filter button, View toggle & Sort */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/80">
            <div>
              <h1 className="text-2xl font-extrabold text-foreground tracking-tight">
                {selectedCategory
                  ? categories.find((c) => c.id === selectedCategory)?.name || "Danh mục đã chọn"
                  : "Tất cả sản phẩm"}
              </h1>
              <p className="text-xs text-muted mt-1 flex items-center gap-1.5 flex-wrap">
                <span>Hiển thị {displayedProducts.length} trên tổng số {filteredProducts.length} sản phẩm</span>
              </p>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {/* Mobile Filter Button */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsMobileFilterOpen(true)}
                className="lg:hidden rounded-2xl gap-2 text-xs font-semibold bg-surface border-border shadow-xs"
              >
                <Filter className="w-3.5 h-3.5 text-primary" />
                <span>Bộ lọc</span>
                {activeFilterCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-primary text-white text-[9px] font-bold flex items-center justify-center">
                    {activeFilterCount}
                  </span>
                )}
              </Button>

              {/* View Mode Toggle (Grid / List) */}
              <div className="flex items-center bg-surface-soft p-1 rounded-2xl border border-border/80 shadow-xs">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`p-1.5 rounded-xl transition-all ${
                    viewMode === "grid"
                      ? "bg-surface text-primary shadow-xs font-bold"
                      : "text-muted hover:text-foreground"
                  }`}
                  title="Chế độ hiển thị dạng lưới"
                  aria-label="Chế độ hiển thị dạng lưới"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={`p-1.5 rounded-xl transition-all ${
                    viewMode === "list"
                      ? "bg-surface text-primary shadow-xs font-bold"
                      : "text-muted hover:text-foreground"
                  }`}
                  title="Chế độ hiển thị danh sách"
                  aria-label="Chế độ hiển thị danh sách"
                >
                  <List className="w-4 h-4" />
                </button>
              </div>

              {/* Sort Dropdown */}
              <div className="relative">
                <select
                  aria-label="Sắp xếp sản phẩm"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="appearance-none pl-3.5 pr-8 py-2 rounded-2xl border border-border bg-surface text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer shadow-xs"
                >
                  <option value="default">Sắp xếp: Mặc định</option>
                  <option value="newest">Sắp xếp: Mới nhất</option>
                  <option value="price-asc">Giá: Thấp đến Cao</option>
                  <option value="price-desc">Giá: Cao đến Thấp</option>
                  <option value="name-asc">Tên: A-Z</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Active filter badges strip */}
          {activeFilterCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 mb-6">
              <span className="text-xs text-muted font-medium">Đang lọc:</span>
              {debouncedSearch && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-surface border border-border text-xs text-foreground shadow-xs">
                  Từ khoá: &ldquo;{debouncedSearch}&rdquo;
                  <button onClick={() => setSearchInput("")} className="hover:text-danger">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {urlFilter === "late-night" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-700 shadow-xs">
                  🌙 Món ăn khuya tiện lợi
                  <button onClick={handleClearSpecialFilter} className="hover:text-danger">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {selectedCategory && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-surface border border-border text-xs text-foreground shadow-xs">
                  {categories.find((c) => c.id === selectedCategory)?.name}
                  <button onClick={() => handleCategorySelect(null)} className="hover:text-danger">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {priceRange !== "all" && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-surface border border-border text-xs text-foreground shadow-xs">
                  {PRICE_RANGES.find((r) => r.id === priceRange)?.label}
                  <button onClick={() => setPriceRange("all")} className="hover:text-danger">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              {onlyInStock && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-surface border border-border text-xs text-foreground shadow-xs">
                  Còn hàng
                  <button onClick={() => setOnlyInStock(false)} className="hover:text-danger">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              )}
              <button
                onClick={handleResetFilters}
                className="text-xs text-danger font-semibold hover:underline ml-2"
              >
                Xoá tất cả
              </button>
            </div>
          )}

          {isLoading ? (
            <div
              className={
                viewMode === "grid"
                  ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
                  : "space-y-4"
              }
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                <div key={i} className="rounded-3xl border border-border bg-surface p-4 space-y-4">
                  <Skeleton className="aspect-square w-full rounded-2xl" />
                  <Skeleton className="h-4 w-3/4 rounded-md" />
                  <Skeleton className="h-4 w-1/2 rounded-md" />
                  <div className="pt-2 flex justify-between items-center">
                    <Skeleton className="h-5 w-20 rounded-md" />
                    <Skeleton className="h-9 w-9 rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          ) : isErrorProducts ? (
            /* Error State */
            <div className="text-center py-16 bg-surface rounded-3xl border border-danger/25 p-8 shadow-card">
              <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-danger-pastel flex items-center justify-center text-danger-dark">
                <AlertCircle className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-foreground mb-1">Không thể tải danh sách sản phẩm</h3>
              <p className="text-xs text-muted max-w-sm mx-auto mb-6">
                Đã xảy ra lỗi khi kết nối tới Product Service. Vui lòng thử lại.
              </p>
              <Button onClick={() => refetchProducts()} className="rounded-2xl gap-2 shadow-sm">
                <RotateCcw className="w-4 h-4" />
                Thử lại ngay
              </Button>
            </div>
          ) : filteredProducts.length > 0 ? (
            /* Product Content */
            <>
              <motion.div
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className={
                  viewMode === "grid"
                    ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 items-stretch"
                    : "flex flex-col gap-4"
                }
              >
                {displayedProducts.map((product) => {
                  const availableStock = stockMap.get(String(product.id)) ?? (product.sku ? stockMap.get(String(product.sku)) : undefined);
                  return (
                    <ProductCard
                      key={product.id}
                      product={product}
                      availableStock={availableStock}
                      branchName={selectedBranch?.name}
                      viewMode={viewMode}
                      onQuickView={(p) => setQuickViewProduct(p)}
                    />
                  );
                })}
              </motion.div>

              {/* Load More Button */}
              {hasMore && (
                <div className="mt-10 text-center">
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => setVisibleCount((prev) => prev + ITEMS_PER_PAGE)}
                    className="rounded-2xl px-8 bg-surface hover:bg-primary-tint/50 border-primary/30 text-primary-dark font-semibold shadow-xs text-xs sm:text-sm"
                  >
                    Xem thêm sản phẩm (còn {filteredProducts.length - visibleCount} món)
                  </Button>
                </div>
              )}
            </>
          ) : (
            /* Empty State */
            <div className="text-center py-20 bg-surface rounded-3xl border border-border shadow-card p-8">
              <div className="w-16 h-16 mx-auto mb-4 rounded-3xl bg-primary-tint/70 flex items-center justify-center text-3xl shadow-xs">
                🔍
              </div>
              <h3 className="text-base font-bold text-foreground mb-1">Không tìm thấy sản phẩm nào</h3>
              <p className="text-xs text-muted max-w-xs mx-auto mb-6">
                Không có sản phẩm nào phù hợp với các tiêu chí bộ lọc đã chọn. Hãy thử nới lỏng bộ lọc.
              </p>
              <Button
                variant="soft"
                onClick={handleResetFilters}
                className="rounded-2xl gap-2 font-semibold shadow-xs text-xs"
              >
                <RotateCcw className="w-4 h-4" />
                Đặt lại bộ lọc
              </Button>
            </div>
          )}
        </main>
      </div>

      {/* ================= MOBILE FILTER DRAWER ================= */}
      <AnimatePresence>
        {isMobileFilterOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileFilterOpen(false)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            />

            {/* Slide-in Drawer */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="relative ml-auto w-full max-w-xs bg-surface h-full shadow-2xl z-10 flex flex-col"
            >
              <div className="p-4 border-b border-border flex items-center justify-between">
                <span className="font-bold text-foreground text-sm flex items-center gap-2">
                  <Filter className="w-4 h-4 text-primary" />
                  Bộ lọc sản phẩm
                </span>
                <button
                  onClick={() => setIsMobileFilterOpen(false)}
                  className="w-8 h-8 rounded-full bg-surface-soft flex items-center justify-center text-muted hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto flex-1">
                {filterControls}
              </div>

              <div className="p-4 border-t border-border bg-surface-soft flex gap-2">
                <Button
                  className="w-full rounded-2xl text-xs font-bold"
                  onClick={() => setIsMobileFilterOpen(false)}
                >
                  Áp dụng ({filteredProducts.length} sản phẩm)
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ================= CATEGORY PICKER MODAL (KIỂU ĐIỆN MÁY XANH) ================= */}
      <AnimatePresence>
        {isCategoryPickerOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCategoryPickerOpen(false)}
              className="fixed inset-0 bg-black/45 backdrop-blur-xs"
            />

            {/* Multi-column Category Picker Panel */}
            <motion.div
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative z-10 w-full max-w-3xl bg-surface rounded-3xl border border-border shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3 bg-surface-soft/50">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-primary-tint flex items-center justify-center text-primary">
                    <LayoutGrid className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-bold text-foreground">
                      Tất cả danh mục hàng ({categories.length})
                    </h2>
                    <p className="text-[11px] text-muted">
                      Chọn nhanh danh mục để lọc sản phẩm
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCategoryPickerOpen(false)}
                  aria-label="Đóng bảng chọn danh mục"
                  className="w-8 h-8 rounded-full bg-surface border border-border flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-soft transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search Bar */}
              <div className="px-5 pt-4 pb-3 border-b border-border/60">
                <div className="relative">
                  <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={categorySearch}
                    onChange={(e) => setCategorySearch(e.target.value)}
                    placeholder="Tìm nhanh danh mục (ví dụ: đồ uống, snack, sữa...)"
                    autoFocus
                    className="w-full pl-10 pr-9 py-2.5 text-xs sm:text-sm rounded-2xl bg-surface-soft border border-border focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 text-foreground placeholder:text-muted"
                  />
                  {categorySearch && (
                    <button
                      type="button"
                      onClick={() => setCategorySearch("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Multi-column Category Grid */}
              <div className="p-5 overflow-y-auto flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {!categorySearch.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        handleCategorySelect(null);
                        setIsMobileFilterOpen(false);
                      }}
                      className={`text-left px-3.5 py-3 rounded-2xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                        selectedCategory === null
                          ? "bg-primary-tint text-primary-dark font-bold border-primary/40 shadow-xs"
                          : "bg-surface hover:bg-surface-soft text-foreground border-border/80 hover:border-primary/30"
                      }`}
                    >
                      <span className="text-xs sm:text-[13px] leading-snug">Tất cả danh mục</span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface border border-border/60 text-muted">
                          {products.length}
                        </span>
                        {selectedCategory === null && <Check className="w-3.5 h-3.5 text-primary" />}
                      </span>
                    </button>
                  )}

                  {filteredPickerCategories.map((cat) => {
                    const count = categoryCountMap.get(cat.id) || 0;
                    const isSelected = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          handleCategorySelect(cat.id);
                          setIsMobileFilterOpen(false);
                        }}
                        className={`text-left px-3.5 py-3 rounded-2xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                          isSelected
                            ? "bg-primary-tint text-primary-dark font-bold border-primary/40 shadow-xs"
                            : "bg-surface hover:bg-surface-soft text-foreground border-border/80 hover:border-primary/30"
                        }`}
                      >
                        <span className="text-xs sm:text-[13px] leading-snug line-clamp-2">
                          {cat.name}
                        </span>
                        <span className="flex items-center gap-1 shrink-0">
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-soft text-muted">
                            {count}
                          </span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-primary" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {filteredPickerCategories.length === 0 && (
                  <div className="py-10 text-center text-xs text-muted">
                    Không tìm thấy danh mục phù hợp với &ldquo;{categorySearch}&rdquo;.
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ================= QUICK VIEW MODAL ================= */}
      <QuickViewModal
        product={quickViewProduct}
        isOpen={!!quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        availableStock={quickViewProduct ? stockMap.get(quickViewProduct.id) : undefined}
        branchName={selectedBranch?.name}
      />
    </div>
  );
}

