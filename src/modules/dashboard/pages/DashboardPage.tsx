import { useState, useEffect, useMemo, useCallback } from "react";
import {
  DollarSign,
  Package,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Truck,
  RefreshCw,
  X,
  AlertCircle,
  Eye,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Button } from "../../../components/ui/Button";
import { PageHeader, RefreshButton } from "../../../components/admin/PageHeader";
import { RowActionsMenu } from "../../../components/admin/RowActionsMenu";
import { EmptyState } from "../../../components/admin/EmptyState";
import { OrderStatusBadge } from "../../orders/components/OrderStatusBadge";
import { OrderDetailModal } from "../../orders/components/OrderDetailModal";
import { orderApi, Order, OrderStatus } from "../../../api/orderApi";
import { branchApi } from "../../../api/branchApi";
import { inventoryApi } from "../../../api/inventoryApi";
import { productApi } from "../../../api/productApi";
import { Branch } from "../../../types/branch";
import { useAuthStore } from "../../../store/useAuthStore";
import { RestockModal } from "../../inventory/components/RestockModal";

export type DashboardPeriod = "7_DAYS" | "30_DAYS" | "MONTH" | "YEAR" | "CUSTOM";

export interface LowStockItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  branchId: string;
  branchName: string;
  quantity: number;
  reserved: number;
  available: number;
  status: "OUT_OF_STOCK" | "LOW_STOCK";
}

