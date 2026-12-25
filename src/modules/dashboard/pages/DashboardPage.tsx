import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  DollarSign,
  Package,
  PackageCheck,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Truck,
  Undo2,
  RefreshCw,
  Eye,
  ShoppingBag,
  Clock,
  ArrowUpRight,
  Building2,
  TrendingUp,
  Plus,
  ClipboardList,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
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
import { FilterSelect } from "../../../components/ui/FilterSelect";
import { DateRangePicker, getTodayDateStr } from "../../../components/ui/DateTimePicker";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { PageHeader, RefreshButton } from "../../../components/admin/PageHeader";
import { RowActionsMenu } from "../../../components/admin/RowActionsMenu";
import { EmptyState } from "../../../components/admin/EmptyState";
import { DeliveryFailedNote, OrderStatusBadge } from "../../orders/components/OrderStatusBadge";
import { OrderDetailDrawer } from "../../orders/components/OrderDetailDrawer";
import { orderApi, DailyOrderStat, Order, OrderStats, OrderStatus } from "../../../api/orderApi";
import { branchApi } from "../../../api/branchApi";
import { inventoryApi } from "../../../api/inventoryApi";
import { productApi } from "../../../api/productApi";
import { Branch } from "../../../types/branch";
import { useAuthStore } from "../../../store/useAuthStore";
import { toast } from "../../../store/useToastStore";
import {
  OPEN_ORDER_STATUSES,
  countOpenOrders,
  deliveryFailedDoneText,
  getOrderConfirmCopy,
  isAwaitingOnlinePayment,
  isPaidOrder,
  primaryOrderAction,
  orderStatusDoneText,
  timeAgo,
} from "../../orders/utils/orderActions";
import { DeliveryFailureDialog } from "../../orders/components/DeliveryFailureDialog";
import { changedOrderText } from "../../orders/utils/orderSync";
import { DeliveryProofDialog } from "../../orders/components/DeliveryProofDialog";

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

const DASHBOARD_LIST_PAGE_SIZE = 5;

const PERIOD_OPTIONS: Array<{ value: Exclude<DashboardPeriod, "YEAR">; label: string }> = [
  { value: "7_DAYS", label: "7 ngày" },
  { value: "30_DAYS", label: "30 ngày" },
  { value: "MONTH", label: "12 tháng" },
  { value: "CUSTOM", label: "Tùy chọn" },
];

function parseLocalDate(dateStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatDateDMY(d: Date): string {
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

// Custom Tooltip cho biểu đồ Recharts (khai báo ngoài component để không tạo lại mỗi lần render)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function RevenueTooltip({ active, payload, metricView }: any) {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-surface/95 backdrop-blur-sm p-3.5 rounded-2xl border border-border shadow-soft space-y-1.5 text-xs min-w-[168px]">
        <p className="font-semibold text-foreground border-b border-border/70 pb-1.5">{data.label}</p>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-muted">
            <span className="w-2 h-2 rounded-full bg-primary" />
            Doanh thu
          </span>
          <span
            className={`tabular-nums ${
              metricView === "revenue" ? "font-bold text-primary-dark" : "font-semibold text-foreground"
            }`}
          >
            {new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(data.revenue)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-muted">
            <span className="w-2 h-2 rounded-full bg-info" />
            Số đơn
          </span>
          <span
            className={`tabular-nums ${
              metricView === "orders" ? "font-bold text-info-dark" : "font-semibold text-foreground"
            }`}
          >
            {data.orders} đơn
          </span>
        </div>
      </div>
    );
  }
  return null;
}

