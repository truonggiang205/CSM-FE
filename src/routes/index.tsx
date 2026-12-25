import React, { lazy, Suspense, useLayoutEffect } from "react";
import { createBrowserRouter, RouterProvider, Navigate } from "react-router-dom";
import PublicLayout from "../layouts/PublicLayout";
import AdminLayout from "../layouts/AdminLayout";
import { ProtectedRoute } from "../modules/auth/components/ProtectedRoute";

// Lazy-loaded route components for optimized bundle splitting
const HomePage = lazy(() =>
  import("../modules/home/pages/HomePage").then((m) => ({ default: m.HomePage }))
);
const ProductListPage = lazy(() =>
  import("../modules/products/pages/ProductListPage").then((m) => ({ default: m.ProductListPage }))
);
const ProductDetailPage = lazy(() =>
  import("../modules/products/pages/ProductDetailPage").then((m) => ({ default: m.ProductDetailPage }))
);
const WishlistPage = lazy(() =>
  import("../modules/products/pages/WishlistPage").then((m) => ({ default: m.WishlistPage }))
);
const AdminReviewsPage = lazy(() =>
  import("../modules/reviews/pages/AdminReviewsPage").then((m) => ({ default: m.AdminReviewsPage }))
);
const CheckoutPage = lazy(() =>
  import("../modules/checkout/pages/CheckoutPage").then((m) => ({ default: m.CheckoutPage }))
);
const CartPage = lazy(() =>
  import("../modules/cart/pages/CartPage").then((m) => ({ default: m.CartPage }))
);
const DashboardPage = lazy(() =>
  import("../modules/dashboard/pages/DashboardPage").then((m) => ({ default: m.DashboardPage }))
);
const OrderListPage = lazy(() =>
  import("../modules/orders/pages/OrderListPage").then((m) => ({ default: m.OrderListPage }))
);
const AdminOrderDetailPage = lazy(() =>
  import("../modules/orders/pages/AdminOrderDetailPage").then((m) => ({ default: m.AdminOrderDetailPage }))
);
const MyOrdersPage = lazy(() =>
  import("../modules/orders/pages/MyOrdersPage").then((m) => ({ default: m.MyOrdersPage }))
);
const OrderDetailPage = lazy(() =>
  import("../modules/orders/pages/OrderDetailPage").then((m) => ({ default: m.OrderDetailPage }))
);
const InventoryPage = lazy(() =>
  import("../modules/inventory/pages/InventoryPage").then((m) => ({ default: m.InventoryPage }))
);
const RestockPage = lazy(() =>
  import("../modules/inventory/pages/RestockPage").then((m) => ({ default: m.RestockPage }))
);
const LowStockAlertsPage = lazy(() =>
  import("../modules/inventory/pages/LowStockAlertsPage").then((m) => ({ default: m.LowStockAlertsPage }))
);
const CashFlowPage = lazy(() =>
  import("../modules/cash/pages/CashFlowPage").then((m) => ({ default: m.CashFlowPage }))
);
const AdminProductListPage = lazy(() =>
  import("../modules/products/pages/AdminProductListPage").then((m) => ({ default: m.AdminProductListPage }))
);
const AdminProductFormPage = lazy(() =>
  import("../modules/products/pages/AdminProductFormPage").then((m) => ({ default: m.AdminProductFormPage }))
);
const AdminVoucherListPage = lazy(() =>
  import("../modules/discounts/pages/AdminVoucherListPage").then((m) => ({ default: m.AdminVoucherListPage }))
);
const AdminVoucherFormPage = lazy(() =>
  import("../modules/discounts/pages/AdminVoucherFormPage").then((m) => ({ default: m.AdminVoucherFormPage }))
);
const AdminStorefrontPage = lazy(() =>
  import("../modules/storefront/pages/AdminStorefrontPage").then((m) => ({ default: m.AdminStorefrontPage }))
);
const AdminFlashSaleListPage = lazy(() =>
  import("../modules/discounts/pages/AdminFlashSaleListPage").then((m) => ({ default: m.AdminFlashSaleListPage }))
);
const AdminFlashSaleFormPage = lazy(() =>
  import("../modules/discounts/pages/AdminFlashSaleFormPage").then((m) => ({ default: m.AdminFlashSaleFormPage }))
);
const AdminComboListPage = lazy(() =>
  import("../modules/discounts/pages/AdminComboListPage").then((m) => ({ default: m.AdminComboListPage }))
);
const AdminComboFormPage = lazy(() =>
  import("../modules/discounts/pages/AdminComboFormPage").then((m) => ({ default: m.AdminComboFormPage }))
);
const DealsPage = lazy(() =>
  import("../modules/discounts/pages/DealsPage").then((m) => ({ default: m.DealsPage }))
);
const ComboDetailPage = lazy(() =>
  import("../modules/discounts/pages/ComboDetailPage").then((m) => ({ default: m.ComboDetailPage }))
);
const ExplorePage = lazy(() =>
  import("../modules/home/pages/ExplorePage").then((m) => ({ default: m.ExplorePage }))
);
const BranchesPage = lazy(() =>
  import("../modules/branches/pages/BranchesPage").then((m) => ({ default: m.BranchesPage }))
);
const BranchFormPage = lazy(() =>
  import("../modules/branches/pages/BranchFormPage").then((m) => ({ default: m.BranchFormPage }))
);
const CustomersPage = lazy(() =>
  import("../modules/customers/pages/CustomersPage").then((m) => ({ default: m.CustomersPage }))
);
const CustomerDetailPage = lazy(() =>
  import("../modules/customers/pages/CustomerDetailPage").then((m) => ({ default: m.CustomerDetailPage }))
);
const SettingsPage = lazy(() =>
  import("../modules/settings/pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);
const LoginPage = lazy(() =>
  import("../modules/auth/pages/LoginPage").then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import("../modules/auth/pages/RegisterPage").then((m) => ({ default: m.RegisterPage }))
);
const ForgotPasswordPage = lazy(() =>
  import("../modules/auth/pages/ForgotPasswordPage").then((m) => ({ default: m.ForgotPasswordPage }))
);
const ProfilePage = lazy(() =>
  import("../modules/auth/pages/ProfilePage").then((m) => ({ default: m.ProfilePage }))
);
const UnauthorizedPage = lazy(() =>
  import("../modules/auth/pages/UnauthorizedPage").then((m) => ({ default: m.UnauthorizedPage }))
);
const NotFoundPage = lazy(() =>
  import("../modules/common/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage }))
);

/**
 * Skeleton fallback cho toàn bộ routes khi đang tải chunk qua mạng
 */
function PageSkeletonFallback() {
  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-7xl space-y-6 animate-pulse" role="status" aria-label="Đang tải trang">
      <div className="flex items-center justify-between">
        <div className="h-8 w-44 bg-surface-soft border border-border/60 rounded-2xl" />
        <div className="h-8 w-28 bg-surface-soft border border-border/60 rounded-2xl" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="h-44 bg-surface-soft border border-border/60 rounded-3xl" />
        <div className="h-44 bg-surface-soft border border-border/60 rounded-3xl" />
        <div className="h-44 bg-surface-soft border border-border/60 rounded-3xl" />
      </div>
      <div className="h-72 bg-surface-soft border border-border/60 rounded-3xl" />
    </div>
  );
}

function ScrollToTopOnMount({ children }: { children: React.ReactNode }) {
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    const raf = requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    });
    return () => cancelAnimationFrame(raf);
  }, []);
  return <>{children}</>;
}

