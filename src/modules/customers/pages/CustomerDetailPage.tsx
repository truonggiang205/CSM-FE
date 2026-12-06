import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, AlertCircle, Lock, Unlock } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { authApi, UserProfile } from "../../../api/authApi";
import { branchApi } from "../../../api/branchApi";
import { useAuthStore } from "../../../store/useAuthStore";
import { toast } from "../../../store/useToastStore";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Label } from "../../../components/ui/Label";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { formatDateTimeVN } from "../../../lib/datetime";

function roleLabel(role?: string) {
  switch (role) {
    case "ADMIN":
      return "Quản trị viên";
    case "BRANCH_MANAGER":
      return "Quản lý chi nhánh";
    case "STAFF":
      return "Nhân viên";
    default:
      return "Khách hàng";
  }
}

export function CustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user: currentUser } = useAuthStore();
  const isAdmin = currentUser?.role === "ADMIN";

  const [userRecord, setUserRecord] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmLockOpen, setConfirmLockOpen] = useState(false);
  const [locking, setLocking] = useState(false);

  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: () => branchApi.getBranches(),
    staleTime: 5 * 60 * 1000,
  });

  const userBranchId = userRecord?.branch_id;
  const branchName = useMemo(() => {
    if (!userBranchId) return "Không áp dụng";
    return branches.find((b) => b.id === userBranchId)?.name ?? userBranchId;
  }, [branches, userBranchId]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const list = await authApi.getUsers();
        if (cancelled) return;
        const found = (Array.isArray(list) ? list : []).find((u) => u.id === id) || null;
        if (!found) setLoadError("Không tìm thấy tài khoản người dùng.");
        else setUserRecord(found);
      } catch (err: any) {
        if (!cancelled) setLoadError(err?.response?.data?.message || err?.message || "Không thể tải thông tin người dùng.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const canToggleLock =
    isAdmin && Boolean(userRecord) && userRecord?.role !== "ADMIN" && userRecord?.id !== currentUser?.id;

  const handleConfirmToggleLock = async () => {
    if (!userRecord) return;
    const nextLocked = !userRecord.is_locked;
    setLocking(true);
    try {
      const res = await authApi.setUserLockStatus(userRecord.id, nextLocked);
      setUserRecord((prev) => (prev ? { ...prev, ...res.user, is_locked: nextLocked } : prev));
      toast.success(
        res.message ||
          (nextLocked ? "Đã khóa tài khoản thành công" : "Đã mở khóa tài khoản thành công"),
      );
      setConfirmLockOpen(false);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Không thể cập nhật trạng thái tài khoản.";
      toast.error(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setLocking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-border/60">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/admin/customers")}
              aria-label="Quay lại Quản lý người dùng"
              title="Quay lại Quản lý người dùng"
              className="w-10 h-10 rounded-2xl bg-surface hover:bg-surface-soft border border-border flex items-center justify-center text-foreground transition-colors cursor-pointer shrink-0 shadow-2xs"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
              Chi Tiết Người Dùng
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-muted">
            Xem thông tin tài khoản, vai trò và chi nhánh trực thuộc.
          </p>
        </div>

        {canToggleLock && !loading && !loadError && (
          <Button
            type="button"
            variant={userRecord?.is_locked ? "outline" : "destructive"}
            size="sm"
            onClick={() => setConfirmLockOpen(true)}
            className="rounded-xl text-xs font-semibold h-9 px-4 flex items-center gap-1.5 self-start sm:self-center"
          >
            {userRecord?.is_locked ? (
              <>
                <Unlock className="w-3.5 h-3.5" />
                Mở khóa tài khoản
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                Khóa tài khoản
              </>
            )}
          </Button>
        )}
      </div>

      {loadError ? (
        <Card className="p-8 rounded-3xl border border-danger/30 bg-danger-pastel/20 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-danger mx-auto" />
          <p className="text-sm font-semibold text-danger-dark">{loadError}</p>
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/customers")} className="rounded-xl text-xs">
            Quay lại danh sách người dùng
          </Button>
        </Card>
      ) : (
        <Card className="p-5 sm:p-6 rounded-3xl border border-border shadow-card bg-surface">
          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Skeleton className="h-10 w-full rounded-xl" />
                <Skeleton className="h-10 w-full rounded-xl" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Skeleton className="h-10 w-full rounded-xl" />
                <Skeleton className="h-10 w-full rounded-xl" />
              </div>
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">Họ và tên</Label>
                  <Input
                    disabled
                    value={userRecord?.fullName || userRecord?.email.split("@")[0] || "—"}
                    className="rounded-xl h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">Email</Label>
                  <Input disabled value={userRecord?.email || "—"} className="rounded-xl h-9 text-xs" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">Vai trò</Label>
                  <Input disabled value={roleLabel(userRecord?.role)} className="rounded-xl h-9 text-xs" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">Chi nhánh</Label>
                  <Input disabled value={branchName} className="rounded-xl h-9 text-xs" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">Ngày tham gia</Label>
                  <Input
                    disabled
                    value={userRecord?.created_at ? formatDateTimeVN(userRecord.created_at) : "—"}
                    className="rounded-xl h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground">Trạng thái tài khoản</Label>
                  <Input
                    disabled
                    value={userRecord?.is_locked ? "Đã khóa" : "Đang hoạt động"}
                    className="rounded-xl h-9 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-foreground">ID tài khoản</Label>
                <Input disabled value={userRecord?.id || "—"} className="rounded-xl h-9 text-xs font-mono" />
              </div>
            </div>
          )}
        </Card>
      )}

      <ConfirmDialog
        open={confirmLockOpen}
        title={
          userRecord?.is_locked
            ? `Mở khóa tài khoản "${userRecord.fullName || userRecord.email}"?`
            : `Khóa tài khoản "${userRecord?.fullName || userRecord?.email || ""}"?`
        }
        description={
          userRecord?.is_locked
            ? "Người dùng sẽ có thể đăng nhập và sử dụng hệ thống trở lại ngay sau khi mở khóa."
            : "Tài khoản này sẽ không thể đăng nhập và mọi phiên đăng nhập hiện tại sẽ bị thu hồi."
        }
        confirmLabel={userRecord?.is_locked ? "Mở khóa" : "Khóa tài khoản"}
        cancelLabel="Hủy bỏ"
        tone={userRecord?.is_locked ? "default" : "danger"}
        loading={locking}
        onConfirm={handleConfirmToggleLock}
        onCancel={() => {
          if (!locking) setConfirmLockOpen(false);
        }}
      />
    </div>
  );
}

export default CustomerDetailPage;
