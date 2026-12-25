import { useState, useEffect, useMemo, useRef } from "react";
import { Outlet, Link, useLocation, useNavigate } from "react-router-dom";
import { GlobalToast } from "../components/ui/GlobalToast";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  Store,
  Building2,
  Tag,
  ChevronRight,
  Home,
  UserCog,
  LayoutTemplate,
  Zap,
  Layers,
  ChevronsUpDown,
  Wallet,
  MessageSquareText,
} from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";
import { UserAvatar } from "../components/ui/UserAvatar";
import { branchApi } from "../api/branchApi";
import { orderApi } from "../api/orderApi";

interface NavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  allowedRoles: string[];
  /** Hiện số việc cần làm cạnh mục menu */
  badge?: "pendingOrders";
}

interface NavGroup {
  groupName: string;
  items: NavItem[];
}

const ALL_ROLES = ["STAFF", "BRANCH_MANAGER", "ADMIN"];

const NAV_GROUPS: NavGroup[] = [
  {
    groupName: "",
    items: [{ name: "Tổng quan", href: "/admin", icon: LayoutDashboard, allowedRoles: ALL_ROLES }],
  },
  {
    groupName: "Bán hàng",
    items: [
      { name: "Đơn hàng", href: "/admin/orders", icon: ShoppingBag, allowedRoles: ALL_ROLES, badge: "pendingOrders" },
      { name: "Tồn kho", href: "/admin/inventory", icon: Store, allowedRoles: ALL_ROLES },
      { name: "Dòng tiền", href: "/admin/cash", icon: Wallet, allowedRoles: ["BRANCH_MANAGER", "ADMIN"] },
    ],
  },
  {
    groupName: "Hàng hoá & khuyến mãi",
    items: [
      { name: "Sản phẩm", href: "/admin/products", icon: Package, allowedRoles: ["ADMIN"] },
      { name: "Voucher", href: "/admin/vouchers", icon: Tag, allowedRoles: ["ADMIN"] },
      { name: "Giờ vàng", href: "/admin/flash-sales", icon: Zap, allowedRoles: ["ADMIN"] },
      { name: "Combo", href: "/admin/combos", icon: Layers, allowedRoles: ["ADMIN"] },
    ],
  },
  {
    groupName: "Cửa hàng",
    items: [
      { name: "Đánh giá", href: "/admin/reviews", icon: MessageSquareText, allowedRoles: ["ADMIN"] },
      { name: "Giao diện trang chủ", href: "/admin/storefront", icon: LayoutTemplate, allowedRoles: ["BRANCH_MANAGER", "ADMIN"] },
      { name: "Chi nhánh", href: "/admin/branches", icon: Building2, allowedRoles: ["ADMIN"] },
      { name: "Người dùng", href: "/admin/customers", icon: Users, allowedRoles: ["ADMIN"] },
      { name: "Nhân viên", href: "/admin/customers", icon: Users, allowedRoles: ["BRANCH_MANAGER"] },
      { name: "Cài đặt", href: "/admin/settings", icon: Settings, allowedRoles: ["ADMIN"] },
    ],
  },
];

// Bản đồ tên hiển thị cho Breadcrumb
const BREADCRUMB_MAP: Record<string, { parent?: { title: string; href: string }; title: string }> = {
  "/admin": { title: "Tổng quan" },
  "/admin/orders": { title: "Đơn hàng" },
  "/admin/inventory": { title: "Tồn kho" },
  "/admin/inventory/alerts": { parent: { title: "Tồn kho", href: "/admin/inventory" }, title: "Cảnh báo hết hàng" },
  "/admin/inventory/restock": { parent: { title: "Tồn kho", href: "/admin/inventory" }, title: "Nhập hàng vào kho" },
  "/admin/cash": { title: "Dòng tiền" },
  "/admin/reviews": { title: "Đánh giá" },
  "/admin/storefront": { title: "Giao diện trang chủ" },
  "/admin/products": { title: "Sản phẩm" },
  "/admin/products/new": { parent: { title: "Sản phẩm", href: "/admin/products" }, title: "Thêm sản phẩm" },
  "/admin/vouchers": { title: "Voucher" },
  "/admin/vouchers/new": { parent: { title: "Voucher", href: "/admin/vouchers" }, title: "Tạo voucher" },
  "/admin/flash-sales": { title: "Giờ vàng" },
  "/admin/flash-sales/new": { parent: { title: "Giờ vàng", href: "/admin/flash-sales" }, title: "Tạo ca giờ vàng" },
  "/admin/combos": { title: "Combo" },
  "/admin/combos/new": { parent: { title: "Combo", href: "/admin/combos" }, title: "Tạo combo" },
  "/admin/branches": { title: "Chi nhánh" },
  "/admin/branches/new": { parent: { title: "Chi nhánh", href: "/admin/branches" }, title: "Thêm chi nhánh" },
  "/admin/customers": { title: "Người dùng" },
  "/admin/settings": { title: "Cài đặt" },
  "/admin/profile": { title: "Hồ sơ của tôi" },
};

