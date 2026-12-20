import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { UserPlus, UserCog, X } from "lucide-react";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { PasswordInput } from "../../../components/ui/PasswordInput";
import { FieldError, invalidClass } from "../../../components/ui/FieldError";
import { authApi, AssignableRole, StaffRole, UserProfile } from "../../../api/authApi";
import type { Branch } from "../../../types/branch";
import type { Role } from "../../../store/useAuthStore";
import { toast } from "../../../store/useToastStore";

const ROLE_LABELS: Record<AssignableRole, string> = {
  STAFF: "Nhân viên",
  BRANCH_MANAGER: "Quản lý chi nhánh",
  CUSTOMER: "Khách hàng (thu hồi quyền nhân sự)",
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^(\+84|0)\d{9,10}$/;

const selectClass =
  "w-full h-10 px-3 rounded-xl text-sm bg-surface border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-70 disabled:cursor-not-allowed";

interface Props {
  open: boolean;
  /** create = tạo tài khoản mới; role = đổi vai trò / chi nhánh của `target` */
  mode: "create" | "role";
  target?: UserProfile | null;
  requesterRole?: Role;
  /** Chi nhánh của quản lý (bị khoá cố định khi quản lý thao tác) */
  requesterBranchId?: string | null;
  branches: Branch[];
  onClose: () => void;
  onSaved: (user: UserProfile) => void;
}

type ApiError = { message?: string; response?: { status?: number; data?: { message?: string | string[] } } };

function errorMessage(err: ApiError, fallback: string) {
  const msg = err?.response?.data?.message || err?.message || fallback;
  return Array.isArray(msg) ? msg.join(", ") : String(msg);
}

/**
 * Hộp thoại tạo tài khoản nhân sự / đổi vai trò.
 * ADMIN: quản lý hoặc nhân viên ở mọi chi nhánh. Quản lý chi nhánh: chỉ nhân viên chi nhánh mình.
 */
export function StaffAccountDialog(props: Props) {
  if (!props.open) return null;
  // Mỗi lần mở là một form mới, khởi tạo state từ props (không cần effect đặt lại)
  return <StaffAccountForm key={`${props.mode}-${props.target?.id ?? "new"}`} {...props} />;
}

function StaffAccountForm({
  mode,
  target,
  requesterRole,
  requesterBranchId,
  branches,
  onClose,
  onSaved,
}: Props) {
  const isAdmin = requesterRole === "ADMIN";
  const roleOptions: AssignableRole[] =
    mode === "create"
      ? isAdmin
        ? ["STAFF", "BRANCH_MANAGER"]
        : ["STAFF"]
      : isAdmin
        ? ["STAFF", "BRANCH_MANAGER", "CUSTOMER"]
        : ["STAFF", "CUSTOMER"];

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AssignableRole>(() =>
    mode === "role" && target && target.role !== "ADMIN" ? (target.role as AssignableRole) : "STAFF",
  );
  const [branchId, setBranchId] = useState(() =>
    isAdmin ? (mode === "role" ? target?.branch_id || "" : "") : requesterBranchId || "",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, onClose]);

  const needsBranch = role !== "CUSTOMER";
  const activeBranches = branches.filter((b) => b.is_active !== false || b.id === branchId);
  const branchName = (id?: string | null) => (id ? branches.find((b) => b.id === id)?.name ?? id : "");

  const validate = () => {
    const next: Record<string, string> = {};
    if (mode === "create") {
      if (!email.trim()) next.email = "Vui lòng nhập email";
      else if (!EMAIL_REGEX.test(email.trim())) next.email = "Email không hợp lệ";
      if (password.length < 6) next.password = "Mật khẩu tối thiểu 6 ký tự";
      const p = phone.replace(/[\s.\-()]/g, "");
      if (p && !PHONE_REGEX.test(p)) next.phone = "SĐT bắt đầu bằng 0 hoặc +84, 10–11 chữ số";
    }
    if (needsBranch && isAdmin && !branchId) next.branch = "Vui lòng chọn chi nhánh";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const branchPayload = needsBranch && isAdmin ? branchId : undefined;
      const res =
        mode === "create"
          ? await authApi.createStaffAccount({
              email: email.trim(),
              password,
              role: role as StaffRole,
              branch_id: branchPayload,
              fullName: fullName.trim() || undefined,
              phone: phone.trim() || undefined,
            })
          : await authApi.updateUserRole(target!.id, { role, branch_id: branchPayload });
      toast.success(res.message);
      onSaved(res.user);
      onClose();
    } catch (e: unknown) {
      const err = e as ApiError;
      const msg = errorMessage(err, "Không thể lưu tài khoản");
      if (err?.response?.status === 409) setErrors({ email: msg });
      else toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const title = mode === "create" ? "Thêm tài khoản nhân sự" : "Đổi vai trò / chi nhánh";
  const Icon = mode === "create" ? UserPlus : UserCog;

  const dialog = (
    <div
      className="fixed inset-0 !mt-0 z-[70] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-surface border border-border p-6 shadow-modal space-y-4"
      >
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl border bg-primary-tint border-primary/25 text-primary-dark flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-foreground">{title}</h3>
            {mode === "role" && target && (
              <p className="text-xs text-muted truncate" title={target.email}>
                {target.fullName || target.email} · {target.email}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg text-muted hover:text-foreground hover:bg-surface-soft cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === "create" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1 sm:col-span-2" data-field="email">
              <label htmlFor="staff-email" className="text-xs font-semibold text-foreground">
                Email đăng nhập *
              </label>
              <Input
                id="staff-email"
                type="email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nhanvien@csm.vn"
                className={`h-10 rounded-xl text-sm ${invalidClass(errors.email)}`}
              />
              <FieldError message={errors.email} />
            </div>
            <div className="space-y-1" data-field="fullName">
              <label htmlFor="staff-name" className="text-xs font-semibold text-foreground">
                Họ tên
              </label>
              <Input
                id="staff-name"
                value={fullName}
                maxLength={100}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="h-10 rounded-xl text-sm"
              />
            </div>
            <div className="space-y-1" data-field="phone">
              <label htmlFor="staff-phone" className="text-xs font-semibold text-foreground">
                Số điện thoại
              </label>
              <Input
                id="staff-phone"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0901234567"
                className={`h-10 rounded-xl text-sm ${invalidClass(errors.phone)}`}
              />
              <FieldError message={errors.phone} />
            </div>
            <div className="space-y-1 sm:col-span-2" data-field="password">
              <label htmlFor="staff-password" className="text-xs font-semibold text-foreground">
                Mật khẩu ban đầu *
              </label>
              <PasswordInput
                id="staff-password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 6 ký tự"
                className={`h-10 rounded-xl text-sm ${invalidClass(errors.password)}`}
              />
              <FieldError message={errors.password} />
              <p className="text-[11px] text-muted">Gửi mật khẩu này cho nhân sự, họ có thể đổi lại trong Hồ sơ.</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1" data-field="role">
            <label htmlFor="staff-role" className="text-xs font-semibold text-foreground">
              Vai trò *
            </label>
            <select
              id="staff-role"
              value={role}
              onChange={(e) => setRole(e.target.value as AssignableRole)}
              disabled={roleOptions.length === 1}
              className={selectClass}
            >
              {roleOptions.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          {needsBranch && (
            <div className="space-y-1" data-field="branch">
              <label htmlFor="staff-branch" className="text-xs font-semibold text-foreground">
                Chi nhánh *
              </label>
              {isAdmin ? (
                <select
                  id="staff-branch"
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  className={`${selectClass} ${invalidClass(errors.branch)}`}
                >
                  <option value="">-- Chọn chi nhánh --</option>
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id="staff-branch"
                  value={branchName(requesterBranchId) || "Chi nhánh của bạn"}
                  disabled
                  className="h-10 rounded-xl text-sm"
                />
              )}
              <FieldError message={errors.branch} />
            </div>
          )}
        </div>

        {mode === "role" && (
          <p className="text-[11px] text-muted leading-relaxed">
            Sau khi đổi vai trò, người này sẽ bị đăng xuất khỏi mọi thiết bị và cần đăng nhập lại để nhận quyền mới.
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={saving} className="rounded-xl text-xs font-semibold">
            Huỷ
          </Button>
          <Button type="submit" size="sm" disabled={saving} className="rounded-xl text-xs font-bold">
            {saving ? "Đang lưu..." : mode === "create" ? "Tạo tài khoản" : "Lưu thay đổi"}
          </Button>
        </div>
      </form>
    </div>
  );

  return createPortal(dialog, document.body);
}
