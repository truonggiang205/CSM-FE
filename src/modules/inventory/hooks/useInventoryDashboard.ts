import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { inventoryApi } from "../../../api/inventoryApi";
import { branchApi } from "../../../api/branchApi";
import { productApi } from "../../../api/productApi";
import { useAuthStore } from "../../../store/useAuthStore";
import { AddStockPayload, StockStats } from "../../../types/inventory";

export type StockFilterStatus = "ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export function useInventoryDashboard() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();

  const isBranchManager = user?.role === "BRANCH_MANAGER";
  const isStaff = user?.role === "STAFF";
  // Quản lý và nhân viên bị khoá vào đúng chi nhánh được phân công
  const isBranchScoped = isBranchManager || isStaff;
  // Nhân viên chỉ xem tồn kho, việc nhập kho do quản lý chi nhánh / admin thực hiện
  const canRestock = user?.role === "ADMIN" || isBranchManager;
  const defaultBranchId = isBranchScoped && user?.branch_id ? user.branch_id : "br-01";

  const [selectedBranchId, setSelectedBranchId] = useState<string>(defaultBranchId);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StockFilterStatus>("ALL");
  const [sortField, setSortField] = useState<"name" | "quantity" | "available">("available");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");

  // 1. Lấy danh sách chi nhánh
  const { data: branches = [], isLoading: isLoadingBranches } = useQuery({
    queryKey: ["branches"],
    queryFn: branchApi.getBranches,
  });

  // 2. Lấy danh sách sản phẩm để làm giàu thông tin tên/SKU/ảnh
  const { data: products = [], isLoading: isLoadingProducts } = useQuery({
    queryKey: ["products"],
    queryFn: () => productApi.getProducts(),
    staleTime: 60000,
  });

  // Map product_id & sku -> Product
  const productMap = useMemo(() => {
    const map = new Map<string, any>();
    products.forEach((p) => {
      if (p.id) map.set(String(p.id), p);
      if (p.sku) map.set(String(p.sku), p);
    });
    return map;
  }, [products]);

  // Đảm bảo activeBranchId hợp lệ
  const userBranchId = user?.branch_id;
  const activeBranchId = useMemo(() => {
    if (isBranchScoped && userBranchId) {
      return userBranchId;
    }
    return selectedBranchId || (branches[0]?.id ?? "br-01");
  }, [isBranchScoped, userBranchId, selectedBranchId, branches]);

  // 3. Lấy tồn kho của chi nhánh
  const {
    data: rawInventory = [],
    isLoading: isLoadingInventory,
    isError: isErrorInventory,
    refetch: refetchInventory,
  } = useQuery({
    queryKey: ["inventory", "branch", activeBranchId],
    queryFn: () => inventoryApi.getInventoryByBranch(activeBranchId),
    enabled: !!activeBranchId,
  });

  // Làm giàu dữ liệu tồn kho với thông tin Product
  const enrichedInventory = useMemo(() => {
    return rawInventory.map((item) => {
      const prodId = String(item.product_id || "");
      const prod = productMap.get(prodId) || (item.sku ? productMap.get(String(item.sku)) : undefined);
      const available = Math.max(0, (Number(item.quantity) || 0) - (Number(item.reserved_quantity) || 0));

      // Ưu tiên: Tên thật từ Product catalog -> Tên lưu kèm -> Tên mặc định đẹp
      const finalName =
        prod?.name ||
        item.product_name ||
        (item.sku ? `Sản phẩm [${item.sku}]` : (prodId ? `Sản phẩm ${prodId.slice(0, 8)}` : "Sản phẩm CSM"));

      return {
        ...item,
        quantity: Number(item.quantity) || 0,
        reserved_quantity: Number(item.reserved_quantity) || 0,
        available,
        product_name: finalName,
        sku: item.sku || prod?.sku || `SKU-${prodId.slice(0, 6)}`,
        price: item.price || prod?.price || 0,
        image_url: prod?.images?.[0] || (item as any).image_url,
      };
    });
  }, [rawInventory, productMap]);

  // Tính toán số liệu thống kê (Stats Cards)
  const stats: StockStats = useMemo(() => {
    let totalQuantity = 0;
    let totalReserved = 0;
    let lowStockSkus = 0;
    let outOfStockSkus = 0;

    enrichedInventory.forEach((item) => {
      totalQuantity += item.quantity;
      totalReserved += item.reserved_quantity;
      if (item.available <= 0) {
        outOfStockSkus += 1;
      } else if (item.available <= 5) {
        lowStockSkus += 1;
      }
    });

    return {
      totalSkus: enrichedInventory.length,
      totalQuantity,
      lowStockSkus,
      outOfStockSkus,
      totalReserved,
    };
  }, [enrichedInventory]);

  // Dữ liệu cho biểu đồ Recharts
  const chartData = useMemo(() => {
    // 1. Top 5 sản phẩm tồn thấp nhất
    const lowestStockProducts = [...enrichedInventory]
      .sort((a, b) => a.available - b.available)
      .slice(0, 5)
      .map((item) => ({
        name: item.product_name.length > 14 ? item.product_name.slice(0, 14) + "…" : item.product_name,
        available: item.available,
        reserved: item.reserved_quantity,
      }));

    // 2. Tỷ lệ trạng thái tồn kho
    const inStockCount = enrichedInventory.filter((i) => i.available > 5).length;
    const statusDistribution = [
      { name: "Còn hàng (>5)", value: inStockCount, color: "#4E9F76" },
      { name: "Sắp hết (1-5)", value: stats.lowStockSkus, color: "#F59E6C" },
      { name: "Hết hàng (0)", value: stats.outOfStockSkus, color: "#EF4444" },
    ].filter((item) => item.value > 0);

    return { lowestStockProducts, statusDistribution };
  }, [enrichedInventory, stats]);

  // Danh sách đã lọc và sắp xếp
  const filteredInventory = useMemo(() => {
    const result = enrichedInventory.filter((item) => {
      const q = searchTerm.toLowerCase();
      const matchSearch =
        item.product_name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q);

      if (!matchSearch) return false;

      if (statusFilter === "IN_STOCK") return item.available > 5;
      if (statusFilter === "LOW_STOCK") return item.available > 0 && item.available <= 5;
      if (statusFilter === "OUT_OF_STOCK") return item.available <= 0;

      return true;
    });

    result.sort((a, b) => {
      if (sortField === "name") {
        return sortOrder === "asc"
          ? a.product_name.localeCompare(b.product_name, "vi")
          : b.product_name.localeCompare(a.product_name, "vi");
      }
      const valA = sortField === "quantity" ? a.quantity : a.available;
      const valB = sortField === "quantity" ? b.quantity : b.available;
      return sortOrder === "asc" ? valA - valB : valB - valA;
    });

    return result;
  }, [enrichedInventory, searchTerm, statusFilter, sortField, sortOrder]);

  // Mutation Nhập kho
  const restockMutation = useMutation({
    mutationFn: (payload: AddStockPayload) => inventoryApi.addStock(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inventory", "branch", activeBranchId] });
    },
  });

  return {
    branches,
    products,
    activeBranchId,
    setActiveBranchId: setSelectedBranchId,
    isBranchManager,
    isStaff,
    isBranchScoped,
    canRestock,
    stats,
    chartData,
    filteredInventory,
    searchTerm,
    setSearchTerm,
    statusFilter,
    setStatusFilter,
    sortField,
    setSortField,
    sortOrder,
    setSortOrder,
    isLoading: isLoadingBranches || isLoadingInventory || isLoadingProducts,
    isError: isErrorInventory,
    refetch: refetchInventory,
    restock: restockMutation.mutateAsync,
    isRestocking: restockMutation.isPending,
  };
}