function getRoleLabel(role?: string): string {
  if (role === "ADMIN") return "Admin";
  if (role === "BRANCH_MANAGER") return "Quản lý";
  if (role === "STAFF") return "Nhân viên";
  return "Người dùng";
}

/** Thẻ tài khoản ở chân sidebar: bấm để mở menu Hồ sơ / Về cửa hàng / Đăng xuất. */
function AccountMenu({ roleLine, onNavigate }: { roleLine: string; onNavigate?: () => void }) {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("touchstart", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = (href: string) => {
    setOpen(false);
    onNavigate?.();
    navigate(href);
  };

  const itemCls =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-left transition-colors focus-visible:outline-none";

  return (
    <div ref={wrapRef} className="relative">
      {open && (
        <div
          role="menu"
          aria-label="Tài khoản"
          className="absolute bottom-full left-0 right-0 mb-2 bg-surface border border-border rounded-xl shadow-xl p-1 z-10"
        >
          <button type="button" role="menuitem" onClick={() => go("/admin/profile")} className={`${itemCls} text-foreground hover:bg-surface-soft focus-visible:bg-surface-soft`}>
            <UserCog className="w-4 h-4 text-muted" />
            Hồ sơ của tôi
          </button>
          <button type="button" role="menuitem" onClick={() => go("/")} className={`${itemCls} text-foreground hover:bg-surface-soft focus-visible:bg-surface-soft`}>
            <Store className="w-4 h-4 text-muted" />
            Về cửa hàng
          </button>
          <div className="my-1 border-t border-border" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              logout();
              window.location.href = "/";
            }}
            className={`${itemCls} text-danger-dark hover:bg-danger-pastel focus-visible:bg-danger-pastel`}
          >
            <LogOut className="w-4 h-4" />
            Đăng xuất
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Mở menu tài khoản"
        className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
          open ? "bg-surface-soft border-border" : "border-transparent hover:bg-surface-soft hover:border-border"
        }`}
      >
        <UserAvatar
          avatarUrl={user?.avatarUrl}
          name={user?.fullName}
          email={user?.email}
          className="w-8 h-8 rounded-lg text-[11px] shrink-0"
        />
        <span className="flex flex-col min-w-0 flex-1">
          <span className="text-sm font-semibold truncate text-foreground">
            {user?.fullName || user?.email || "Người vận hành"}
          </span>
          <span className="text-xs text-muted truncate">{roleLine}</span>
        </span>
        <ChevronsUpDown className="w-4 h-4 text-muted shrink-0" />
      </button>
    </div>
  );
}

function NavLinks({
  groups,
  isLinkActive,
  badges,
  onNavigate,
}: {
  groups: NavGroup[];
  isLinkActive: (href: string) => boolean;
  badges: Partial<Record<NonNullable<NavItem["badge"]>, number>>;
  onNavigate?: () => void;
}) {
  return (
    <>
      {groups.map((group, gi) => (
        <div key={group.groupName || gi} className="space-y-0.5">
          {group.groupName && (
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
              {group.groupName}
            </p>
          )}
          {group.items.map((item) => {
            const isActive = isLinkActive(item.href);
            const Icon = item.icon;
            const count = item.badge ? badges[item.badge] : undefined;
            return (
              <Link
                key={item.href}
                to={item.href}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                  isActive
                    ? "bg-primary-tint text-primary-dark font-semibold"
                    : "text-muted hover:bg-surface-soft hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? "text-primary" : "text-muted"}`} />
                  <span className="truncate">{item.name}</span>
                </span>
                {!!count && (
                  <span
                    className="min-w-[1.5rem] px-1.5 rounded-full text-[11px] font-bold text-center tabular-nums bg-warning-pastel text-warning-dark"
                    aria-label={`${count} đơn cần xử lý`}
                  >
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );
}

export default function AdminLayout() {
  const { user } = useAuthStore();
  const location = useLocation();
  const shouldReduceMotion = useReducedMotion();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  // Chỉ cuộn lên đầu khi sang trang khác hoặc đổi số trang (?page=),
  // không cuộn khi gõ tìm kiếm / đổi bộ lọc trên cùng một trang.
  const pageParam = new URLSearchParams(location.search).get("page");

  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname, pageParam]);

  const userRole = user?.role || "";
  const branchId = user?.branch_id ?? undefined;

  // Tên chi nhánh thật thay vì mã br-01
  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: () => branchApi.getBranches(),
    enabled: !!branchId,
    staleTime: 5 * 60 * 1000,
  });
  const branchName = branchId ? branches.find((b) => b.id === branchId)?.name ?? branchId : undefined;
  const roleLine = `${getRoleLabel(userRole)} · ${branchName ?? "Toàn chuỗi"}`;

  // Số đơn cần xử lý (chờ xác nhận + chờ giao) cho huy hiệu cạnh menu "Đơn hàng"
  const { data: pendingOrders = 0 } = useQuery({
    queryKey: ["admin-nav", "pending-orders", userRole, branchId],
    queryFn: async () => {
      const [p, c] = await Promise.all([
        orderApi.getAllOrders({ status: "PENDING", limit: 1, ...(branchId ? { branchId } : {}) }),
        orderApi.getAllOrders({ status: "CONFIRMED", limit: 1, ...(branchId ? { branchId } : {}) }),
      ]);
      return (p.total || 0) + (c.total || 0);
    },
    enabled: !!userRole,
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000,
  });

  // Lọc menu theo role hiện tại
  const visibleGroups = useMemo(() => {
    return NAV_GROUPS.map((group) => ({
      groupName: group.groupName,
      items: group.items.filter((item) => item.allowedRoles.includes(userRole)),
    })).filter((group) => group.items.length > 0);
  }, [userRole]);

  // Thông tin breadcrumb hiện tại
  const currentBreadcrumb = useMemo(() => {
    const directMatch = BREADCRUMB_MAP[location.pathname];
    if (directMatch) return directMatch;

    // Nếu là subroute (ví dụ /admin/orders/123)
    if (location.pathname.startsWith("/admin/orders/")) {
      return { parent: { title: "Đơn hàng", href: "/admin/orders" }, title: "Chi tiết đơn hàng" };
    }
    if (location.pathname.startsWith("/admin/products/") && location.pathname.endsWith("/edit")) {
      return { parent: { title: "Sản phẩm", href: "/admin/products" }, title: "Chỉnh sửa sản phẩm" };
    }
    if (location.pathname.startsWith("/admin/products/")) {
      return { parent: { title: "Sản phẩm", href: "/admin/products" }, title: "Chi tiết sản phẩm" };
    }
    if (location.pathname.startsWith("/admin/vouchers/") && location.pathname.endsWith("/edit")) {
      return { parent: { title: "Voucher", href: "/admin/vouchers" }, title: "Chỉnh sửa voucher" };
    }
    if (location.pathname.startsWith("/admin/vouchers/")) {
      return { parent: { title: "Voucher", href: "/admin/vouchers" }, title: "Chi tiết voucher" };
    }
    if (location.pathname.startsWith("/admin/flash-sales/") && location.pathname.endsWith("/edit")) {
      return { parent: { title: "Giờ vàng", href: "/admin/flash-sales" }, title: "Chỉnh sửa ca giờ vàng" };
    }
    if (location.pathname.startsWith("/admin/flash-sales/")) {
      return { parent: { title: "Giờ vàng", href: "/admin/flash-sales" }, title: "Chi tiết ca giờ vàng" };
    }
    if (location.pathname.startsWith("/admin/combos/") && location.pathname.endsWith("/edit")) {
      return { parent: { title: "Combo", href: "/admin/combos" }, title: "Chỉnh sửa combo" };
    }
    if (location.pathname.startsWith("/admin/combos/")) {
      return { parent: { title: "Combo", href: "/admin/combos" }, title: "Chi tiết combo" };
    }
    if (location.pathname.startsWith("/admin/branches/") && location.pathname.endsWith("/edit")) {
      return { parent: { title: "Chi nhánh", href: "/admin/branches" }, title: "Chỉnh sửa chi nhánh" };
    }
    if (location.pathname.startsWith("/admin/branches/")) {
      return { parent: { title: "Chi nhánh", href: "/admin/branches" }, title: "Chi tiết chi nhánh" };
    }
    if (location.pathname.startsWith("/admin/customers/")) {
      return { parent: { title: "Người dùng", href: "/admin/customers" }, title: "Chi tiết người dùng" };
    }
    return { title: "Quản trị CSM" };
  }, [location.pathname]);

  const isLinkActive = (href: string) => {
    if (href === "/admin") {
      return location.pathname === "/admin";
    }
    return location.pathname.startsWith(href);
  };

  const badges = { pendingOrders };

  const logo = (
    <span className="flex items-center gap-2 font-bold text-base text-foreground">
      <span className="w-8 h-8 rounded-xl bg-primary-tint flex items-center justify-center text-sm">🌱</span>
      <span>
        CSM <span className="text-primary font-black">Admin</span>
      </span>
    </span>
  );

  return (
    <div className="min-h-screen flex bg-background text-foreground overflow-x-clip">
      {/* Sidebar Desktop: cố định theo viewport, menu tự cuộn riêng khi dài */}
      <aside
        className="w-60 bg-surface border-r border-border hidden md:flex flex-col h-dvh fixed inset-y-0 left-0 z-30"
        aria-label="Thanh điều hướng quản trị"
      >
        <div className="h-14 flex items-center px-5 shrink-0">
          <Link
            to="/admin"
            className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            aria-label="Về trang tổng quan CSM Admin"
          >
            {logo}
          </Link>
        </div>

        <nav className="flex-1 px-3 py-2 flex flex-col gap-4 overflow-y-auto" aria-label="Menu quản trị máy tính">
          <NavLinks groups={visibleGroups} isLinkActive={isLinkActive} badges={badges} />
        </nav>

        <div className="p-3 border-t border-border shrink-0">
          <AccountMenu roleLine={roleLine} />
        </div>
      </aside>

      {/* Vùng nội dung chính */}
      <main className="flex-1 min-w-0 md:pl-60 flex flex-col min-h-screen overflow-x-clip">
        {/* Header Mobile */}
        <header className="h-14 bg-surface/90 backdrop-blur-md border-b border-border flex items-center gap-2 px-3 md:hidden sticky top-0 z-40">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="p-2 rounded-xl text-foreground hover:bg-surface-soft min-h-[40px] min-w-[40px] flex items-center justify-center focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={isMobileMenuOpen ? "Đóng menu quản trị" : "Mở menu quản trị"}
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          {logo}
        </header>

        {/* Breadcrumb (ẩn ở trang Tổng quan vì chỉ có 1 cấp) */}
        <div className={`px-4 sm:px-6 md:px-8 pt-4 text-xs text-muted ${location.pathname === "/admin" ? "hidden" : ""}`}>
          <nav aria-label="Thanh điều hướng phân cấp (Breadcrumb)" className="flex items-center gap-1.5 flex-wrap">
            <Link to="/admin" className="flex items-center gap-1 hover:text-foreground transition-colors font-medium">
              <Home className="w-3.5 h-3.5" />
              <span>Quản trị</span>
            </Link>
            {currentBreadcrumb.parent && (
              <>
                <ChevronRight className="w-3 h-3 text-muted/60" />
                <Link to={currentBreadcrumb.parent.href} className="hover:text-foreground transition-colors font-medium">
                  {currentBreadcrumb.parent.title}
                </Link>
              </>
            )}
            {location.pathname !== "/admin" && (
              <>
                <ChevronRight className="w-3 h-3 text-muted/60" />
                <span className="font-semibold text-foreground truncate max-w-[200px] sm:max-w-none">
                  {currentBreadcrumb.title}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Ngăn kéo Menu Mobile */}
        <AnimatePresence>
          {isMobileMenuOpen && (
            <div className="fixed inset-0 z-50 flex md:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsMobileMenuOpen(false)}
                className="fixed inset-0 bg-black/50 backdrop-blur-xs"
              />
              <motion.div
                initial={{ x: "-100%" }}
                animate={{ x: 0 }}
                exit={{ x: "-100%" }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="relative w-[280px] max-w-[85vw] bg-surface h-full shadow-2xl flex flex-col z-10 border-r border-border"
              >
                <div className="h-14 px-4 border-b border-border flex items-center justify-between">
                  {logo}
                  <button
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="p-2 rounded-xl text-muted hover:text-foreground hover:bg-surface-soft min-h-[40px] min-w-[40px] flex items-center justify-center"
                    aria-label="Đóng menu"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="flex-1 p-3 flex flex-col gap-4 overflow-y-auto" aria-label="Menu quản trị di động">
                  <NavLinks
                    groups={visibleGroups}
                    isLinkActive={isLinkActive}
                    badges={badges}
                    onNavigate={() => setIsMobileMenuOpen(false)}
                  />
                </nav>

                <div className="p-3 border-t border-border shrink-0">
                  <AccountMenu roleLine={roleLine} onNavigate={() => setIsMobileMenuOpen(false)} />
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Nội dung trang */}
        <div className={`flex-1 overflow-auto bg-background px-4 sm:px-6 md:px-8 pb-8 ${location.pathname === "/admin" ? "pt-5" : "pt-3"}`}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="w-full flex-1"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <GlobalToast />
    </div>
  );
}
