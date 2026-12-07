import React, { useState } from "react";
import { useNavigate, useLocation, Link, Navigate, useSearchParams } from "react-router-dom";
import { useAuthStore } from "../../../store/useAuthStore";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { PasswordInput } from "../../../components/ui/PasswordInput";
import { Label } from "../../../components/ui/Label";
import { authApi } from "../../../api/authApi";
import { LogIn, AlertCircle, CheckCircle2 } from "lucide-react";

/** Chỉ cho phép quay lại đường dẫn nội bộ (chặn open redirect kiểu //evil.com) */
function safeInternalPath(path?: string | null): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return null;
  if (path.startsWith("/login") || path.startsWith("/register") || path.startsWith("/forgot-password")) return null;
  return path;
}

/** Ghép thông báo lỗi từ BE (có thể là mảng thông báo của class-validator) */
function toMessage(msg: unknown, fallback: string): string {
  if (Array.isArray(msg)) return msg.join(", ");
  return typeof msg === "string" && msg ? msg : fallback;
}

/** Trang mặc định sau khi đăng nhập theo vai trò */
function homeForRole(role?: string) {
  return role && ["ADMIN", "BRANCH_MANAGER", "STAFF"].includes(role) ? "/admin" : "/";
}

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const { setAuth, isAuthenticated, user } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const stateFrom = (location.state as any)?.from;
  const from =
    safeInternalPath(stateFrom ? `${stateFrom.pathname || ""}${stateFrom.search || ""}` : null) ||
    safeInternalPath(searchParams.get("redirect"));
  const notice = (location.state as any)?.notice as string | undefined;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setLoading(true);

    try {
      const data = await authApi.login({ email, password });
      setAuth(data.user, data.accessToken, data.refreshToken);

      // Quay lại trang đang mở trước khi đăng nhập; nếu không có thì Admin/Quản lý/Nhân viên vào /admin, khách về trang chủ
      const isAdminRole = ["ADMIN", "BRANCH_MANAGER", "STAFF"].includes(data.user.role);
      const targetPath = from && (isAdminRole || !from.startsWith("/admin")) ? from : homeForRole(data.user.role);

      navigate(targetPath, { replace: true });
    } catch (err: any) {
      setErrorMsg(
        toMessage(err.response?.data?.message || err.message, "Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.")
      );
    } finally {
      setLoading(false);
    }
  };

  // Đã đăng nhập thì không hiện form nữa
  if (isAuthenticated && user && !loading) {
    return <Navigate to={from || homeForRole(user.role)} replace />;
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-surface p-8 sm:p-10 rounded-3xl border border-border shadow-card space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary text-xl mx-auto shadow-sm">
            🌱
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Đăng nhập tài khoản</h1>
          <p className="text-muted text-xs sm:text-sm">
            Hệ thống Cửa hàng Tiện lợi CSM Store
          </p>
        </div>

        {notice && !errorMsg && (
          <div className="p-3.5 rounded-2xl bg-success-pastel border border-primary/25 text-primary-dark text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-danger-pastel border border-danger/25 text-danger-dark text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email</Label>
            <Input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              placeholder="ten@csm.vn"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="login-password">Mật khẩu</Label>
              <Link to="/forgot-password" state={{ email }} className="text-xs text-primary font-semibold hover:underline">
                Quên mật khẩu?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              autoComplete="current-password"
              required
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full h-11 text-sm font-semibold shadow-sm">
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Đang xử lý...
              </span>
            ) : (
              <span className="flex items-center justify-center gap-2">
                <LogIn className="w-4 h-4" />
                Đăng nhập
              </span>
            )}
          </Button>
        </form>

        <div className="text-center pt-2 border-t border-border/60">
          <p className="text-xs text-muted">
            Chưa có tài khoản?{" "}
            <Link to="/register" className="text-primary font-semibold hover:underline">
              Đăng ký ngay
            </Link>
          </p>
        </div>

      </div>
    </div>
  );
}

export default LoginPage;
