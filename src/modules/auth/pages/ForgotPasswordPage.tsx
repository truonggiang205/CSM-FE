import React, { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowLeft, KeyRound, Mail, Info } from "lucide-react";
import { authApi } from "../../../api/authApi";
import { useAuthStore } from "../../../store/useAuthStore";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { PasswordInput } from "../../../components/ui/PasswordInput";
import { Label } from "../../../components/ui/Label";

const RESEND_SECONDS = 60;

function errorText(err: any, fallback: string): string {
  const msg = err?.response?.data?.message || err?.message;
  if (Array.isArray(msg)) return msg.join(", ");
  return typeof msg === "string" && msg ? msg : fallback;
}

/** Quên mật khẩu: bước 1 nhập email nhận mã OTP, bước 2 nhập mã + mật khẩu mới */
export function ForgotPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const [step, setStep] = useState<"email" | "reset">("email");
  const [email, setEmail] = useState<string>((location.state as any)?.email || "");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [info, setInfo] = useState("");
  const [devCode, setDevCode] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (isAuthenticated) {
    return <Navigate to="/profile" replace />;
  }

  const requestCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMsg("");
    setLoading(true);
    try {
      const res = await authApi.forgotPassword(email.trim().toLowerCase());
      setInfo(res.message);
      setDevCode(res.devCode || "");
      setStep("reset");
      setCooldown(RESEND_SECONDS);
    } catch (err) {
      setErrorMsg(errorText(err, "Không gửi được mã xác nhận. Vui lòng thử lại."));
    } finally {
      setLoading(false);
    }
  };

  const submitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (!/^\d{6}$/.test(code)) return setErrorMsg("Mã xác nhận gồm 6 chữ số.");
    if (newPassword.length < 6) return setErrorMsg("Mật khẩu mới phải có ít nhất 6 ký tự.");
    if (newPassword !== confirmPassword) return setErrorMsg("Mật khẩu xác nhận không khớp.");
    setLoading(true);
    try {
      const res = await authApi.resetPassword({ email: email.trim().toLowerCase(), code, newPassword });
      navigate("/login", { replace: true, state: { notice: res.message } });
    } catch (err) {
      setErrorMsg(errorText(err, "Không đặt lại được mật khẩu. Vui lòng thử lại."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-surface p-8 sm:p-10 rounded-3xl border border-border shadow-card space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary mx-auto shadow-sm">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Quên mật khẩu</h1>
          <p className="text-muted text-xs sm:text-sm">
            {step === "email"
              ? "Nhập email đã đăng ký, chúng tôi sẽ gửi mã xác nhận gồm 6 chữ số."
              : "Nhập mã xác nhận trong email và đặt mật khẩu mới."}
          </p>
        </div>

        {step === "reset" && info && (
          <div className="p-3.5 rounded-2xl bg-primary-tint border border-primary/20 text-xs text-foreground flex gap-2">
            <Mail className="w-4 h-4 shrink-0 text-primary" />
            <span>{info}</span>
          </div>
        )}

        {step === "reset" && devCode && (
          <div
            className="p-3.5 rounded-2xl bg-warning-pastel border border-warning/30 text-xs text-foreground flex gap-2"
            data-testid="dev-reset-code"
          >
            <Info className="w-4 h-4 shrink-0" />
            <span>
              Máy chủ chưa cấu hình email (chế độ demo). Mã xác nhận của bạn: <b className="tracking-widest">{devCode}</b>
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

        {step === "email" ? (
          <form onSubmit={requestCode} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="forgot-email">Email</Label>
              <Input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                placeholder="ten@csm.vn"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={loading} className="w-full h-11 text-sm font-semibold shadow-sm">
              {loading ? "Đang gửi mã..." : "Gửi mã xác nhận"}
            </Button>
          </form>
        ) : (
          <form onSubmit={submitReset} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="reset-email">Email</Label>
              <Input id="reset-email" type="email" value={email} disabled />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reset-code">Mã xác nhận</Label>
              <Input
                id="reset-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                placeholder="6 chữ số"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                className="tracking-[0.4em] font-semibold placeholder:tracking-normal placeholder:font-normal"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reset-password">Mật khẩu mới (ít nhất 6 ký tự)</Label>
              <PasswordInput
                id="reset-password"
                autoComplete="new-password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reset-confirm-password">Xác nhận mật khẩu mới</Label>
              <PasswordInput
                id="reset-confirm-password"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={loading} className="w-full h-11 text-sm font-semibold shadow-sm">
              {loading ? "Đang xử lý..." : "Đặt lại mật khẩu"}
            </Button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                className="text-muted hover:text-foreground cursor-pointer"
                onClick={() => {
                  setStep("email");
                  setErrorMsg("");
                  setCode("");
                }}
              >
                Đổi email khác
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => requestCode()}
                className="text-primary font-semibold hover:underline disabled:text-muted disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
              >
                {cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : "Gửi lại mã"}
              </button>
            </div>
          </form>
        )}

        <div className="text-center pt-2 border-t border-border/60">
          <Link to="/login" className="text-xs text-primary font-semibold hover:underline inline-flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" />
            Quay lại đăng nhập
          </Link>
        </div>
      </div>
    </div>
  );
}

export default ForgotPasswordPage;