const withSuspense = (Component: React.ComponentType) => (
  <Suspense fallback={<PageSkeletonFallback />}>
    <ScrollToTopOnMount>
      <Component />
    </ScrollToTopOnMount>
  </Suspense>
);

const router = createBrowserRouter([
  {
    path: "/",
    element: <PublicLayout />,
    children: [
      {
        index: true,
        element: withSuspense(HomePage),
      },
      {
        path: "products",
        element: withSuspense(ProductListPage),
      },
      {
        path: "products/:id",
        element: withSuspense(ProductDetailPage),
      },
      {
        path: "wishlist",
        element: withSuspense(WishlistPage),
      },
      {
        path: "deals",
        element: withSuspense(DealsPage),
      },
      {
        path: "discounts",
        element: withSuspense(DealsPage),
      },
      {
        path: "combos",
        element: <Navigate to="/deals?tab=combo" replace />,
      },
      {
        path: "combos/:id",
        element: withSuspense(ComboDetailPage),
      },
      {
        path: "explore",
        element: withSuspense(ExplorePage),
      },
      {
        path: "cart",
        element: withSuspense(CartPage),
      },
      {
        path: "checkout",
        element: withSuspense(CheckoutPage),
      },
      {
        path: "login",
        element: withSuspense(LoginPage),
      },
      {
        path: "register",
        element: withSuspense(RegisterPage),
      },
      {
        path: "forgot-password",
        element: withSuspense(ForgotPasswordPage),
      },
      {
        path: "unauthorized",
        element: withSuspense(UnauthorizedPage),
      },
      // Các route khách hàng cần đăng nhập
      {
        element: <ProtectedRoute />,
        children: [
          {
            path: "orders",
            element: withSuspense(MyOrdersPage),
          },
          {
            path: "orders/:id",
            element: withSuspense(OrderDetailPage),
          },
          {
            path: "profile",
            element: withSuspense(ProfilePage),
          },
        ],
      },
      {
        path: "*",
        element: withSuspense(NotFoundPage),
      },
    ],
  },
  {
    path: "/admin",
    element: <ProtectedRoute allowedRoles={["STAFF", "BRANCH_MANAGER", "ADMIN"]} />,
    children: [
      {
        element: <AdminLayout />,
        children: [
          {
            index: true,
            element: withSuspense(DashboardPage),
          },
          {
            path: "orders",
            element: withSuspense(OrderListPage),
          },
          {
            path: "orders/:id",
            element: withSuspense(AdminOrderDetailPage),
          },
          {
            path: "profile",
            element: withSuspense(ProfilePage),
          },
          {
            // Nhân viên được xem tồn kho chi nhánh mình (chỉ đọc, không nhập kho)
            path: "inventory",
            element: withSuspense(InventoryPage),
          },
          {
            path: "inventory/alerts",
            element: withSuspense(LowStockAlertsPage),
          },
          {
            element: <ProtectedRoute allowedRoles={["BRANCH_MANAGER", "ADMIN"]} />,
            children: [
              {
                // ADMIN: mọi chi nhánh, xác nhận nhận tiền; quản lý: chỉ xem chi nhánh mình
                path: "cash",
                element: withSuspense(CashFlowPage),
              },
              {
                path: "storefront",
                element: withSuspense(AdminStorefrontPage),
              },
              {
                // ADMIN: mọi người dùng; quản lý chi nhánh: nhân viên chi nhánh mình
                path: "customers",
                element: withSuspense(CustomersPage),
              },
            ],
          },
          {
            element: <ProtectedRoute allowedRoles={["ADMIN"]} />,
            children: [
              {
                // Chỉ công ty nhập hàng cho chi nhánh
                path: "inventory/restock",
                element: withSuspense(RestockPage),
              },
              {
                path: "products",
                element: withSuspense(AdminProductListPage),
              },
              {
                path: "products/new",
                element: withSuspense(AdminProductFormPage),
              },
              {
                path: "products/:id",
                element: withSuspense(AdminProductFormPage),
              },
              {
                path: "products/:id/edit",
                element: withSuspense(AdminProductFormPage),
              },
              {
                path: "reviews",
                element: withSuspense(AdminReviewsPage),
              },
              {
                path: "branches",
                element: withSuspense(BranchesPage),
              },
              {
                path: "branches/new",
                element: withSuspense(BranchFormPage),
              },
              {
                path: "branches/:id",
                element: withSuspense(BranchFormPage),
              },
              {
                path: "branches/:id/edit",
                element: withSuspense(BranchFormPage),
              },
              {
                path: "customers/:id",
                element: withSuspense(CustomerDetailPage),
              },
              {
                path: "settings",
                element: withSuspense(SettingsPage),
              },
            ],
          },
          {
            element: <ProtectedRoute allowedRoles={["ADMIN"]} />,
            children: [
              {
                path: "vouchers",
                element: withSuspense(AdminVoucherListPage),
              },
              {
                path: "vouchers/new",
                element: withSuspense(AdminVoucherFormPage),
              },
              {
                path: "vouchers/:id",
                element: withSuspense(AdminVoucherFormPage),
              },
              {
                path: "vouchers/:id/edit",
                element: withSuspense(AdminVoucherFormPage),
              },
              {
                path: "flash-sales",
                element: withSuspense(AdminFlashSaleListPage),
              },
              {
                path: "flash-sales/new",
                element: withSuspense(AdminFlashSaleFormPage),
              },
              {
                path: "flash-sales/:id",
                element: withSuspense(AdminFlashSaleFormPage),
              },
              {
                path: "flash-sales/:id/edit",
                element: withSuspense(AdminFlashSaleFormPage),
              },
              {
                path: "combos",
                element: withSuspense(AdminComboListPage),
              },
              {
                path: "combos/new",
                element: withSuspense(AdminComboFormPage),
              },
              {
                path: "combos/:id",
                element: withSuspense(AdminComboFormPage),
              },
              {
                path: "combos/:id/edit",
                element: withSuspense(AdminComboFormPage),
              },
            ],
          },
        ],
      },
    ],
  },
  {
    path: "*",
    element: withSuspense(NotFoundPage),
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
