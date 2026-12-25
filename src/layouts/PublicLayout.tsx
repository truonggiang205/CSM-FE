import React, { useState, useEffect } from "react";
import { Outlet, NavLink, Link, useNavigate, useLocation } from "react-router-dom";
import { useReducedMotion, motion, AnimatePresence } from "framer-motion";
import {
  Heart,
  ShoppingCart,
  Search,
  X,
  Store,
  Truck,
  ShieldCheck,
  Clock,
  Phone,
  Mail,
  MapPin,
  Send,
  Facebook,
  Instagram,
  Youtube,
  CheckCircle2,
  LogIn,
  LogOut,
  Sparkles,
  Menu,
  User,
  ShoppingBag,
  Zap,
} from "lucide-react";
import { useCartStore } from "../store/useCartStore";
import { useWishlistStore } from "../store/useWishlistStore";
import { useAuthStore } from "../store/useAuthStore";
import { CartDrawer } from "../modules/cart/components/CartDrawer";
import { GlobalToast } from "../components/ui/GlobalToast";
import { CartToast } from "../components/ui/CartToast";
import { Button } from "../components/ui/Button";
import { BranchSelector } from "../components/branch/BranchSelector";
import { AnnouncementBar } from "../components/storefront/AnnouncementBar";
import { UserAvatar } from "../components/ui/UserAvatar";
import { AccountMenu } from "../components/storefront/AccountMenu";
import { NotificationBell } from "../components/storefront/NotificationBell";
import { PromoPopup } from "../components/storefront/PromoPopup";
import apiClient from "../api/apiClient";
import { useCartFlashSaleSync } from "../hooks/useCartFlashSaleSync";
import { useCartPriceSync } from "../hooks/useCartPriceSync";
import { useStoreSettings } from "../hooks/useStoreSettings";