export function DashboardPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  const isStaff = user?.role === "STAFF";
  const canCancelPaid = user?.role === "ADMIN" || user?.role === "BRANCH_MANAGER";
  // Quản lý và nhân viên đều bị khoá vào chi nhánh được phân công
  const isManager = user?.role === "BRANCH_MANAGER" || isStaff;
  // Hàng do công ty (admin) nhập về; quản lý chi nhánh chỉ xem
  const canRestock = isAdmin;
  // Báo cáo doanh thu theo kỳ dành cho quản lý / admin
  const canViewReports = !isStaff;
  const userBranchId = user?.branch_id;

  // Branch filter state (Admin can switch, Manager is locked)
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    isManager && userBranchId ? userBranchId : "ALL"
  );

  const [metricView, setMetricView] = useState<"revenue" | "orders">("revenue");
  const [period, setPeriod] = useState<DashboardPeriod>("7_DAYS");
  const [customFromDate, setCustomFromDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [customToDate, setCustomToDate] = useState<string>(() => getTodayDateStr());

  // Đơn cần xử lý (chờ trả tiền, đã nhận, đã thu tiền, đang giao) và số liệu do server tổng hợp
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderStats, setOrderStats] = useState<OrderStats | null>(null);
  const [dailyStats, setDailyStats] = useState<DailyOrderStat[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [allLowStockItems, setAllLowStockItems] = useState<LowStockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [urgentPage, setUrgentPage] = useState(1);
  const [lowStockPage, setLowStockPage] = useState(1);

  // Modal xem chi tiết đơn hàng
  const [selectedDetailOrder, setSelectedDetailOrder] = useState<Order | null>(null);
  // Bắt đầu giao / Đã giao bắt buộc ảnh minh chứng
  const [proofDialog, setProofDialog] = useState<{ order: Order; target: "DELIVERING" | "SHIPPED" } | null>(null);

  // Modal xác nhận chuyển trạng thái nhanh
  const [actionConfirmOrder, setActionConfirmOrder] = useState<{
    order: Order;
    targetStatus: OrderStatus;
    title: string;
    description: string;
    confirmLabel: string;
    isDangerous?: boolean;
  } | null>(null);
  const [isUpdatingStatusId, setIsUpdatingStatusId] = useState<string | null>(null);
  const [failureOrder, setFailureOrder] = useState<Order | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Đảm bảo Manager luôn bị khóa chi nhánh
  useEffect(() => {
    if (isManager && userBranchId) {
      setSelectedBranchId(userBranchId);
    }
  }, [isManager, userBranchId]);

  // Đặt lại trang về 1 khi đổi chi nhánh
  useEffect(() => {
    setUrgentPage(1);
    setLowStockPage(1);
  }, [selectedBranchId]);

  // Thông báo toast (đồng bộ GlobalToast toàn hệ thống)
  const showToast = (text: string, type: "success" | "error" = "success") => {
    if (type === "error") toast.error(text);
    else toast.success(text);
  };

  const orderBranchId = selectedBranchId === "ALL" ? undefined : selectedBranchId;
  // Ngày sớm nhất biểu đồ cần: đầu năm nay, 30 ngày trước, hoặc ngày khách tự chọn
  const statsFromDate = useMemo(() => {
    const now = new Date();
    const candidates = [new Date(now.getFullYear(), 0, 1), new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30)];
    [customFromDate, customToDate].forEach((v) => {
      const d = v ? parseLocalDate(v) : null;
      if (d) candidates.push(d);
    });
    return new Date(Math.min(...candidates.map((d) => d.getTime()))).toISOString();
  }, [customFromDate, customToDate]);

  /** Số liệu và danh sách đơn theo chi nhánh đang xem, server tính trên toàn bộ đơn */
  const loadOrders = useCallback(async () => {
    try {
      const [ordersRes, statsRes, dailyRes] = await Promise.all([
        orderApi.getAllOrders({ limit: 200, statuses: OPEN_ORDER_STATUSES.join(","), branchId: orderBranchId }),
        orderApi.getOrderStats({ branchId: orderBranchId }),
        orderApi.getDailyStats({ fromDate: statsFromDate, branchId: orderBranchId }),
      ]);
      setOrders(ordersRes.items);
      setOrderStats(statsRes);
      setDailyStats(dailyRes);
      queryClient.invalidateQueries({ queryKey: ["admin-nav", "pending-orders"] });
    } catch (e) {
      console.error("Lỗi tải số liệu đơn hàng:", e);
      toast.error("Không tải được số liệu đơn hàng, vui lòng bấm Làm mới.");
    }
  }, [orderBranchId, statsFromDate, queryClient]);

  // Tải chi nhánh và tồn kho toàn hệ thống
  const loadInventory = useCallback(async () => {
    try {
      const [branchesRes, productsRes] = await Promise.all([
        branchApi.getBranches().catch(() => []),
        productApi.getProducts().catch(() => []),
      ]);

      setBranches(branchesRes || []);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
    } catch (err) {
      console.error("Dashboard data load error:", err);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadOrders(), loadInventory()]);
    setLoading(false);
  }, [loadOrders, loadInventory]);

  // Lần đầu tải tất cả; đổi chi nhánh hoặc khoảng ngày thì chỉ tải lại số liệu đơn
  const inventoryLoaded = useRef(false);
  useEffect(() => {
    let active = true;
    const tasks = [loadOrders()];
    if (!inventoryLoaded.current) {
      inventoryLoaded.current = true;
      setLoading(true);
      tasks.push(loadInventory());
    }
    Promise.all(tasks).then(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [loadOrders, loadInventory]);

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
      // Gồm cả đơn đã thu tiền / đang giao: nhân viên còn phải chụp ảnh đóng gói, ảnh giao xong ngay tại đây
      .filter((o) => OPEN_ORDER_STATUSES.includes(o.status))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [orders]);

  // Thực thi cập nhật trạng thái đơn hàng
  const handleExecuteStatusUpdate = async () => {
    if (!actionConfirmOrder) return;
    const { order, targetStatus } = actionConfirmOrder;
    setIsUpdatingStatusId(order.id);
    try {
      await orderApi.updateOrderStatus(order.id, targetStatus);
      showToast(orderStatusDoneText(order, targetStatus));
      setActionConfirmOrder(null);
      await loadData();
    } catch (err: unknown) {
      const errorObj = err as { response?: { data?: { message?: string } }; message?: string };
      const msg = errorObj.response?.data?.message || errorObj.message || "Không thể chuyển trạng thái.";
      showToast(msg, "error");
    } finally {
      setIsUpdatingStatusId(null);
    }
  };

  // Tính toán số liệu thống kê & biểu đồ theo kỳ đã chọn (100% dữ liệu thật, không số giả)
  const { statsList, chartPoints, periodSummary, chartTitle } = useMemo(() => {
    const now = new Date();
    const statByDate = new Map(dailyStats.map((d) => [d.date, d]));
    const statOf = (d: Date): DailyOrderStat => {
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return statByDate.get(date) ?? { date, orders: 0, paidOrders: 0, revenue: 0 };
    };

    // 1. Thống kê hôm nay & hôm qua. Doanh thu chỉ tính đơn đã có tiền, COD tính khi giao xong
    const today = statOf(now);
    const yesterday = statOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    const todayPaidRevenue = today.revenue;
    const yesterdayPaidRevenue = yesterday.revenue;

    // Tính trend thật (chỉ tính khi có số liệu hôm qua > 0)
    let revIsPositive: boolean | undefined = undefined;
    if (yesterdayPaidRevenue > 0) {
      const diff = ((todayPaidRevenue - yesterdayPaidRevenue) / yesterdayPaidRevenue) * 100;
      revIsPositive = diff >= 0;
    }

    let orderIsPositive: boolean | undefined = undefined;
    if (yesterday.orders > 0) {
      const diff = ((today.orders - yesterday.orders) / yesterday.orders) * 100;
      orderIsPositive = diff >= 0;
    }

    const pendingCount = orderStats?.PENDING ?? 0;
    // Khớp với danh sách "Đơn cần xử lý" bên dưới và danh sách mở ra khi bấm thẻ
    const totalProcessing = orderStats ? countOpenOrders(orderStats) : 0;
    const readyCount = (orderStats?.CONFIRMED ?? 0) + (orderStats?.PAID ?? 0);

    // Tồn kho cảnh báo
    const outCount = lowStockItems.filter((i) => i.status === "OUT_OF_STOCK").length;
    const lowCount = lowStockItems.filter((i) => i.status === "LOW_STOCK").length;
    const totalWarn = lowStockItems.length;

    const pct = (diff: number) => `${diff >= 0 ? "↑" : "↓"} ${Math.abs(diff).toFixed(0)}%`;
    const orderTrend =
      yesterday.orders > 0
        ? pct(((today.orders - yesterday.orders) / yesterday.orders) * 100)
        : "";
    const revTrend =
      yesterdayPaidRevenue > 0
        ? pct(((todayPaidRevenue - yesterdayPaidRevenue) / yesterdayPaidRevenue) * 100)
        : "";

    const statsCards: Array<{
      name: string;
      value: string;
      sub: string;
      trend?: string;
      isPositive?: boolean;
      href?: string;
      tone: "default" | "warning" | "danger" | "info";
      icon: React.ComponentType<{ className?: string }>;
    }> = [
      {
        name: "Đơn hôm nay",
        value: `${today.orders}`,
        trend: orderTrend,
        isPositive: orderIsPositive,
        sub: orderTrend ? "so với hôm qua" : `Hôm qua ${yesterday.orders} đơn`,
        href: "/admin/orders",
        tone: "default",
        icon: ShoppingBag,
      },
      {
        name: "Cần xử lý",
        value: `${totalProcessing}`,
        sub:
          totalProcessing > 0
            ? `${readyCount} chờ giao · ${orderStats?.DELIVERING ?? 0} đang giao · ${pendingCount} chờ trả tiền`
            : "Đã xử lý hết",
        href: "/admin/orders?status=TODO",
        tone: totalProcessing > 0 ? "warning" : "default",
        icon: Clock,
      },
      ...(canViewReports
        ? [
            {
              name: "Doanh thu hôm nay",
              value: formatCurrency(todayPaidRevenue),
              trend: revTrend,
              isPositive: revIsPositive,
              sub: revTrend ? "so với hôm qua" : `${today.paidOrders} đơn đã thu tiền`,
              tone: "info" as const,
              icon: DollarSign,
            },
          ]
        : []),
      {
        name: "Sắp hết / hết hàng",
        value: `${totalWarn}`,
        sub: totalWarn === 0 ? "Kho ổn định" : `${outCount} hết · ${lowCount} sắp hết`,
        href: "/admin/inventory",
        tone: totalWarn > 0 ? "danger" : "default",
        icon: AlertTriangle,
      },
    ];

    // 2. Tạo dữ liệu biểu đồ và tiêu đề theo Bộ lọc thời gian
    const dayNames = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
    const points: Array<{
      label: string;
      shortLabel: string;
      date: string;
      revenue: number;
      orders: number;
      paidOrders: number;
    }> = [];
    let titleStr = "";

    if (period === "7_DAYS") {
      titleStr = metricView === "revenue" ? "Doanh thu 7 ngày qua" : "Số đơn 7 ngày qua";
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const day = statOf(d);

        const dayName = i === 0 ? "Hôm nay" : dayNames[d.getDay()];
        const dateStr = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

        points.push({
          label: `${dayName} (${dateStr})`,
          shortLabel: dayName,
          date: dateStr,
          revenue: day.revenue,
          orders: day.orders,
          paidOrders: day.paidOrders,
        });
      }
    } else if (period === "30_DAYS") {
      titleStr = metricView === "revenue" ? "Doanh thu 30 ngày qua" : "Số đơn 30 ngày qua";
      for (let i = 29; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const day = statOf(d);

        const dateStr = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

        points.push({
          label: `Ngày ${dateStr}`,
          shortLabel: dateStr,
          date: dateStr,
          revenue: day.revenue,
          orders: day.orders,
          paidOrders: day.paidOrders,
        });
      }
    } else if (period === "MONTH") {
      const curYear = now.getFullYear();
      titleStr =
        metricView === "revenue"
          ? `Doanh thu 12 tháng năm ${curYear}`
          : `Số đơn 12 tháng năm ${curYear}`;

      for (let m = 0; m < 12; m++) {
        const prefix = `${curYear}-${String(m + 1).padStart(2, "0")}-`;
        const month = dailyStats.filter((d) => d.date.startsWith(prefix));
        const sumOf = (key: "revenue" | "orders" | "paidOrders") => month.reduce((sum, d) => sum + d[key], 0);

        points.push({
          label: `Tháng ${m + 1}/${curYear}`,
          shortLabel: `T${m + 1}`,
          date: `T${m + 1}`,
          revenue: sumOf("revenue"),
          orders: sumOf("orders"),
          paidOrders: sumOf("paidOrders"),
        });
      }
    } else if (period === "CUSTOM") {
      const parsedFrom = customFromDate ? parseLocalDate(customFromDate) : null;
      const parsedTo = customToDate ? parseLocalDate(customToDate) : null;
      const startDateObj = parsedFrom ?? new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      const endDateObj = parsedTo ?? new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const [fromObj, toObj] =
        startDateObj.getTime() <= endDateObj.getTime()
          ? [startDateObj, endDateObj]
          : [endDateObj, startDateObj];

      titleStr =
        metricView === "revenue"
          ? `Doanh thu ${formatDateDMY(fromObj)} – ${formatDateDMY(toObj)}`
          : `Số đơn ${formatDateDMY(fromObj)} – ${formatDateDMY(toObj)}`;

      const diffDays = Math.max(
        1,
        Math.min(90, Math.round((toObj.getTime() - fromObj.getTime()) / 86400000) + 1)
      );

      for (let i = 0; i < diffDays; i++) {
        const cur = new Date(fromObj.getFullYear(), fromObj.getMonth(), fromObj.getDate() + i);
        const day = statOf(cur);
        const dateStr = `${String(cur.getDate()).padStart(2, "0")}/${String(cur.getMonth() + 1).padStart(2, "0")}`;

        points.push({
          label: `Ngày ${formatDateDMY(cur)}`,
          shortLabel: dateStr,
          date: dateStr,
          revenue: day.revenue,
          orders: day.orders,
          paidOrders: day.paidOrders,
        });
      }
    }

    // 3. Tổng kết số liệu theo khoảng thời gian được chọn
    const totalPeriodRevenue = points.reduce((sum, p) => sum + p.revenue, 0);
    const totalPeriodOrders = points.reduce((sum, p) => sum + p.orders, 0);
    const totalPaidOrders = points.reduce((sum, p) => sum + p.paidOrders, 0);
    const aov = totalPeriodOrders > 0 ? totalPeriodRevenue / totalPeriodOrders : 0;

    return {
      statsList: statsCards,
      chartPoints: points,
      periodSummary: {
        totalRevenue: totalPeriodRevenue,
        totalOrders: totalPeriodOrders,
        paidOrders: totalPaidOrders,
        aov,
      },
      chartTitle: titleStr,
    };
  }, [dailyStats, orderStats, lowStockItems, period, customFromDate, customToDate, metricView, canViewReports]);

  const branchNameOf = (id: string) => branches.find((b) => b.id === id)?.name ?? id;

  const handleStaleOrder = (latest: Order) => {
    showToast(changedOrderText(latest), "error");
    setSelectedDetailOrder((prev) => (prev && prev.id === latest.id ? latest : prev));
    setProofDialog(null);
    setFailureOrder(null);
    loadData();
  };

  const openConfirm = (order: Order, targetStatus: OrderStatus) => {
    if (targetStatus === "DELIVERING" || targetStatus === "SHIPPED") {
      setProofDialog({ order, target: targetStatus });
      return;
    }
    setActionConfirmOrder({ order, targetStatus, ...getOrderConfirmCopy(order, targetStatus) });
  };

  const kpiStyles: Record<
    "default" | "warning" | "danger" | "info",
    { border: string; iconBg: string }
  > = {
    default: {
      border: "border-border",
      iconBg: "bg-pastel-mint text-primary-dark",
    },
    info: {
      border: "border-border",
      iconBg: "bg-pastel-sky text-info-dark",
    },
    warning: {
      border: "border-warning/40",
      iconBg: "bg-warning-pastel text-warning-dark",
    },
    danger: {
      border: "border-danger/35",
      iconBg: "bg-danger-pastel text-danger-dark",
    },
  };

  const chartColor = metricView === "revenue" ? "#4E9F76" : "#4299E1";

  return (
    <div className="space-y-5">

      <PageHeader
        title="Tổng quan"
        subtitle={
          !isManager && selectedBranchId === "ALL"
            ? "Quản lý tổng quan toàn bộ chuỗi cửa hàng của hệ thống"
            : `Quản lý tổng quan ${activeBranchName}`
        }
        actions={
          <>
            {isAdmin && (
              <FilterSelect
                value={selectedBranchId}
                onChange={setSelectedBranchId}
                ariaLabel="Chọn chi nhánh"
                align="right"
                icon={<Building2 className="w-4 h-4 text-primary shrink-0" />}
                options={[
                  { value: "ALL", label: "Toàn chuỗi" },
                  ...branches.map((b) => ({ value: b.id, label: b.name })),
                ]}
              />
            )}
            <RefreshButton onClick={loadData} loading={loading} />
          </>
        }
      />

      {/* 1. THẺ SỐ LIỆU VẬN HÀNH HÔM NAY (Đặt trên cùng, gọn gàng) */}
      <div
        className={`grid grid-cols-2 gap-3.5 ${
          statsList.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"
        }`}
      >
        {loading
          ? Array.from({ length: statsList.length }).map((_, i) => (
              <div
                key={i}
                className="h-[78px] bg-surface p-4 rounded-2xl border border-border animate-pulse flex items-center justify-between gap-3"
              >
                <div className="space-y-2 flex-1">
                  <div className="h-3 w-20 bg-surface-soft rounded" />
                  <div className="h-6 w-24 bg-surface-soft rounded" />
                </div>
                <div className="w-10 h-10 bg-surface-soft rounded-xl shrink-0" />
              </div>
            ))
          : statsList.map((stat) => {
              const Icon = stat.icon;
              const style = kpiStyles[stat.tone];
              const body = (
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-medium text-muted truncate">{stat.name}</p>
                      {stat.href && (
                        <ArrowUpRight className="w-3.5 h-3.5 text-muted/60 group-hover:text-primary-dark group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0" />
                      )}
                    </div>
                    <div className="flex items-baseline gap-2 mt-1.5 flex-wrap">
                      <p className="text-xl sm:text-2xl font-bold text-foreground tabular-nums leading-none truncate">
                        {stat.value}
                      </p>
                      {stat.trend && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold tabular-nums leading-none ${
                            stat.isPositive === true
                              ? "bg-success-pastel text-success-dark"
                              : stat.isPositive === false
                              ? "bg-danger-pastel text-danger-dark"
                              : "bg-surface-soft text-muted"
                          }`}
                        >
                          {stat.trend}
                        </span>
                      )}
                    </div>
                  </div>
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${style.iconBg}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
              );
              const cls = `group block bg-surface p-4 rounded-2xl border border-border shadow-card transition-all`;
              return stat.href ? (
                <Link
                  key={stat.name}
                  to={stat.href}
                  className={`${cls} hover:border-primary/40 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40`}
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

      {/* 2. BIỂU ĐỒ DOANH THU & ĐƠN HÀNG (Dành cho Quản lý / Admin) */}
      {canViewReports && (
        <section
          aria-labelledby="chart-title"
          className="bg-surface rounded-2xl border border-border shadow-card"
        >
          {/* Thanh tiêu đề & bộ lọc */}
          <div className="px-4 sm:px-5 pt-4 sm:pt-5 pb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                  metricView === "revenue"
                    ? "bg-pastel-mint text-primary-dark"
                    : "bg-pastel-sky text-info-dark"
                }`}
              >
                <TrendingUp className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 id="chart-title" className="text-base sm:text-lg font-bold text-foreground truncate">
                  {chartTitle}
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Chuyển chỉ số Doanh thu / Số đơn */}
              <div
                className="bg-surface-soft p-1 rounded-xl border border-border flex items-center"
                role="group"
                aria-label="Chỉ số biểu đồ"
              >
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
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                      metricView === v
                        ? "bg-surface text-foreground shadow-sm"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>

              {/* Chọn khoảng thời gian dạng pill */}
              <div
                className="bg-surface-soft p-1 rounded-xl border border-border flex items-center flex-wrap"
                role="group"
                aria-label="Khoảng thời gian"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={period === opt.value}
                    onClick={() => setPeriod(opt.value)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                      period === opt.value
                        ? "bg-surface text-primary-dark shadow-sm"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Chọn khoảng ngày khi bấm Tùy chọn */}
              {period === "CUSTOM" && (
                <DateRangePicker
                  startDate={customFromDate}
                  endDate={customToDate}
                  onChange={({ startDate, endDate }) => {
                    setCustomFromDate(startDate);
                    setCustomToDate(endDate);
                  }}
                  max={getTodayDateStr()}
                  align="right"
                  placeholder="Chọn khoảng ngày..."
                  aria-label="Chọn khoảng ngày cho biểu đồ"
                  triggerClassName="h-8 text-xs"
                />
              )}
            </div>
          </div>

          {/* Thanh tóm tắt kỳ đang chọn */}
          <div className="mx-4 sm:mx-5 mb-4 grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-surface-soft/80 border border-border/70">
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted">Doanh thu kỳ này</p>
              <p className="text-lg sm:text-xl font-bold text-primary-dark tabular-nums mt-0.5 truncate">
                {loading ? "—" : formatCurrency(periodSummary.totalRevenue)}
              </p>
            </div>
            <div className="min-w-0 sm:border-l sm:border-border/70 sm:pl-4">
              <p className="text-xs font-medium text-muted">Tổng đơn trong kỳ</p>
              <p className="text-lg sm:text-xl font-bold text-foreground tabular-nums mt-0.5">
                {loading ? "—" : `${periodSummary.totalOrders} đơn`}
              </p>
            </div>
            <div className="min-w-0 sm:border-l sm:border-border/70 sm:pl-4">
              <p className="text-xs font-medium text-muted">Giá trị TB / đơn</p>
              <p className="text-lg sm:text-xl font-bold text-foreground tabular-nums mt-0.5 truncate">
                {loading ? "—" : formatCurrency(periodSummary.aov)}
              </p>
            </div>
          </div>

          {/* Vùng vẽ biểu đồ */}
          <div className="px-3 sm:px-5 pb-5">
            {loading ? (
              <div className="h-64 sm:h-72 w-full rounded-xl bg-surface-soft animate-pulse" />
            ) : (
              <div className="h-64 sm:h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartPoints} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorMetric" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={chartColor} stopOpacity={0.28} />
                        <stop offset="95%" stopColor={chartColor} stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2EBE6" />
                    <XAxis
                      dataKey="shortLabel"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                      tick={{ fontSize: 11, fill: "#64756D" }}
                    />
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
                    <Tooltip content={<RevenueTooltip metricView={metricView} />} />
                    <Area
                      type="monotone"
                      dataKey={metricView}
                      stroke={chartColor}
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorMetric)"
                      activeDot={{ r: 5, fill: chartColor, stroke: "#FFFFFF", strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 3. KHU VỰC XỬ LÝ VẬN HÀNH: ĐƠN CẦN XỬ LÝ & HÀNG SẮP HẾT */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Đơn cần xử lý */}
        <section
          aria-labelledby="urgent-orders-title"
          className="xl:col-span-7 bg-surface rounded-2xl border border-border shadow-card overflow-hidden flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-4 border-b border-border">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-warning-pastel text-warning-dark flex items-center justify-center shrink-0">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 id="urgent-orders-title" className="text-sm sm:text-base font-semibold text-foreground">
                    Đơn cần xử lý
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                      urgentOrders.length > 0
                        ? "bg-warning-pastel text-warning-dark"
                        : "bg-surface-soft text-muted"
                    }`}
                  >
                    {urgentOrders.length}
                  </span>
                </div>
              </div>
            </div>
            <Link
              to="/admin/orders"
              className="text-xs sm:text-sm font-semibold text-primary-dark underline underline-offset-4 hover:text-primary transition-colors shrink-0"
            >
              Xem tất cả
            </Link>
          </div>

          <div className="flex-1">
            {loading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-12 bg-surface-soft rounded-xl animate-pulse" />
                ))}
              </div>
            ) : urgentOrders.length === 0 ? (
              <EmptyState
                compact
                icon={CheckCircle2}
                title="Không có đơn nào cần xử lý"
                description="Đơn mới sẽ hiện ở đây."
              />
            ) : (
              <div className="overflow-x-auto">
                {/* Điện thoại: mỗi đơn xếp thành một khối để nút thao tác không bị cắt */}
                <table className="block sm:table w-full text-left border-collapse">
                  <thead className="hidden sm:table-header-group">
                    <tr className="bg-surface-soft/60 border-b border-border/70 text-xs font-medium text-muted">
                      <th scope="col" className="py-2.5 pl-4 sm:pl-5 pr-3 font-medium whitespace-nowrap">
                        Đơn hàng
                      </th>
                      <th scope="col" className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                        Tổng tiền
                      </th>
                      <th scope="col" className="py-2.5 pl-3 pr-4 sm:pr-5 font-medium text-right whitespace-nowrap">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody className="block sm:table-row-group divide-y divide-border/70">
                    {paginate(urgentOrders, urgentPage, DASHBOARD_LIST_PAGE_SIZE).map((order) => {
                      const isUpdating = isUpdatingStatusId === order.id;
                      const awaitingPayment = isAwaitingOnlinePayment(order);
                      const primary = primaryOrderAction(order);
                      // Nhân viên không được hủy đơn đã có tiền hoặc đang giao (giống trang Đơn hàng)
                      const canCancel =
                        order.status === "PENDING" || order.status === "CONFIRMED" || canCancelPaid;
                      const PrimaryIcon =
                        primary?.target === "DELIVERING" ? Truck : primary?.target === "SHIPPED" ? PackageCheck : CheckCircle2;
                      return (
                        <tr
                          key={order.id}
                          className="flex flex-wrap items-center justify-between sm:table-row hover:bg-surface-soft/50 transition-colors align-middle"
                        >
                          <td className="basis-full pt-3 pb-1 px-4 sm:py-3 sm:pl-5 sm:pr-3">
                            <button
                              type="button"
                              onClick={() => setSelectedDetailOrder(order)}
                              className="w-full text-left group/row focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-lg"
                              aria-label={`Xem chi tiết đơn #${order.id.slice(0, 8)}`}
                            >
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-semibold text-sm text-foreground group-hover/row:text-primary-dark transition-colors">
                                  #{order.id.slice(0, 8)}
                                </span>
                                <OrderStatusBadge
                                  status={order.status}
                                  className="!px-2 !py-0.5 !shadow-none !text-[11px]"
                                />
                                {order.status === "PAID" ? null : isPaidOrder(order) ? (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary-tint text-primary-dark border border-primary/30">
                                    <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                                    Đã thanh toán
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-warning-pastel text-warning-dark border border-warning/30">
                                    <span className="w-1.5 h-1.5 rounded-full bg-warning-dark" />
                                    Chưa thanh toán
                                  </span>
                                )}
                                <DeliveryFailedNote order={order} />
                              </div>
                              <dl className="mt-1.5 space-y-0.5 text-xs text-muted">
                                {selectedBranchId === "ALL" && !isManager && (
                                  <div className="flex gap-1">
                                    <dt className="shrink-0">Chi nhánh:</dt>
                                    <dd className="text-foreground/90 font-medium truncate">
                                      {branchNameOf(order.branch_id)}
                                    </dd>
                                  </div>
                                )}
                                <div className="flex gap-1">
                                  <dt className="shrink-0">Phương thức thanh toán:</dt>
                                  <dd className="text-foreground/90 font-medium">{order.payment_method}</dd>
                                </div>
                                <div className="flex gap-1">
                                  <dt className="shrink-0">Số lượng:</dt>
                                  <dd className="text-foreground/90 font-medium">
                                    {order.items?.length || 0} món
                                  </dd>
                                </div>
                                <div className="flex gap-1">
                                  <dt className="shrink-0">Thời gian:</dt>
                                  <dd>{timeAgo(order.created_at)}</dd>
                                </div>
                              </dl>
                            </button>
                          </td>

                          <td className="pb-3 pl-4 sm:py-3 sm:px-3 sm:text-right whitespace-nowrap">
                            <span className="text-sm font-bold text-foreground tabular-nums">
                              {formatCurrency(Number(order.total_amount) || 0)}
                            </span>
                          </td>

                          <td className="pb-3 pl-3 pr-4 sm:py-3 sm:pr-5 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {awaitingPayment || !primary ? (
                                <span className="text-xs text-muted bg-surface-soft px-2.5 py-1 rounded-lg">
                                  Chờ thanh toán
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isUpdating}
                                  onClick={() => openConfirm(order, primary.target)}
                                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold bg-pastel-mint text-primary-dark border border-primary/25 hover:bg-primary hover:text-white hover:border-primary transition-colors disabled:opacity-50"
                                >
                                  <PrimaryIcon className="w-3.5 h-3.5" />
                                  {primary.label}
                                </button>
                              )}
                              <RowActionsMenu
                                label={`Thao tác khác cho đơn #${order.id.slice(0, 8)}`}
                                actions={[
                                  {
                                    label: "Xem chi tiết",
                                    icon: Eye,
                                    onClick: () => setSelectedDetailOrder(order),
                                  },
                                  ...(order.status === "DELIVERING"
                                    ? [
                                        {
                                          label: "Giao không thành công…",
                                          icon: Undo2,
                                          disabled: isUpdating,
                                          onClick: () => setFailureOrder(order),
                                        },
                                      ]
                                    : []),
                                  ...(canCancel
                                    ? [
                                        {
                                          label: "Hủy đơn…",
                                          icon: XCircle,
                                          danger: true,
                                          disabled: isUpdating,
                                          onClick: () => openConfirm(order, "CANCELLED"),
                                        },
                                      ]
                                    : []),
                                ]}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {!loading && urgentOrders.length > 0 && (
            <div className="px-4 sm:px-5 py-2.5 bg-surface-soft/50 border-t border-border/70">
              <Pagination
                page={urgentPage}
                pageSize={DASHBOARD_LIST_PAGE_SIZE}
                total={urgentOrders.length}
                onPageChange={setUrgentPage}
              />
            </div>
          )}
        </section>

        {/* Hàng sắp hết */}
        <section
          aria-labelledby="stock-alerts-title"
          className="xl:col-span-5 bg-surface rounded-2xl border border-border shadow-card overflow-hidden flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-4 border-b border-border">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-danger-pastel text-danger-dark flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 id="stock-alerts-title" className="text-sm sm:text-base font-semibold text-foreground">
                    Sắp hết hàng
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                      lowStockItems.length > 0
                        ? "bg-danger-pastel text-danger-dark"
                        : "bg-surface-soft text-muted"
                    }`}
                  >
                    {lowStockItems.length}
                  </span>
                </div>
                {!canRestock && lowStockItems.length > 0 && (
                  <p className="text-xs text-muted truncate">Công ty nhập hàng về chi nhánh</p>
                )}
              </div>
            </div>
            <Link
              to="/admin/inventory"
              className="text-xs sm:text-sm font-semibold text-primary-dark underline underline-offset-4 hover:text-primary transition-colors shrink-0"
            >
              Tồn kho
            </Link>
          </div>

          <div className="flex-1">
            {loading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-12 bg-surface-soft rounded-xl animate-pulse" />
                ))}
              </div>
            ) : lowStockItems.length === 0 ? (
              <EmptyState
                compact
                icon={Package}
                title="Kho ổn định"
                description="Không mặt hàng nào còn từ 5 trở xuống."
              />
            ) : (
              <ul className="divide-y divide-border/70">
                {paginate(lowStockItems, lowStockPage, DASHBOARD_LIST_PAGE_SIZE).map((item) => {
                  const isOut = item.status === "OUT_OF_STOCK";
                  const pctWidth = Math.min(100, Math.round((item.available / 5) * 100));
                  return (
                    <li
                      key={item.id}
                      className="flex items-center gap-3 px-4 sm:px-5 py-3 hover:bg-surface-soft/50 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate" title={item.productName}>
                          {item.productName}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-muted truncate">
                            {selectedBranchId === "ALL" && !isManager ? item.branchName : item.sku}
                          </span>
                        </div>
                        {/* Thanh mức tồn kho mini (thang 0-5) */}
                        <div className="mt-1.5 h-1.5 w-24 rounded-full bg-surface-soft overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isOut ? "bg-danger" : "bg-warning"
                            }`}
                            style={{ width: `${isOut ? 100 : Math.max(18, pctWidth)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                            isOut
                              ? "bg-danger-pastel text-danger-dark"
                              : "bg-warning-pastel text-warning-dark"
                          }`}
                          title={`Tồn thực ${item.quantity} · đang giữ chỗ ${item.reserved}`}
                        >
                          {isOut ? "Hết hàng" : `Còn ${item.available}`}
                        </span>
                        {canRestock && (
                          <button
                            type="button"
                            onClick={() => {
                              const branch = branches.find((b) => b.id === item.branchId) || branches[0];
                              const params = new URLSearchParams();
                              if (branch?.id) params.set("branchId", branch.id);
                              if (item.productId) params.set("productId", item.productId);
                              navigate(`/admin/inventory/restock?${params.toString()}`, { state: { from: "/admin" } });
                            }}
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold text-foreground bg-surface-soft border border-border hover:bg-primary hover:text-white hover:border-primary transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Nhập
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {!loading && lowStockItems.length > 0 && (
            <div className="px-4 sm:px-5 py-2.5 bg-surface-soft/50 border-t border-border/70">
              <Pagination
                page={lowStockPage}
                pageSize={DASHBOARD_LIST_PAGE_SIZE}
                total={lowStockItems.length}
                onPageChange={setLowStockPage}
              />
            </div>
          )}
        </section>
      </div>

      {/* Ngăn kéo Chi Tiết Đơn Hàng (dùng chung với trang Đơn hàng) */}
      <OrderDetailDrawer
        order={selectedDetailOrder}
        isOpen={Boolean(selectedDetailOrder)}
        onClose={() => setSelectedDetailOrder(null)}
        branchName={selectedDetailOrder ? branchNameOf(selectedDetailOrder.branch_id) : undefined}
        isUpdatingStatus={Boolean(isUpdatingStatusId)}
        onUpdateStatus={async (orderId, targetStatus) => {
          const target = orders.find((o) => o.id === orderId) || selectedDetailOrder;
          if (!target) return;
          setIsUpdatingStatusId(orderId);
          try {
            await orderApi.updateOrderStatus(orderId, targetStatus);
            showToast(orderStatusDoneText(target, targetStatus));
            setSelectedDetailOrder((prev) =>
              prev && prev.id === orderId ? { ...prev, status: targetStatus } : prev
            );
            await loadData();
          } catch (err: unknown) {
            const errorObj = err as { response?: { data?: { message?: string } }; message?: string };
            const msg = errorObj.response?.data?.message || errorObj.message || "Không thể chuyển trạng thái.";
            showToast(msg, "error");
          } finally {
            setIsUpdatingStatusId(null);
          }
        }}
        onRequestProof={(target) => selectedDetailOrder && setProofDialog({ order: selectedDetailOrder, target })}
        onReportFailure={() => setFailureOrder(selectedDetailOrder)}
      />

      {proofDialog && (
        <DeliveryProofDialog
          order={proofDialog.order}
          target={proofDialog.target}
          onClose={() => setProofDialog(null)}
          onDone={async (updated) => {
            showToast(orderStatusDoneText(proofDialog.order, proofDialog.target));
            setSelectedDetailOrder((prev) => (prev && prev.id === updated.id ? updated : prev));
            setProofDialog(null);
            await loadData();
          }}
          onStale={handleStaleOrder}
        />
      )}

      {failureOrder && (
        <DeliveryFailureDialog
          order={failureOrder}
          onClose={() => setFailureOrder(null)}
          onDone={async (updated) => {
            showToast(deliveryFailedDoneText(failureOrder));
            setSelectedDetailOrder((prev) => (prev && prev.id === updated.id ? updated : prev));
            setFailureOrder(null);
            await loadData();
          }}
          onStale={handleStaleOrder}
        />
      )}

      {/* Hộp thoại xác nhận chuyển trạng thái */}
      {actionConfirmOrder && (
        <div
          className="fixed inset-0 !mt-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-status-title"
        >
          <div className="bg-surface rounded-2xl border border-border shadow-2xl p-5 max-w-sm w-full space-y-3">
            <h3
              id="confirm-status-title"
              className="font-semibold text-base text-foreground flex items-center gap-2"
            >
              {actionConfirmOrder.isDangerous ? (
                <AlertTriangle className="w-5 h-5 text-danger" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-primary" />
              )}
              {actionConfirmOrder.title}
            </h3>
            <p className="text-sm text-muted">{actionConfirmOrder.description}</p>
            <div className="pt-2 flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setActionConfirmOrder(null)}
                className="rounded-xl text-xs font-semibold"
              >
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
                ) : (
                  actionConfirmOrder.confirmLabel
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
