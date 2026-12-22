import React, { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuthStore } from "../../../store/useAuthStore";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { PasswordInput } from "../../../components/ui/PasswordInput";
import { Label } from "../../../components/ui/Label";
import { authApi } from "../../../api/authApi";
import {
  UserPlus,
  AlertCircle,
  CheckCircle2,
  Mail,
  Info,
  ArrowLeft,
} from "lucide-react";
import { PHONE_HINT, isValidPhone, normalizePhone } from "../../../lib/phone";

function errorText(err: any, fallback: string): string {
  const msg = err?.response?.data?.message || err?.message;
  if (Array.isArray(msg)) return msg.join(", ");
  return typeof msg === "string" && msg ? msg : fallback;
}

export function RegisterPage() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  // Bước 2: nhập mã OTP xác thực email
  const [step, setStep] = useState<"form" | "otp">("form");
  const [otp, setOtp] = useState("");
  const [otpInfo, setOtpInfo] = useState("");
  const [devCode, setDevCode] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const { setAuth, isAuthenticated } = useAuthStore();
  const navigate = useNavigate();

  const cleanPhone = normalizePhone(phone);
  const normalizedEmail = email.trim().toLowerCase();

  /** Tạo tài khoản (kèm mã OTP nếu server yêu cầu) */
  const createAccount = async (code?: string) => {
    const data = await authApi.register({
      email: normalizedEmail,
      password,
      fullName: fullName.trim(),
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      ...(code ? { otp: code } : {}),
    });
    setSuccessMsg("Đăng ký thành công! Đang chuyển hướng...");
    setAuth(data.user, data.accessToken, data.refreshToken);
    setTimeout(() => {
      navigate("/", { replace: true });
    }, 1000);
  };

  /** Gửi (hoặc gửi lại) mã OTP tới email; server không bắt buộc OTP thì tạo tài khoản luôn */
  const sendOtp = async () => {
    const res = await authApi.sendRegisterOtp(normalizedEmail);
    if (!res.required) {
      await createAccount();
      return;
    }
    setOtpInfo(res.message);
    setDevCode(res.devCode || "");
    setCooldown(res.resendAfter || 60);
    setStep("otp");
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (fullName && !fullName.trim()) {
      setErrorMsg("Họ và tên không được chỉ gồm khoảng trắng");
      return;
    }

    if (fullName.trim().length > 100) {
      setErrorMsg("Họ và tên không vượt quá 100 ký tự");
      return;
    }

    if (password.length < 6) {
      setErrorMsg("Mật khẩu phải chứa ít nhất 6 ký tự");
      return;
    }

    // Server băm mật khẩu bằng bcrypt, chỉ nhận tối đa 72 byte; báo ngay ở bước này thay vì cắt bớt trong ô nhập
    if (new TextEncoder().encode(password).length > 72) {
      setErrorMsg("Mật khẩu quá dài (tối đa 72 ký tự không dấu)");
      return;
    }

    if (!password.trim()) {
      setErrorMsg("Mật khẩu không được chỉ gồm khoảng trắng");
      return;
    }

    if (cleanPhone && !isValidPhone(cleanPhone)) {
      setErrorMsg(`Số điện thoại không hợp lệ (${PHONE_HINT})`);
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg("Mật khẩu xác nhận không khớp");
      return;
    }

    setLoading(true);
    try {
      await sendOtp();
    } catch (err: any) {
      setErrorMsg(
        errorText(err, "Không gửi được mã xác thực. Vui lòng thử lại."),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (!/^\d{6}$/.test(otp)) {
      setErrorMsg("Mã xác thực gồm 6 chữ số");
      return;
    }
    setLoading(true);
    try {
      await createAccount(otp);
    } catch (err: any) {
      setErrorMsg(
        errorText(err, "Đăng ký thất bại. Vui lòng kiểm tra lại thông tin."),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setErrorMsg("");
    setLoading(true);
    try {
      await sendOtp();
      setOtp("");
    } catch (err: any) {
      setErrorMsg(errorText(err, "Không gửi lại được mã. Vui lòng thử lại."));
    } finally {
      setLoading(false);
    }
  };

  // Đã đăng nhập (và không phải vừa đăng ký xong) thì về trang chủ
  if (isAuthenticated && !successMsg) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-surface p-8 sm:p-10 rounded-3xl border border-border shadow-card space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary text-xl mx-auto shadow-sm">
            ✨
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Đăng ký tài khoản
          </h1>
          <p className="text-muted text-xs sm:text-sm">
            {step === "form"
              ? "Trở thành thành viên của CSM Store để nhận nhiều ưu đãi"
              : "Bước 2/2: xác thực email để hoàn tất đăng ký"}
          </p>
        </div>

        {step === "otp" && otpInfo && !successMsg && (
          <div className="p-3.5 rounded-2xl bg-primary-tint border border-primary/20 text-xs text-foreground flex gap-2">
            <Mail className="w-4 h-4 shrink-0 text-primary" />
            <span>{otpInfo} Hãy kiểm tra cả thư mục Spam/Quảng cáo.</span>
          </div>
        )}

        {step === "otp" && devCode && !successMsg && (
          <div
            className="p-3.5 rounded-2xl bg-warning-pastel border border-warning/30 text-xs text-foreground flex gap-2"
            data-testid="dev-register-code"
          >
            <Info className="w-4 h-4 shrink-0" />
            <span>
              Máy chủ chưa cấu hình email (chế độ demo). Mã xác thực của bạn:{" "}
              <b className="tracking-widest">{devCode}</b>
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-danger-pastel border border-danger/25 text-danger-dark text-xs flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 rounded-2xl bg-success-pastel border border-primary/25 text-primary-dark text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {step === "otp" ? (
          <form onSubmit={handleVerify} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="register-otp">
                Mã xác thực gửi tới {normalizedEmail}
              </Label>
              <Input
                id="register-otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                autoFocus
                placeholder="6 chữ số"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                className="tracking-[0.4em] font-semibold placeholder:tracking-normal placeholder:font-normal"
              />
            </div>
            <Button
              type="submit"
              disabled={loading || !!successMsg}
              className="w-full h-11 text-sm font-semibold shadow-sm"
            >
              {loading ? "Đang tạo tài khoản..." : "Xác nhận và tạo tài khoản"}
            </Button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                className="text-muted hover:text-foreground cursor-pointer inline-flex items-center gap-1"
                onClick={() => {
                  setStep("form");
                  setErrorMsg("");
                  setOtp("");
                }}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Sửa thông tin
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={handleResend}
                className="text-primary font-semibold hover:underline disabled:text-muted disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
              >
                {cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : "Gửi lại mã"}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="register-name">Họ và tên</Label>
              <Input
                id="register-name"
                type="text"
                required
                placeholder="Nguyễn Văn A"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-phone">
                Số điện thoại{" "}
                <span className="text-muted font-normal">(không bắt buộc)</span>
              </Label>
              <Input
                id="register-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0901 234 567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-email">Email</Label>
              <Input
                id="register-email"
                type="email"
                autoComplete="email"
                required
                placeholder="ten@csm.vn"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-password">
                Mật khẩu (ít nhất 6 ký tự)
              </Label>
              <PasswordInput
                maxLength={128}
                id="register-password"
                autoComplete="new-password"
                required
                minLength={6}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="register-confirm-password">
                Xác nhận mật khẩu
              </Label>
              <PasswordInput
                maxLength={128}
                id="register-confirm-password"
                autoComplete="new-password"
                required
                minLength={6}
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 text-sm font-semibold shadow-sm mt-2"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Đang gửi mã xác thực...
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <UserPlus className="w-4 h-4" />
                  Đăng ký tài khoản
                </span>
              )}
            </Button>
          </form>
        )}

        <div className="text-center pt-2 border-t border-border/60">
          <p className="text-xs text-muted">
            Đã có tài khoản?{" "}
            <Link
              to="/login"
              className="text-primary font-semibold hover:underline"
            >
              Đăng nhập ngay
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default RegisterPage;