export default function PublicLayout() {
  const { toggleCart, getTotalItems } = useCartStore();
  // Giỏ hàng tự về giá gốc khi Flash Sale kết thúc
  useCartFlashSaleSync();
  useCartPriceSync();
  const { user, isAuthenticated, logout } = useAuthStore();
  const { productIds: wishlistIds, synced: isWishlistSynced, syncFromServer: syncWishlist } = useWishlistStore();
  // Mỗi lần mở web: lấy danh sách yêu thích của tài khoản. Lỗi mạng thì giữ danh sách trên máy, lần mở sau thử lại
  useEffect(() => {
    if (isAuthenticated && !isWishlistSynced) syncWishlist().catch(() => undefined);
  }, [isAuthenticated, isWishlistSynced, syncWishlist, user?.id]);
  const navigate = useNavigate();
  const location = useLocation();
  const shouldReduceMotion = useReducedMotion();

  const totalItems = getTotalItems();

  // Search state
  const [searchQuery, setSearchQuery] = useState("");

  // Mobile navigation drawer state
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Newsletter state
  const [newsletterEmail, setNewsletterEmail] = useState("");
  // Hotline, email, giờ mở cửa do admin cấu hình ở trang Cài đặt
  const { settings: storeSettings } = useStoreSettings();
  const [newsletterSubscribed, setNewsletterSubscribed] = useState(false);

  // Đóng menu mobile khi đổi trang
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  // Cuộn lên đầu khi sang trang khác hoặc đổi số trang (?page=),
  // không cuộn khi gõ tìm kiếm / đổi bộ lọc trên cùng một trang.
  const pageParam = new URLSearchParams(location.search).get("page");
  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
    const resetScroll = () => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    resetScroll();
    const raf = requestAnimationFrame(resetScroll);
    const timer = setTimeout(resetScroll, 50);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [location.pathname, pageParam]);

  // Sync search input with URL `q` param when on /products
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const q = params.get("q");
    if (q !== null) {
      setSearchQuery(q);
    } else if (!location.pathname.startsWith("/products")) {
      setSearchQuery("");
    }
  }, [location.pathname, location.search]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      navigate(`/products?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate("/products");
    }
  };

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newsletterEmail.trim();
    if (!trimmed) return;
    try {
      await apiClient.post("/notifications/newsletter/subscribe", { email: trimmed });
      setNewsletterSubscribed(true);
      setNewsletterEmail("");
      setTimeout(() => setNewsletterSubscribed(false), 5000);
    } catch {
      setNewsletterSubscribed(true);
      setNewsletterEmail("");
      setTimeout(() => setNewsletterSubscribed(false), 5000);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground overflow-x-clip">
      {/* Skip to Main Content Link for Keyboard Accessibility (WCAG 2.4.1) */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:bg-primary focus:text-white focus:rounded-xl focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary font-bold text-xs"
      >
        Chuyển đến nội dung chính
      </a>
      {/* Thanh thông báo do Admin/Manager cấu hình */}
      <AnnouncementBar />

      {/* Header Sticky */}
      <header className="sticky top-0 z-50 w-full border-b border-border/80 bg-surface/90 backdrop-blur-md shadow-[0_2px_12px_rgba(78,159,118,0.04)]">
        <div className="container mx-auto flex h-16 items-center justify-between px-3 sm:px-6 gap-2 sm:gap-3">
          {/* Logo & Mobile Menu Button */}
          <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
            {/* Mobile Menu Hamburger */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl text-foreground hover:bg-surface-soft min-h-[40px] min-w-[40px] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
              aria-label={isMobileMenuOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
              aria-expanded={isMobileMenuOpen}
            >
              {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <Link
              to="/"
              className="flex items-center gap-2 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl"
              aria-label="Về trang chủ CSM Store"
            >
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-primary-tint border border-primary/25 flex items-center justify-center text-primary shadow-xs transition-transform duration-200 group-hover:scale-105">
                <Store className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
              </div>
              {/* Điện thoại hẹp chỉ giữ biểu tượng logo để header đủ chỗ cho chi nhánh, giỏ hàng và tài khoản */}
              <div className="hidden sm:flex flex-col">
                <span className="font-extrabold text-base sm:text-lg text-foreground tracking-tight group-hover:text-primary transition-colors flex items-center gap-1">
                  CSM <span className="text-primary font-black">Store</span>
                </span>
                <span className="text-[9px] sm:text-[10px] text-muted -mt-1 font-semibold tracking-wider hidden sm:inline">
                  PASTEL CONVENIENCE
                </span>
              </div>
            </Link>

            {/* Desktop Navigation Links */}
            <nav className="hidden lg:flex items-center gap-1 text-sm font-medium ml-2">
              <NavLink
                to="/products"
                className={({ isActive }) =>
                  `relative px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-xl ${
                    isActive
                      ? "text-primary font-bold after:absolute after:bottom-0 after:left-3 after:right-3 after:h-0.5 after:bg-primary after:rounded-full"
                      : "text-muted hover:text-primary"
                  }`
                }
              >
                Tất cả sản phẩm
              </NavLink>
              <NavLink
                to="/deals"
                className={({ isActive }) =>
                  `relative px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-xl flex items-center gap-1.5 ${
                    isActive
                      ? "text-accent-dark font-bold after:absolute after:bottom-0 after:left-3 after:right-3 after:h-0.5 after:bg-accent after:rounded-full"
                      : "text-muted hover:text-accent-dark"
                  }`
                }
              >
                <Zap className="w-3.5 h-3.5 fill-current text-accent" />
                <span>Ưu Đãi</span>
              </NavLink>
            </nav>
          </div>

          {/* Global Search Bar (Desktop) */}
          <form
            onSubmit={handleSearchSubmit}
            className="hidden md:flex items-center flex-1 max-w-xs lg:max-w-md mx-2 relative"
            role="search"
          >
            <div className="relative w-full">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm nước ngọt, mì ly, bánh snack, cà phê..."
                className="w-full h-10 pl-10 pr-9 rounded-2xl bg-surface-soft border border-border text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                aria-label="Tìm kiếm sản phẩm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground p-0.5"
                  aria-label="Xoá từ khoá tìm kiếm"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </form>

          {/* Right Actions: BranchSelector + Cart + Auth */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <BranchSelector />

            <Link
              to="/wishlist"
              aria-label={`Sản phẩm yêu thích (${wishlistIds.length} món)`}
              className="relative hidden sm:flex items-center justify-center w-10 h-10 rounded-2xl text-foreground hover:bg-primary-tint/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
            >
              <Heart className="w-5 h-5" aria-hidden="true" />
              {wishlistIds.length > 0 && (
                <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] px-1.5 items-center justify-center rounded-full bg-rose-500 text-[11px] font-extrabold text-white shadow-sm ring-2 ring-surface">
                  {wishlistIds.length}
                </span>
              )}
            </Link>

            {/* Nút mở giỏ hàng kèm hiệu ứng nảy badge */}
            <Button
              variant="ghost"
              size="icon"
              className="relative hover:bg-primary-tint/60 text-foreground rounded-2xl h-10 w-10 min-h-[40px] min-w-[40px] flex items-center justify-center focus-visible:ring-2 focus-visible:ring-primary cursor-pointer shrink-0"
              onClick={toggleCart}
              aria-label={`Mở giỏ hàng (${totalItems} món)`}
            >
              <ShoppingCart className="w-5 h-5 text-foreground" />
              {totalItems > 0 && (
                <motion.span
                  key={totalItems}
                  initial={shouldReduceMotion ? false : { scale: 0.6 }}
                  animate={shouldReduceMotion ? { scale: 1 } : { scale: [1, 1.35, 1] }}
                  transition={{ duration: 0.3, ease: "easeOut" }}
                  className="absolute -top-1 -right-1 flex h-5 min-w-[20px] px-1.5 items-center justify-center rounded-full bg-accent-dark text-[11px] font-extrabold text-white shadow-sm ring-2 ring-surface"
                >
                  {totalItems}
                </motion.span>
              )}
            </Button>

            {/* Tài khoản: gom hồ sơ, đơn hàng, khu quản trị, đăng xuất vào một menu xổ */}
            {/* Chuông thông báo trạng thái đơn hàng (chỉ khi đã đăng nhập) */}
            {isAuthenticated && <NotificationBell />}

            {isAuthenticated ? (
              <AccountMenu user={user} onLogout={logout} />
            ) : (
              <Link
                to="/login"
                aria-label="Đăng nhập"
                className="text-xs font-bold px-2.5 sm:px-3.5 py-2 rounded-xl text-primary-dark bg-primary-tint/70 hover:bg-primary-tint border border-primary/20 transition-all focus-visible:ring-2 focus-visible:ring-primary flex items-center gap-1 shadow-xs shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Đăng nhập</span>
              </Link>
            )}
          </div>
        </div>

        {/* Global Search Bar (Mobile Only) */}
        <div className="md:hidden px-3 pb-2.5 pt-0.5 border-t border-border/40">
          <form onSubmit={handleSearchSubmit} className="relative w-full" role="search">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm nước ngọt, mì ly, bánh snack..."
              className="w-full h-9 pl-9 pr-9 rounded-xl bg-surface-soft border border-border text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              aria-label="Tìm kiếm sản phẩm trên di động"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-1 top-1/2 -translate-y-1/2 text-muted hover:text-foreground p-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
                aria-label="Xoá tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </form>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-[60] flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-sm"
              aria-hidden="true"
            />
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="relative w-[280px] max-w-[85vw] bg-surface h-full shadow-2xl flex flex-col z-10 border-r border-border"
            >
              <div className="p-4 border-b border-border flex items-center justify-between">
                <Link
                  to="/"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center gap-2 font-bold text-foreground"
                >
                  <div className="w-8 h-8 rounded-xl bg-primary-tint border border-primary/25 flex items-center justify-center text-primary">
                    <Store className="w-4 h-4" />
                  </div>
                  <span className="text-base font-extrabold">CSM <span className="text-primary font-black">Store</span></span>
                </Link>
                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="p-2 rounded-xl text-muted hover:text-foreground hover:bg-surface-soft min-h-[40px] min-w-[40px] flex items-center justify-center"
                  aria-label="Đóng menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto" aria-label="Menu điều hướng di động">
                <NavLink
                  to="/"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                      isActive
                        ? "bg-primary-tint text-primary-dark font-bold border border-primary/25"
                        : "text-muted hover:bg-surface-soft hover:text-foreground"
                    }`
                  }
                >
                  <Store className="w-4 h-4" />
                  Trang chủ
                </NavLink>

                <NavLink
                  to="/products"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                      isActive
                        ? "bg-primary-tint text-primary-dark font-bold border border-primary/25"
                        : "text-muted hover:bg-surface-soft hover:text-foreground"
                    }`
                  }
                >
                  <ShoppingBag className="w-4 h-4" />
                  Tất cả sản phẩm
                </NavLink>

                <NavLink
                  to="/deals"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                      isActive
                        ? "bg-accent-tint text-accent-dark font-bold border border-accent/25"
                        : "text-muted hover:bg-surface-soft hover:text-foreground"
                    }`
                  }
                >
                  <Zap className="w-4 h-4 fill-current text-accent" />
                  Ưu Đãi
                </NavLink>

                <NavLink
                  to="/wishlist"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                      isActive
                        ? "bg-primary-tint text-primary-dark font-bold border border-primary/25"
                        : "text-muted hover:bg-surface-soft hover:text-foreground"
                    }`
                  }
                >
                  <Heart className="w-4 h-4" />
                  Sản phẩm yêu thích
                </NavLink>

                {isAuthenticated && (
                  <NavLink
                    to="/orders"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                        isActive
                          ? "bg-primary-tint text-primary-dark font-bold border border-primary/25"
                          : "text-muted hover:bg-surface-soft hover:text-foreground"
                      }`
                    }
                  >
                    <Truck className="w-4 h-4" />
                    Đơn hàng của tôi
                  </NavLink>
                )}

                {isAuthenticated && (
                  <NavLink
                    to="/profile"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                        isActive
                          ? "bg-primary-tint text-primary-dark font-bold border border-primary/25"
                          : "text-muted hover:bg-surface-soft hover:text-foreground"
                      }`
                    }
                  >
                    <User className="w-4 h-4" />
                    Hồ sơ cá nhân
                  </NavLink>
                )}

                {isAuthenticated && user?.role !== "CUSTOMER" && (
                  <NavLink
                    to="/admin"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
                        isActive
                          ? "bg-primary text-white"
                          : "bg-pastel-mint text-primary-dark border border-primary/25 hover:bg-primary-tint"
                      }`
                    }
                  >
                    <Sparkles className="w-4 h-4" />
                    Khu vực Quản trị
                  </NavLink>
                )}
              </nav>

              <div className="p-4 border-t border-border space-y-3 bg-surface-soft/40">
                {isAuthenticated ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5 px-2">
                      <UserAvatar
                        avatarUrl={user?.avatarUrl}
                        name={user?.fullName}
                        email={user?.email}
                        className="w-9 h-9 rounded-xl text-xs"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold truncate text-foreground">
                          {user?.fullName || user?.email?.split("@")[0]}
                        </p>
                        <p className="text-[10px] text-muted truncate">{user?.email}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        logout();
                        setIsMobileMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-danger-dark bg-danger-pastel/70 hover:bg-danger-pastel border border-danger/25 transition-all"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Đăng xuất
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to="/login"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-primary-tint text-primary-dark border border-primary/20"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      Đăng nhập
                    </Link>
                    <Link
                      to="/register"
                      onClick={() => setIsMobileMenuOpen(false)}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-primary text-white"
                    >
                      Đăng ký
                    </Link>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Popup khuyến mãi (tối đa 1 lần/ngày) */}
      <PromoPopup />

      {/* Main Outlet with Page Transition */}
      <main id="main-content" className="flex-1 min-h-[70vh] overflow-x-clip" tabIndex={-1}>
        <motion.div
          key={location.pathname}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="w-full flex-1"
        >
          <Outlet />
        </motion.div>
      </main>

      {/* Dải 3 cam kết dịch vụ */}
      <section className="border-t border-b border-border bg-surface-soft/80 py-7" aria-label="Cam kết dịch vụ">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
            <div className="flex items-center gap-4 p-4 rounded-3xl bg-surface border border-border/70 shadow-card">
              <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary shrink-0 shadow-xs">
                <Truck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground">Giao hàng siêu tốc 30 phút</h3>
                <p className="text-xs text-muted mt-0.5 leading-relaxed">
                  Đóng gói cẩn thận và giao nhanh từ cửa hàng CSM gần bạn nhất.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 p-4 rounded-3xl bg-surface border border-border/70 shadow-card">
              <div className="w-12 h-12 rounded-2xl bg-accent-tint border border-accent/20 flex items-center justify-center text-accent-dark shrink-0 shadow-xs">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground">100% Tươi mới & An toàn</h3>
                <p className="text-xs text-muted mt-0.5 leading-relaxed">
                  Kiểm soát hạn dùng nghiêm ngặt, đạt chuẩn an toàn vệ sinh thực phẩm.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 p-4 rounded-3xl bg-surface border border-border/70 shadow-card">
              <div className="w-12 h-12 rounded-2xl bg-pastel-sky border border-info/20 flex items-center justify-center text-info-dark shrink-0 shadow-xs">
                <Clock className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground">Phục vụ 24/7 tiện lợi</h3>
                <p className="text-xs text-muted mt-0.5 leading-relaxed">
                  Sẵn sàng phục vụ đồ ăn nóng sốt và nhu yếu phẩm ngày cũng như đêm.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer 4 cột chuẩn bán lẻ */}
      <footer className="bg-surface border-t border-border pt-12 pb-8">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 pb-10 border-b border-border/80">
            {/* Cột 1: Giới thiệu & Mạng xã hội */}
            <div className="space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary font-bold shadow-xs">
                  <Store className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-extrabold text-base text-foreground tracking-tight">
                    CSM <span className="text-primary font-black">Store</span>
                  </span>
                  <p className="text-[10px] text-muted -mt-0.5 font-semibold">PASTEL CONVENIENCE</p>
                </div>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Chuỗi cửa hàng tiện lợi phong cách tươi mới, mang đến trải nghiệm mua sắm nhanh gọn, đồ ăn thức uống ngon miệng và thân thiện mỗi ngày.
              </p>
              <div className="space-y-2 pt-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted block">
                  Kết nối mạng xã hội
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href="https://facebook.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Facebook CSM Store"
                    className="w-8 h-8 rounded-xl bg-surface-soft border border-border flex items-center justify-center text-muted hover:text-primary hover:border-primary/30 transition-all focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Facebook className="w-4 h-4" />
                  </a>
                  <a
                    href="https://instagram.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Instagram CSM Store"
                    className="w-8 h-8 rounded-xl bg-surface-soft border border-border flex items-center justify-center text-muted hover:text-accent-dark hover:border-accent/30 transition-all focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Instagram className="w-4 h-4" />
                  </a>
                  <a
                    href="https://youtube.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Youtube CSM Store"
                    className="w-8 h-8 rounded-xl bg-surface-soft border border-border flex items-center justify-center text-muted hover:text-danger-dark hover:border-danger/30 transition-all focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Youtube className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </div>

            {/* Cột 2: Hệ thống cửa hàng & Liên hệ */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Hệ thống & Liên hệ</h3>
              <ul className="space-y-2.5 text-xs text-muted">
                <li className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <span>Chi nhánh 1: 123 Lê Lợi, Bến Nghé, Quận 1, TP.HCM</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <span>Chi nhánh 2: 456 Nguyễn Lương Bằng, Quận 7, TP.HCM</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-primary shrink-0" />
                  <span>Hotline đặt hàng: <strong className="text-foreground font-semibold">{storeSettings.hotline}</strong></span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-primary shrink-0" />
                  <span>Email hỗ trợ: <span className="text-foreground">{storeSettings.supportEmail}</span></span>
                </li>
                <li className="flex items-center gap-2 pt-1">
                  <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
                  <span className="font-semibold text-success-dark">Giờ hoạt động: {storeSettings.openingHours}</span>
                </li>
              </ul>
            </div>

            {/* Cột 3: Chính sách & Hỗ trợ */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">Chính sách & Hỗ trợ</h3>
              <ul className="space-y-2 text-xs text-muted">
                <li>
                  <Link to="/products" className="hover:text-primary transition-colors focus-visible:underline">
                    &bull; Hướng dẫn mua sắm & thanh toán
                  </Link>
                </li>
                <li>
                  <span className="hover:text-primary transition-colors cursor-pointer">
                    &bull; Chính sách giao hàng siêu tốc 30 phút
                  </span>
                </li>
                <li>
                  <span className="hover:text-primary transition-colors cursor-pointer">
                    &bull; Chính sách đổi trả sản phẩm trong 24h
                  </span>
                </li>
                <li>
                  <span className="hover:text-primary transition-colors cursor-pointer">
                    &bull; Cam kết an toàn vệ sinh thực phẩm
                  </span>
                </li>
                <li>
                  <span className="hover:text-primary transition-colors cursor-pointer">
                    &bull; Điều khoản sử dụng & bảo mật dữ liệu
                  </span>
                </li>
              </ul>
            </div>

            {/* Cột 4: Đăng ký nhận tin & Ưu đãi */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                Ưu đãi & Bản tin
              </h3>
              <p className="text-xs text-muted leading-relaxed">
                Đăng ký ngay để nhận thông báo khuyến mãi Giờ vàng, combo ăn trưa và voucher <strong className="text-primary-dark font-bold">20.000₫</strong> cho đơn đầu tiên!
              </p>
              <form onSubmit={handleNewsletterSubmit} className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="email"
                    required
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder="Nhập email của bạn..."
                    className="flex-1 h-9 px-3 rounded-xl bg-surface-soft border border-border text-xs text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                    aria-label="Email nhận bản tin"
                  />
                  <Button type="submit" size="sm" className="rounded-xl px-3 font-semibold text-xs shrink-0 shadow-xs">
                    <Send className="w-3.5 h-3.5 mr-1" />
                    Đăng ký
                  </Button>
                </div>
                {newsletterSubscribed && (
                  <p className="text-xs text-success-dark font-medium flex items-center gap-1.5 animate-in fade-in">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    Cảm ơn bạn đã đăng ký nhận tin ưu đãi!
                  </p>
                )}
                <p className="text-[10px] text-muted">
                  Cam kết không spam. Bạn có thể hủy nhận tin bất kỳ lúc nào.
                </p>
              </form>
            </div>
          </div>

          {/* Dòng bản quyền & Cam kết thanh toán */}
          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted text-center sm:text-left">
            <p>
              &copy; {new Date().getFullYear()} CSM Convenience Store. Tất cả quyền được bảo lưu.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 text-[11px]">
              <span className="inline-flex items-center gap-1 text-primary-dark font-semibold">
                🌱 Thực phẩm sạch đạt chuẩn ISO 22000
              </span>
              <span className="text-border hidden sm:inline">&bull;</span>
              <span className="text-muted">
                Hỗ trợ{" "}
                {[
                  storeSettings.enableCod && "COD",
                  storeSettings.enableMomo && "MoMo",
                  storeSettings.enableZalopay && "ZaloPay",
                  storeSettings.enableAtm && "ATM",
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* Global Overlays */}
      <CartDrawer />
      <CartToast />
      <GlobalToast topClass="top-20" />
    </div>
  );
}