const STATUS_DONE_TEXT: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: "đã xác nhận",
  SHIPPED: "đã chuyển sang Đang giao",
  PAID: "đã ghi nhận thanh toán",
  CANCELLED: "đã hủy",
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "vừa xong";
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} ngày trước`;
  return new Date(iso).toLocaleDateString("vi-VN");
}

// Custom Tooltip cho biểu đồ Recharts (khai báo ngoài component để không tạo lại mỗi lần render)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function RevenueTooltip({ active, payload }: any) {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-surface p-3.5 rounded-2xl border border-border shadow-lg space-y-1.5 text-xs">
        <p className="font-bold text-foreground">{data.label}</p>
        <p className="font-extrabold text-primary-dark">
          Doanh thu:{" "}
          {new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(data.revenue)}
        </p>
        <p className="font-semibold text-muted">{data.orders} đơn</p>
      </div>
    );
  }
  return null;
}

export function DashboardPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  const isStaff = user?.role === "STAFF";
  // Quản lý và nhân viên đều bị khoá vào chi nhánh được phân công
  const isManager = user?.role === "BRANCH_MANAGER" || isStaff;
  // Nhập kho và báo cáo doanh thu theo kỳ dành cho quản lý / admin
  const canRestock = !isStaff;
  const canViewReports = !isStaff;
  const userBranchId = user?.branch_id;

  // Branch filter state (Admin can switch, Manager is locked)
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    isManager && userBranchId ? userBranchId : "ALL"
  );

  const [metricView, setMetricView] = useState<"revenue" | "orders">("revenue");
  const [period, setPeriod] = useState<DashboardPeriod>("7_DAYS");
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [customFromDate, setCustomFromDate] = useState<string>("");
  const [customToDate, setCustomToDate] = useState<string>("");

  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [allLowStockItems, setAllLowStockItems] = useState<LowStockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());

  // Modal xem chi tiết đơn hàng
  const [selectedDetailOrder, setSelectedDetailOrder] = useState<Order | null>(null);

  // Modal xác nhận chuyển trạng thái nhanh
  const [actionConfirmOrder, setActionConfirmOrder] = useState<{
    order: Order;
    targetStatus: OrderStatus;
    title: string;
    description: string;
    isDangerous?: boolean;
  } | null>(null);
  const [isUpdatingStatusId, setIsUpdatingStatusId] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modal nhập kho nhanh
  const [restockItem, setRestockItem] = useState<{ branch: Branch; productId: string } | null>(null);
  const [productsList, setProductsList] = useState<any[]>([]);

  // Đảm bảo Manager luôn bị khóa chi nhánh
  useEffect(() => {
    if (isManager && userBranchId) {
      setSelectedBranchId(userBranchId);
    }
  }, [isManager, userBranchId]);

  // Thông báo toast
  const showToast = (text: string, type: "success" | "error" = "success") => {
    setActionToast({ type, text });
    setTimeout(() => setActionToast(null), 3500);
  };

  // Tải dữ liệu toàn hệ thống
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ordersRes, branchesRes, productsRes] = await Promise.all([
        orderApi.getAllOrders({ limit: 1000 }).catch((e) => {
          console.error("Lỗi tải danh sách đơn hàng:", e);
          return { items: [], total: 0, page: 1, limit: 1000, totalPages: 1 };
        }),
        branchApi.getBranches().catch(() => []),
        productApi.getProducts().catch(() => []),
      ]);

      setAllOrders(ordersRes.items || []);
      setBranches(branchesRes || []);
      setProductsList(productsRes || []);

      const productMap = new Map<string, any>();
      productsRes.forEach((p) => {
        if (p.id) productMap.set(String(p.id), p);
        if (p.sku) productMap.set(String(p.sku), p);
      });

      // Lấy danh sách tồn kho thực tế của các chi nhánh để tính SKU sắp hết (<= 5)
      const warnings: LowStockItem[] = [];
      if (branchesRes && branchesRes.length > 0) {
        const invPromises = branchesRes.map((b) =>
          inventoryApi.getInventoryByBranch(b.id).catch(() => [])
        );
        const invLists = await Promise.all(invPromises);
        invLists.forEach((branchStock, idx) => {
          const bId = branchesRes[idx].id;
          const bName = branchesRes[idx].name;
          branchStock.forEach((item) => {
            const avail =
              typeof item.available === "number"
                ? item.available
                : Number(item.quantity) - Number(item.reserved_quantity);
            if (avail <= 5) {
              const prod =
                productMap.get(String(item.product_id)) ||
                (item.sku ? productMap.get(String(item.sku)) : undefined);
              warnings.push({
                id: item.id || `${bId}-${item.product_id}`,
                productId: String(item.product_id),
                productName:
                  prod?.name ||
                  item.product_name ||
                  `Sản phẩm ${String(item.product_id).slice(0, 8)}`,
                sku:
                  item.sku ||
                  prod?.sku ||
                  `SKU-${String(item.product_id).slice(0, 6)}`,
                branchId: bId,
                branchName: bName,
                quantity: Number(item.quantity) || 0,
                reserved: Number(item.reserved_quantity) || 0,
                available: Math.max(0, avail),
                status: avail <= 0 ? "OUT_OF_STOCK" : "LOW_STOCK",
              });
            }
          });
        });
      }
      setAllLowStockItems(warnings);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error("Dashboard data load error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Lọc dữ liệu theo Chi nhánh đã chọn hoặc theo vai trò Manager
  const activeBranchName = useMemo(() => {
    if (isManager && userBranchId) {
      const b = branches.find((br) => br.id === userBranchId);
      return b ? b.name : `Chi nhánh ${userBranchId}`;
    }
    if (selectedBranchId !== "ALL") {
      const b = branches.find((br) => br.id === selectedBranchId);
      return b ? b.name : "Chi nhánh đã chọn";
    }
    return "Toàn chuỗi hệ thống";
  }, [isManager, userBranchId, selectedBranchId, branches]);

  const orders = useMemo(() => {
    if (isManager && userBranchId) {
      return allOrders.filter((o) => o.branch_id === userBranchId);
    }
    if (selectedBranchId !== "ALL") {
      return allOrders.filter((o) => o.branch_id === selectedBranchId);
    }
    return allOrders;
  }, [allOrders, isManager, userBranchId, selectedBranchId]);

  const lowStockItems = useMemo(() => {
    if (isManager && userBranchId) {
      return allLowStockItems.filter((i) => i.branchId === userBranchId);
    }
    if (selectedBranchId !== "ALL") {
      return allLowStockItems.filter((i) => i.branchId === selectedBranchId);
    }
    return allLowStockItems;
  }, [allLowStockItems, isManager, userBranchId, selectedBranchId]);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("vi-VN", {
      style: "currency",
      currency: "VND",
    }).format(amount);
  };

  // Đơn hàng cần xử lý ngay (PENDING hoặc CONFIRMED)
  const urgentOrders = useMemo(() => {
    return orders
      .filter((o) => o.status === "PENDING" || o.status === "CONFIRMED")
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [orders]);

  // Thực thi cập nhật trạng thái đơn hàng
  const handleExecuteStatusUpdate = async () => {
    if (!actionConfirmOrder) return;
    const { order, targetStatus } = actionConfirmOrder;
    setIsUpdatingStatusId(order.id);
    try {
      await orderApi.updateOrderStatus(order.id, targetStatus);
      showToast(
        `Đơn #${order.id.slice(0, 8)}: ${STATUS_DONE_TEXT[targetStatus] ?? "đã cập nhật"}`
      );
      setActionConfirmOrder(null);
      await loadData();
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Không thể chuyển trạng thái.";
      showToast(msg, "error");
    } finally {
      setIsUpdatingStatusId(null);
    }
  };

  // Tính toán số liệu thống kê & biểu đồ theo kỳ đã chọn (100% dữ liệu thật, không số giả)
  const {
    statsList,
    chartPoints,
    periodSummary,
    chartTitle,
  } = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400000;

    // 1. Thống kê hôm nay & hôm qua
    const todayOrders = orders.filter(
      (o) => new Date(o.created_at).getTime() >= startOfToday
    );
    // DOANH THU THẬT: Chỉ tính từ các đơn hàng ĐÃ THANH TOÁN (PAID)
    const todayPaidOrders = todayOrders.filter((o) => o.status === "PAID");
    const todayPaidRevenue = todayPaidOrders.reduce(
      (sum, o) => sum + (Number(o.total_amount) || 0),
      0
    );

    const yesterdayOrders = orders.filter((o) => {
      const t = new Date(o.created_at).getTime();
      return t >= startOfYesterday && t < startOfToday;
    });
    const yesterdayPaidOrders = yesterdayOrders.filter((o) => o.status === "PAID");
    const yesterdayPaidRevenue = yesterdayPaidOrders.reduce(
      (sum, o) => sum + (Number(o.total_amount) || 0),
      0
    );

    // Tính trend thật (chỉ tính khi có số liệu hôm qua > 0)
    let revIsPositive: boolean | undefined = undefined;
    if (yesterdayPaidRevenue > 0) {
      const diff = ((todayPaidRevenue - yesterdayPaidRevenue) / yesterdayPaidRevenue) * 100;
      revIsPositive = diff >= 0;
    }

    let orderIsPositive: boolean | undefined = undefined;
    if (yesterdayOrders.length > 0) {
      const diff = ((todayOrders.length - yesterdayOrders.length) / yesterdayOrders.length) * 100;
      orderIsPositive = diff >= 0;
    }

    // Đơn chờ xử lý (PENDING hoặc CONFIRMED)
    const pendingCount = orders.filter((o) => o.status === "PENDING").length;
    const confirmedCount = orders.filter((o) => o.status === "CONFIRMED").length;
    const totalProcessing = pendingCount + confirmedCount;

    // Tồn kho cảnh báo
    const outCount = lowStockItems.filter((i) => i.status === "OUT_OF_STOCK").length;
    const lowCount = lowStockItems.filter((i) => i.status === "LOW_STOCK").length;
    const totalWarn = lowStockItems.length;

    const pct = (diff: number) => `${diff >= 0 ? "↑" : "↓"} ${Math.abs(diff).toFixed(0)}%`;
    const orderTrend =
      yesterdayOrders.length > 0
        ? pct(((todayOrders.length - yesterdayOrders.length) / yesterdayOrders.length) * 100)
        : "";
    const revTrend =
      yesterdayPaidRevenue > 0 ? pct(((todayPaidRevenue - yesterdayPaidRevenue) / yesterdayPaidRevenue) * 100) : "";

    const statsCards: Array<{
      name: string;
      value: string;
      sub: string;
      trend?: string;
      isPositive?: boolean;
      href?: string;
      tone: "default" | "warning" | "danger";
    }> = [
      {
        name: "Đơn hôm nay",
        value: `${todayOrders.length}`,
        trend: orderTrend,
        isPositive: orderIsPositive,
        sub: orderTrend ? "so với hôm qua" : `Hôm qua ${yesterdayOrders.length} đơn`,
        href: "/admin/orders",
        tone: "default",
      },
      {
        name: "Cần xử lý",
        value: `${totalProcessing}`,
        sub: totalProcessing > 0 ? `${pendingCount} chờ xác nhận · ${confirmedCount} chờ giao` : "Đã xử lý hết",
        href: "/admin/orders?status=PENDING",
        tone: totalProcessing > 0 ? "warning" : "default",
      },
      ...(canViewReports
        ? [
            {
              name: "Doanh thu hôm nay",
              value: formatCurrency(todayPaidRevenue),
              trend: revTrend,
              isPositive: revIsPositive,
              sub: revTrend ? "so với hôm qua" : `${todayPaidOrders.length} đơn đã thu tiền`,
              tone: "default" as const,
            },
          ]
        : []),
      {
        name: "Sắp hết / hết hàng",
        value: `${totalWarn}`,
        sub: totalWarn === 0 ? "Kho ổn định" : `${outCount} hết · ${lowCount} sắp hết`,
        href: "/admin/inventory",
        tone: totalWarn > 0 ? "danger" : "default",
      },
    ];

    // 2. Tạo dữ liệu biểu đồ và tiêu đề theo Bộ lọc thời gian
    const dayNames = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
    let points: Array<{
      label: string;
      shortLabel: string;
      date: string;
      revenue: number;
      orders: number;
    }> = [];
    let titleStr = "";

    if (period === "7_DAYS") {
      titleStr = metricView === "revenue" ? "Doanh thu 7 ngày qua" : "Số đơn 7 ngày qua";
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const startDay = d.getTime();
        const endDay = startDay + 86400000;

        const dayOrders = orders.filter((o) => {
          const t = new Date(o.created_at).getTime();
          return t >= startDay && t < endDay;
        });

        const dayRev = dayOrders
          .filter((o) => o.status === "PAID")
          .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);

        const dayName = i === 0 ? "Hôm nay" : dayNames[d.getDay()];
        const dateStr = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

        points.push({
          label: `${dayName} (${dateStr})`,
          shortLabel: dayName,
          date: dateStr,
          revenue: dayRev,
          orders: dayOrders.length,
        });
      }
    } else if (period === "30_DAYS") {
      titleStr = metricView === "revenue" ? "Doanh thu 30 ngày qua" : "Số đơn 30 ngày qua";
      for (let i = 29; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const startDay = d.getTime();
        const endDay = startDay + 86400000;

        const dayOrders = orders.filter((o) => {
          const t = new Date(o.created_at).getTime();
          return t >= startDay && t < endDay;
        });

        const dayRev = dayOrders
          .filter((o) => o.status === "PAID")
          .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);

        const dateStr = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

        points.push({
          label: `Ngày ${dateStr}`,
          shortLabel: dateStr,
          date: dateStr,
          revenue: dayRev,
          orders: dayOrders.length,
        });
      }
    } else if (period === "MONTH") {
      titleStr =
        metricView === "revenue"
          ? `Doanh thu 12 tháng năm ${selectedYear}`
          : `Số đơn 12 tháng năm ${selectedYear}`;

      for (let m = 0; m < 12; m++) {
        const monthOrders = orders.filter((o) => {
          const d = new Date(o.created_at);
          return d.getFullYear() === selectedYear && d.getMonth() === m;
        });

        const monthRev = monthOrders
          .filter((o) => o.status === "PAID")
          .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);

        points.push({
          label: `Tháng ${m + 1}/${selectedYear}`,
          shortLabel: `T${m + 1}`,
          date: `T${m + 1}`,
          revenue: monthRev,
          orders: monthOrders.length,
        });
      }
    } else if (period === "YEAR") {
      titleStr = metricView === "revenue" ? "Doanh thu theo năm" : "Số đơn theo năm";
      const curYear = now.getFullYear();
      const years = [curYear - 3, curYear - 2, curYear - 1, curYear];

      points = years.map((y) => {
        const yearOrders = orders.filter((o) => new Date(o.created_at).getFullYear() === y);
        const yearRev = yearOrders
          .filter((o) => o.status === "PAID")
          .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);

        return {
          label: `Năm ${y}`,
          shortLabel: `${y}`,
          date: `${y}`,
          revenue: yearRev,
          orders: yearOrders.length,
        };
      });
    } else if (period === "CUSTOM") {
      const from = customFromDate
        ? new Date(customFromDate).getTime()
        : startOfToday - 6 * 86400000;
      const to = customToDate
        ? new Date(customToDate).setHours(23, 59, 59, 999)
        : startOfToday + 86400000;

      titleStr =
        metricView === "revenue"
          ? `Doanh thu ${customFromDate || "..."} – ${customToDate || "..."}`
          : `Số đơn ${customFromDate || "..."} – ${customToDate || "..."}`;

      const diffDays = Math.max(1, Math.min(60, Math.ceil((to - from) / 86400000)));

      for (let i = 0; i < diffDays; i++) {
        const cur = new Date(from + i * 86400000);
        const startDay = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate()).getTime();
        const endDay = startDay + 86400000;

        const dayOrders = orders.filter((o) => {
          const t = new Date(o.created_at).getTime();
          return t >= startDay && t < endDay;
        });

        const dayRev = dayOrders
          .filter((o) => o.status === "PAID")
          .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);

        const dateStr = `${String(cur.getDate()).padStart(2, "0")}/${String(cur.getMonth() + 1).padStart(2, "0")}`;

        points.push({
          label: `Ngày ${dateStr}`,
          shortLabel: dateStr,
          date: dateStr,
          revenue: dayRev,
          orders: dayOrders.length,
        });
      }
    }

    // 3. Tổng kết số liệu theo khoảng thời gian được chọn
    const totalPeriodRevenue = points.reduce((sum, p) => sum + p.revenue, 0);
    const totalPeriodOrders = points.reduce((sum, p) => sum + p.orders, 0);
    const aov = totalPeriodOrders > 0 ? totalPeriodRevenue / totalPeriodOrders : 0;

    return {
      statsList: statsCards,
      chartPoints: points,
      periodSummary: {
        totalRevenue: totalPeriodRevenue,
        totalOrders: totalPeriodOrders,
        aov,
      },
      chartTitle: titleStr,
    };
  }, [orders, lowStockItems, period, selectedYear, customFromDate, customToDate, metricView, canViewReports]);

  const branchNameOf = (id: string) => branches.find((b) => b.id === id)?.name ?? id;

  const openConfirm = (order: Order, targetStatus: OrderStatus) => {
    const code = `#${order.id.slice(0, 8)}`;
    const map: Record<string, { title: string; description: string; isDangerous?: boolean }> = {
      CONFIRMED: { title: `Xác nhận đơn ${code}?`, description: "Hệ thống sẽ trừ tồn kho thật tại chi nhánh cho đơn này." },
      SHIPPED: { title: `Giao đơn ${code}?`, description: "Đơn chuyển sang trạng thái Đang giao." },
      PAID: { title: `Đánh dấu đơn ${code} đã thanh toán?`, description: "Ghi nhận khách đã trả đủ tiền cho đơn này." },
      CANCELLED: {
        title: `Hủy đơn ${code}?`,
        description:
          order.status === "PENDING"
            ? "Số lượng đang giữ chỗ sẽ được trả lại kho. Không thể hoàn tác."
            : "Đơn sẽ chuyển sang Đã hủy. Không thể hoàn tác.",
        isDangerous: true,
      },
    };
    setActionConfirmOrder({ order, targetStatus, ...map[targetStatus] });
  };

  const kpiTone: Record<string, string> = {
    default: "border-border",
    warning: "border-warning/40",
    danger: "border-danger/35",
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Toast thông báo */}
      {actionToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-6 right-6 z-50 p-4 rounded-2xl shadow-xl border flex items-center gap-3 text-sm font-semibold transition-all ${
            actionToast.type === "success"
              ? "bg-pastel-mint border-success/30 text-success-dark"
              : "bg-danger-pastel border-danger/30 text-danger-dark"
          }`}
        >
          {actionToast.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{actionToast.text}</span>
          <button
            onClick={() => setActionToast(null)}
            className="ml-2 text-muted hover:text-foreground"
            aria-label="Đóng thông báo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <PageHeader
        title="Tổng quan"
        subtitle={isManager ? activeBranchName : undefined}
        actions={
          <>
            {isAdmin && (
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                aria-label="Chọn chi nhánh"
                className="h-9 bg-surface text-sm font-semibold text-foreground pl-3 pr-8 rounded-xl border border-border focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer"
              >
                <option value="ALL">Toàn chuỗi</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            <RefreshButton onClick={loadData} loading={loading} />
          </>
        }
      />

      {/* Thẻ số liệu: nhãn, số, 1 dòng phụ. Bấm cả thẻ để mở danh sách tương ứng */}
      <div className={`grid grid-cols-2 gap-3 ${statsList.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {loading
          ? Array.from({ length: statsList.length }).map((_, i) => (
              <div key={i} className="h-[92px] bg-surface p-4 rounded-2xl border border-border animate-pulse space-y-2">
                <div className="h-3 w-20 bg-surface-soft rounded" />
                <div className="h-6 w-16 bg-surface-soft rounded" />
                <div className="h-3 w-28 bg-surface-soft rounded" />
              </div>
            ))
          : statsList.map((stat) => {
              const body = (
                <>
                  <p className="text-xs font-medium text-muted">{stat.name}</p>
                  <p className="text-2xl font-bold text-foreground tabular-nums leading-tight mt-0.5 truncate">
                    {stat.value}
                  </p>
                  <p className="text-xs text-muted mt-1 sm:truncate">
                    {stat.trend && (
                      <span
                        className={`font-semibold ${
                          stat.isPositive === true ? "text-success-dark" : stat.isPositive === false ? "text-danger-dark" : ""
                        }`}
                      >
                        {stat.trend}{" "}
                      </span>
                    )}
                    {stat.sub}
                  </p>
                </>
              );
              const cls = `block bg-surface p-4 rounded-2xl border ${kpiTone[stat.tone]} transition-colors`;
              return stat.href ? (
                <Link
                  key={stat.name}
                  to={stat.href}
                  className={`${cls} hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40`}
                >
                  {body}
                </Link>
              ) : (
                <div key={stat.name} className={cls}>
                  {body}
                </div>
              );
            })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
        {/* Đơn cần xử lý */}
        <section aria-labelledby="urgent-orders-title" className="xl:col-span-2 bg-surface rounded-2xl border border-border">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border">
            <h2 id="urgent-orders-title" className="text-base font-semibold text-foreground">
              Đơn cần xử lý <span className="text-muted font-normal">· {urgentOrders.length}</span>
            </h2>
            <Link to="/admin/orders?status=PENDING" className="text-sm font-semibold text-primary-dark hover:underline">
              Xem tất cả
            </Link>
          </div>

          {loading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 bg-surface-soft rounded-lg animate-pulse" />
              ))}
            </div>
          ) : urgentOrders.length === 0 ? (
            <EmptyState compact icon={CheckCircle2} title="Không có đơn nào cần xử lý" description="Đơn mới sẽ hiện ở đây." />
          ) : (
            <ul className="divide-y divide-border">
              {urgentOrders.slice(0, 6).map((order) => {
                const isUpdating = isUpdatingStatusId === order.id;
                const primary =
                  order.status === "PENDING"
                    ? { label: "Xác nhận", icon: CheckCircle2, target: "CONFIRMED" as OrderStatus }
                    : { label: "Giao hàng", icon: Truck, target: "SHIPPED" as OrderStatus };
                const PrimaryIcon = primary.icon;
                return (
                  <li
                    key={order.id}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-surface-soft/60 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDetailOrder(order)}
                      className="basis-full sm:basis-auto flex-1 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-lg"
                      aria-label={`Xem chi tiết đơn #${order.id.slice(0, 8)}`}
                    >
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-sm text-foreground">#{order.id.slice(0, 8)}</span>
                        <OrderStatusBadge status={order.status} className="!px-2 !py-0.5 !shadow-none" />
                      </span>
                      <span className="block text-xs text-muted mt-0.5 truncate">
                        {selectedBranchId === "ALL" && !isManager ? `${branchNameOf(order.branch_id)} · ` : ""}
                        {order.payment_method} · {order.items?.length || 0} món · {timeAgo(order.created_at)}
                      </span>
                    </button>
                    <span className="text-sm font-semibold text-foreground tabular-nums sm:w-28 sm:text-right">
                      {formatCurrency(Number(order.total_amount) || 0)}
                    </span>
                    <div className="flex items-center gap-1 ml-auto sm:ml-0">
                      <Button
                        size="sm"
                        disabled={isUpdating}
                        onClick={() => openConfirm(order, primary.target)}
                        className="rounded-lg text-xs font-semibold h-8 px-3 flex items-center gap-1.5 bg-primary hover:bg-primary-dark text-white"
                      >
                        <PrimaryIcon className="w-3.5 h-3.5" />
                        {primary.label}
                      </Button>
                      <RowActionsMenu
                        label={`Thao tác khác cho đơn #${order.id.slice(0, 8)}`}
                        actions={[
                          { label: "Xem chi tiết", icon: Eye, onClick: () => setSelectedDetailOrder(order) },
                          {
                            label: "Đánh dấu đã thanh toán",
                            icon: DollarSign,
                            hidden: order.status !== "CONFIRMED",
                            disabled: isUpdating,
                            onClick: () => openConfirm(order, "PAID"),
                          },
                          {
                            label: "Hủy đơn…",
                            icon: XCircle,
                            danger: true,
                            disabled: isUpdating,
                            onClick: () => openConfirm(order, "CANCELLED"),
                          },
                        ]}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Hàng sắp hết */}
        <section aria-labelledby="stock-alerts-title" className="bg-surface rounded-2xl border border-border">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border">
            <h2 id="stock-alerts-title" className="text-base font-semibold text-foreground">
              Sắp hết hàng <span className="text-muted font-normal">· {lowStockItems.length}</span>
            </h2>
            <Link to="/admin/inventory" className="text-sm font-semibold text-primary-dark hover:underline">
              Đến tồn kho
            </Link>
          </div>
          {!canRestock && lowStockItems.length > 0 && (
            <p className="px-4 pt-3 text-xs text-muted">Báo quản lý chi nhánh để nhập thêm hàng.</p>
          )}

          {loading ? (
            <div className="p-4 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 bg-surface-soft rounded-lg animate-pulse" />
              ))}
            </div>
          ) : lowStockItems.length === 0 ? (
            <EmptyState compact icon={Package} title="Kho ổn định" description="Không mặt hàng nào còn từ 5 trở xuống." />
          ) : (
            <ul className="divide-y divide-border">
              {lowStockItems.slice(0, 6).map((item) => {
                const isOut = item.status === "OUT_OF_STOCK";
                return (
                  <li key={item.id} className="flex items-center gap-3 px-4 py-2.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate" title={item.productName}>
                        {item.productName}
                      </p>
                      <p className="text-xs text-muted truncate">
                        {selectedBranchId === "ALL" && !isManager ? item.branchName : item.sku}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                        isOut ? "bg-danger-pastel text-danger-dark" : "bg-warning-pastel text-warning-dark"
                      }`}
                      title={`Tồn thực ${item.quantity} · đang giữ chỗ ${item.reserved}`}
                    >
                      {isOut ? "Hết" : `Còn ${item.available}`}
                    </span>
                    {canRestock && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const branch = branches.find((b) => b.id === item.branchId) || branches[0];
                          if (branch) setRestockItem({ branch, productId: item.productId });
                        }}
                        className="shrink-0 rounded-lg text-xs font-semibold h-8 px-3"
                      >
                        Nhập
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Biểu đồ doanh thu & đơn hàng - chỉ quản lý / admin */}
      {canViewReports && (
        <section aria-labelledby="chart-title" className="bg-surface rounded-2xl border border-border p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 id="chart-title" className="text-base font-semibold text-foreground">
                {chartTitle}
              </h2>
              <p className="text-xs text-muted mt-0.5 tabular-nums">
                {periodSummary.totalOrders} đơn · đã thu {formatCurrency(periodSummary.totalRevenue)}
                {periodSummary.totalOrders > 0 && <> · TB {formatCurrency(periodSummary.aov)}/đơn</>}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="bg-surface-soft p-1 rounded-xl border border-border flex items-center" role="group" aria-label="Chỉ số">
                {(
                  [
                    ["revenue", "Doanh thu"],
                    ["orders", "Số đơn"],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={metricView === v}
                    onClick={() => setMetricView(v)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                      metricView === v ? "bg-surface text-primary-dark shadow-xs" : "text-muted hover:text-foreground"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>

              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as DashboardPeriod)}
                aria-label="Chọn khoảng thời gian"
                className="h-8 bg-surface text-xs font-semibold text-foreground px-3 rounded-xl border border-border focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer"
              >
                <option value="7_DAYS">7 ngày qua</option>
                <option value="30_DAYS">30 ngày qua</option>
                <option value="MONTH">12 tháng</option>
                <option value="YEAR">Theo năm</option>
              </select>
            </div>
          </div>

          <div className="h-56 sm:h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartPoints} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorMetric" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4E9F76" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#4E9F76" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2EBE6" />
                <XAxis dataKey="shortLabel" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64756D" }} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fontSize: 11, fill: "#64756D" }}
                  tickFormatter={(val) =>
                    metricView === "revenue"
                      ? val >= 1000000
                        ? `${(val / 1000000).toFixed(1)}M`
                        : val >= 1000
                        ? `${(val / 1000).toFixed(0)}k`
                        : `${val}`
                      : `${val}`
                  }
                />
                <Tooltip content={<RevenueTooltip />} />
                <Area type="monotone" dataKey={metricView} stroke="#4E9F76" strokeWidth={2.5} fillOpacity={1} fill="url(#colorMetric)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Modal Chi Tiết Đơn Hàng */}
      {selectedDetailOrder && (
        <OrderDetailModal
          isOpen={Boolean(selectedDetailOrder)}
          onClose={() => setSelectedDetailOrder(null)}
          order={selectedDetailOrder}
        />
      )}

      {/* Hộp thoại xác nhận chuyển trạng thái */}
      {actionConfirmOrder && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-status-title"
        >
          <div className="bg-surface rounded-2xl border border-border shadow-2xl p-5 max-w-sm w-full space-y-3">
            <h3 id="confirm-status-title" className="font-semibold text-base text-foreground flex items-center gap-2">
              {actionConfirmOrder.isDangerous ? (
                <AlertTriangle className="w-5 h-5 text-danger" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-primary" />
              )}
              {actionConfirmOrder.title}
            </h3>
            <p className="text-sm text-muted">{actionConfirmOrder.description}</p>
            <div className="pt-2 flex items-center justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setActionConfirmOrder(null)} className="rounded-xl text-xs font-semibold">
                Quay lại
              </Button>
              <Button
                variant={actionConfirmOrder.isDangerous ? "destructive" : "default"}
                size="sm"
                disabled={Boolean(isUpdatingStatusId)}
                onClick={handleExecuteStatusUpdate}
                className="rounded-xl text-xs font-semibold"
              >
                {isUpdatingStatusId ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : actionConfirmOrder.isDangerous ? (
                  "Hủy đơn"
                ) : (
                  "Đồng ý"
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Nhập kho nhanh */}
      {restockItem && (
        <RestockModal
          isOpen={Boolean(restockItem)}
          onClose={() => {
            setRestockItem(null);
            loadData();
          }}
          branch={restockItem.branch}
          products={productsList}
          onRestock={async (payload) => {
            await inventoryApi.addStock(payload);
          }}
        />
      )}
    </div>
  );
}
