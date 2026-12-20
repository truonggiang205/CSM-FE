import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users,
  Search,
  ShieldCheck,
  Building2,
  UserCheck,
  Mail,
  Copy,
  X,
  RotateCcw,
  Eye,
  ArrowUpDown,
  Lock,
  Unlock,
  CheckCircle2,
  UserPlus,
  UserCog,
} from "lucide-react";
import { authApi, UserProfile } from "../../../api/authApi";
import { useAuthStore } from "../../../store/useAuthStore";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Skeleton } from "../../../components/ui/Skeleton";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { useQuery } from "@tanstack/react-query";
import { branchApi } from "../../../api/branchApi";
import { Pagination, paginate } from "../../../components/ui/Pagination";
import { PageHeader } from "../../../components/admin/PageHeader";
import { RowActionsMenu, type RowAction } from "../../../components/admin/RowActionsMenu";
import { FilterSelect, FilterSelectOption } from "../../../components/ui/FilterSelect";
import { DateRangePicker } from "../../../components/ui/DateTimePicker";
import { formatDateTimeVN } from "../../../lib/datetime";
import { toast } from "../../../store/useToastStore";
import { StaffAccountDialog } from "../components/StaffAccountDialog";

type UserSort = "NAME_ASC" | "NAME_DESC";
type LockFilter = "ALL" | "ACTIVE" | "LOCKED";

const USER_SORT_OPTIONS: readonly FilterSelectOption<UserSort>[] = [
  { value: "NAME_ASC", label: "Tên A → Z" },
  { value: "NAME_DESC", label: "Tên Z → A" },
];

const LOCK_FILTER_OPTIONS: readonly FilterSelectOption<LockFilter>[] = [
  { value: "ALL", label: "Tất cả trạng thái" },
  { value: "ACTIVE", label: "Đang hoạt động" },
  { value: "LOCKED", label: "Đã khóa" },
];

const ROLE_TABS = [
  { value: "ALL", label: "Tất cả" },
  { value: "CUSTOMER", label: "Khách hàng" },
  { value: "STAFF", label: "Nhân viên" },
  { value: "BRANCH_MANAGER", label: "Quản lý" },
  { value: "ADMIN", label: "Admin" },
] as const;

export function CustomersPage() {
  const navigate = useNavigate();
  const { user: currentUser } = useAuthStore();
  const isAdmin = currentUser?.role === "ADMIN";
  /** Quản lý chi nhánh chỉ thấy và quản lý nhân sự thuộc chi nhánh của mình */
  const isManager = currentUser?.role === "BRANCH_MANAGER";
  const myBranchId = currentUser?.branch_id ?? null;
  const [staffDialog, setStaffDialog] = useState<{ mode: "create" | "role"; target?: UserProfile } | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRole, setSelectedRoleRaw] = useState<string>("ALL");
  const [branchFilter, setBranchFilterRaw] = useState<string>("ALL");
  const [lockFilter, setLockFilterRaw] = useState<LockFilter>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortByRaw] = useState<UserSort>("NAME_ASC");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lockTarget, setLockTarget] = useState<UserProfile | null>(null);
  const [locking, setLocking] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeRaw] = useState(10);

  const setSelectedRole = (v: string) => {
    setSelectedRoleRaw(v);
    setPage(1);
  };
  const setPageSize = (v: number) => {
    setPageSizeRaw(v);
    setPage(1);
  };

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const data = await authApi.getUsers();
      const list = Array.isArray(data) ? data : [];
      setUsers(isManager ? list.filter((u) => u.branch_id && u.branch_id === myBranchId) : list);
    } catch {
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: () => branchApi.getBranches(),
    staleTime: 5 * 60 * 1000,
  });
  const branchNames = useMemo(() => new Map(branches.map((b) => [b.id, b.name])), [branches]);

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    toast.success(key.endsWith(":email") ? `Đã sao chép email ${text}` : "Đã sao chép ID người dùng");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const branchOptions = useMemo<FilterSelectOption[]>(
    () => [
      { value: "ALL", label: "Tất cả chi nhánh" },
      { value: "NONE", label: "Chưa gán chi nhánh" },
      ...branches.map((b) => ({ value: b.id, label: b.name })),
    ],
    [branches],
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    const list = users.filter((u) => {
      const matchesSearch =
        !q ||
        u.email.toLowerCase().includes(q) ||
        (u.fullName && u.fullName.toLowerCase().includes(q)) ||
        u.id.toLowerCase().includes(q);
      const matchesRole = selectedRole === "ALL" || u.role === selectedRole;
      const matchesBranch =
        branchFilter === "ALL" ||
        (branchFilter === "NONE" ? !u.branch_id : u.branch_id === branchFilter);
      const isLocked = Boolean(u.is_locked);
      const matchesLock =
        lockFilter === "ALL" || (lockFilter === "LOCKED" ? isLocked : !isLocked);
      if (!matchesSearch || !matchesRole || !matchesBranch || !matchesLock) return false;

      if (fromMs !== null || toMs !== null) {
        if (!u.created_at) return false;
        const createdMs = new Date(u.created_at).getTime();
        if (fromMs !== null && createdMs < fromMs) return false;
        if (toMs !== null && createdMs > toMs) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      const na = a.fullName || a.email;
      const nb = b.fullName || b.email;
      return sortBy === "NAME_DESC" ? nb.localeCompare(na, "vi") : na.localeCompare(nb, "vi");
    });
    return sorted;
  }, [users, searchQuery, selectedRole, branchFilter, lockFilter, dateFrom, dateTo, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paginatedUsers = paginate(filteredUsers, currentPage, pageSize);

  const counts = useMemo(
    () => ({
      total: users.length,
      customers: users.filter((u) => u.role === "CUSTOMER").length,
      staff: users.filter((u) => u.role === "STAFF").length,
      managers: users.filter((u) => u.role === "BRANCH_MANAGER").length,
      admins: users.filter((u) => u.role === "ADMIN").length,
    }),
    [users],
  );

  const getRoleBadge = (role: string) => {
    switch (role) {
      case "ADMIN":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-danger-pastel text-danger-dark border border-danger/25 whitespace-nowrap">
            <ShieldCheck className="w-3.5 h-3.5" /> Quản trị viên
          </span>
        );
      case "BRANCH_MANAGER":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warning-pastel text-warning-dark border border-warning/25 whitespace-nowrap">
            <Building2 className="w-3.5 h-3.5" /> Quản lý chi nhánh
          </span>
        );
      case "STAFF":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-info-pastel text-info-dark border border-info/25 whitespace-nowrap">
            <UserCheck className="w-3.5 h-3.5" /> Nhân viên
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-tint text-primary-dark border border-primary/25 whitespace-nowrap">
            <Users className="w-3.5 h-3.5" /> Khách hàng
          </span>
        );
    }
  };

  const handleConfirmToggleLock = async () => {
    if (!lockTarget) return;
    const nextLocked = !lockTarget.is_locked;
    setLocking(true);
    try {
      const res = await authApi.setUserLockStatus(lockTarget.id, nextLocked);
      setUsers((prev) =>
        prev.map((u) => (u.id === lockTarget.id ? { ...u, ...res.user, is_locked: nextLocked } : u)),
      );
      toast.success(
        res.message ||
          (nextLocked
            ? `Đã khóa tài khoản ${lockTarget.fullName || lockTarget.email}`
            : `Đã mở khóa tài khoản ${lockTarget.fullName || lockTarget.email}`),
      );
      setLockTarget(null);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || "Không thể cập nhật trạng thái tài khoản.";
      toast.error(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setLocking(false);
    }
  };

  const userActions = (u: UserProfile): RowAction[] => {
    const actions: RowAction[] = [
      ...(isAdmin
        ? [
            {
              label: "Xem chi tiết",
              icon: Eye,
              onClick: () => navigate(`/admin/customers/${u.id}`),
            },
          ]
        : []),
      {
        label: copiedId === u.id + ":email" ? "Đã sao chép email" : "Sao chép email",
        icon: Mail,
        onClick: () => handleCopy(u.id + ":email", u.email),
      },
      {
        label: copiedId === u.id ? "Đã sao chép ID" : "Sao chép ID người dùng",
        icon: Copy,
        onClick: () => handleCopy(u.id, u.id),
      },
    ];

    const canChangeRole =
      u.id !== currentUser?.id &&
      u.role !== "ADMIN" &&
      (isAdmin || (isManager && u.role === "STAFF" && u.branch_id === myBranchId));
    if (canChangeRole) {
      actions.push({
        label: "Đổi vai trò / chi nhánh",
        icon: UserCog,
        onClick: () => setStaffDialog({ mode: "role", target: u }),
      });
    }

    if (isAdmin && u.role !== "ADMIN" && u.id !== currentUser?.id) {
      actions.push(
        u.is_locked
          ? {
              label: "Mở khóa tài khoản",
              icon: Unlock,
              onClick: () => setLockTarget(u),
            }
          : {
              label: "Khóa tài khoản",
              icon: Lock,
              danger: true,
              onClick: () => setLockTarget(u),
            },
      );
    }

    return actions;
  };

  const branchLabel = (id?: string | null) => (id ? branchNames.get(id) ?? id : null);
  const hasFilters =
    Boolean(searchQuery.trim()) ||
    selectedRole !== "ALL" ||
    branchFilter !== "ALL" ||
    lockFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    sortBy !== "NAME_ASC";
  const resetFilters = () => {
    setSearchQuery("");
    setSelectedRoleRaw("ALL");
    setBranchFilterRaw("ALL");
    setLockFilterRaw("ALL");
    setDateFrom("");
    setDateTo("");
    setSortByRaw("NAME_ASC");
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={isManager ? "Nhân viên chi nhánh" : "Quản lý người dùng"}
        subtitle={
          isManager
            ? `Tài khoản nhân sự của ${branchLabel(myBranchId) ?? "chi nhánh của bạn"}`
            : "Quản lý tài khoản khách hàng, nhân viên và quản trị viên"
        }
        actions={
          (isAdmin || isManager) && (
            <Button
              type="button"
              size="sm"
              onClick={() => setStaffDialog({ mode: "create" })}
              className="h-10 rounded-xl text-xs font-bold gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              {isManager ? "Thêm nhân viên" : "Thêm nhân sự"}
            </Button>
          )
        }
      />

      {/* 5 Thẻ thống kê nhanh (quản lý chi nhánh không cần) */}
      {!isManager && (
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <Card className="p-4 sm:p-5 border border-border shadow-card bg-surface rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-muted text-xs">
            <span className="font-bold">Tổng người dùng</span>
            <Users className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-foreground">
            {loading ? <Skeleton className="h-7 w-14" /> : counts.total.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-primary/25 shadow-card bg-primary-tint/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-primary-dark text-xs">
            <span className="font-bold">Khách hàng</span>
            <Users className="w-4 h-4 text-primary-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-primary-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : counts.customers.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-info/30 shadow-card bg-info-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-info-dark text-xs">
            <span className="font-bold">Nhân viên</span>
            <UserCheck className="w-4 h-4 text-info-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-info-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : counts.staff.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-warning/30 shadow-card bg-warning-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-warning-dark text-xs">
            <span className="font-bold">Quản lý</span>
            <Building2 className="w-4 h-4 text-warning-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-warning-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : counts.managers.toLocaleString("vi-VN")}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 border border-danger/30 shadow-card bg-danger-pastel/30 rounded-3xl space-y-1">
          <div className="flex items-center justify-between text-danger-dark text-xs">
            <span className="font-bold">Quản trị viên</span>
            <ShieldCheck className="w-4 h-4 text-danger-dark" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-danger-dark">
            {loading ? <Skeleton className="h-7 w-14" /> : counts.admins.toLocaleString("vi-VN")}
          </div>
        </Card>
      </div>
      )}

      {/* Bộ lọc vai trò bên ngoài khung */}
      <div
        className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
        role="tablist"
        aria-label="Lọc người dùng theo vai trò"
      >
        {ROLE_TABS.filter((tab) => !isManager || ["ALL", "STAFF", "BRANCH_MANAGER"].includes(tab.value)).map((tab) => {
          const isActive = selectedRole === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSelectedRole(tab.value)}
              className={`flex items-center px-3.5 py-1.5 rounded-2xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                isActive
                  ? "bg-primary text-white shadow-xs ring-2 ring-primary/20"
                  : "bg-surface hover:bg-surface-soft text-muted hover:text-foreground border border-border/70"
              }`}
            >
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Khung tìm kiếm & bảng người dùng */}
      <Card className="p-4 bg-surface border-border rounded-2xl space-y-4 shadow-2xs">
        <div className="flex flex-wrap gap-2.5 items-center justify-start">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              placeholder="Tìm tên, email hoặc ID người dùng..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              className="pl-9 pr-9 h-10 rounded-xl text-xs bg-surface-soft"
              aria-label="Tìm người dùng"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setPage(1);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-muted hover:text-foreground hover:bg-surface transition-colors cursor-pointer"
                aria-label="Xoá tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!isManager && (
          <FilterSelect
            value={branchFilter}
            options={branchOptions}
            onChange={(v) => {
              setBranchFilterRaw(v);
              setPage(1);
            }}
            ariaLabel="Lọc theo chi nhánh"
            icon={<Building2 className="w-3.5 h-3.5 text-muted shrink-0" />}
          />
          )}

          <FilterSelect
            value={lockFilter}
            options={LOCK_FILTER_OPTIONS}
            onChange={(v) => {
              setLockFilterRaw(v);
              setPage(1);
            }}
            ariaLabel="Lọc theo trạng thái tài khoản"
            icon={<Lock className="w-3.5 h-3.5 text-muted shrink-0" />}
          />

          <DateRangePicker
            startDate={dateFrom}
            endDate={dateTo}
            onChange={({ startDate, endDate }) => {
              setDateFrom(startDate);
              setDateTo(endDate);
              setPage(1);
            }}
            placeholder="Ngày tham gia..."
            aria-label="Lọc theo ngày tham gia"
            triggerClassName="h-10"
          />

          <FilterSelect
            value={sortBy}
            options={USER_SORT_OPTIONS}
            onChange={(v) => {
              setSortByRaw(v);
              setPage(1);
            }}
            ariaLabel="Sắp xếp người dùng"
            icon={<ArrowUpDown className="w-3.5 h-3.5 text-muted shrink-0" />}
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasFilters}
            onClick={resetFilters}
            className="h-10 w-10 p-0 rounded-xl flex items-center justify-center shrink-0"
            aria-label="Đặt lại bộ lọc"
            title="Đặt lại bộ lọc"
          >
            <RotateCcw className="w-4 h-4" />
          </Button>
        </div>

        <div className="relative overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[820px] table-fixed text-left text-sm">
            <thead className="bg-surface-soft text-muted text-xs font-bold border-b border-border">
              <tr>
                <th className="px-4 py-2.5 w-[29%]">Người dùng</th>
                <th className="px-4 py-2.5 w-[18%]">Vai trò</th>
                <th className="px-4 py-2.5 w-[14%]">Trạng thái</th>
                <th className="px-4 py-2.5 w-[17%]">Chi nhánh</th>
                <th className="px-4 py-2.5 w-[16%]">Ngày tham gia</th>
                <th className="px-4 py-2.5 w-[6%] text-right"><span className="sr-only">Thao tác</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-surface-soft shrink-0" />
                        <div className="space-y-1.5 flex-1">
                          <div className="h-4 bg-surface-soft rounded-md w-32" />
                          <div className="h-3 bg-surface-soft rounded-md w-44" />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3"><div className="h-5 bg-surface-soft rounded-full w-24" /></td>
                    <td className="px-4 py-3"><div className="h-5 bg-surface-soft rounded-full w-20" /></td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-28" /></td>
                    <td className="px-4 py-3"><div className="h-4 bg-surface-soft rounded-md w-28" /></td>
                    <td className="px-4 py-3 text-right"><div className="h-7 bg-surface-soft rounded-lg w-8 ml-auto" /></td>
                  </tr>
                ))
              ) : paginatedUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-muted">
                    <div className="w-12 h-12 rounded-2xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary mx-auto mb-2">
                      <Users className="w-6 h-6" />
                    </div>
                    <p className="font-semibold text-foreground text-sm">Không tìm thấy người dùng nào</p>
                    {hasFilters && (
                      <Button variant="outline" size="sm" onClick={resetFilters} className="mt-3 rounded-xl text-xs">
                        Xóa bộ lọc
                      </Button>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-surface-soft/50 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary font-bold text-xs uppercase shrink-0">
                          {u.email.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/admin/customers/${u.id}`)}
                              className="font-semibold text-foreground hover:text-primary truncate block w-full text-left cursor-pointer"
                              title={u.fullName || u.email}
                            >
                              {u.fullName || u.email.split("@")[0]}
                            </button>
                          ) : (
                            <p className="font-semibold text-foreground truncate" title={u.fullName || u.email}>
                              {u.fullName || u.email.split("@")[0]}
                            </p>
                          )}
                          <p className="text-xs text-muted truncate" title={u.email}>
                            {u.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">{getRoleBadge(u.role)}</td>
                    <td className="px-4 py-3">
                      {u.is_locked ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-danger-pastel text-danger-dark border border-danger/25 whitespace-nowrap">
                          <Lock className="w-3 h-3" /> Đã khóa
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary-tint text-primary-dark border border-primary/25 whitespace-nowrap">
                          <CheckCircle2 className="w-3 h-3" /> Hoạt động
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-foreground truncate" title={branchLabel(u.branch_id) || undefined}>
                      {branchLabel(u.branch_id) ?? <span className="text-muted">—</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted whitespace-nowrap tabular-nums">
                      {u.created_at ? formatDateTimeVN(u.created_at) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end">
                        <RowActionsMenu label={`Thao tác cho ${u.email}`} actions={userActions(u)} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {!loading && (
          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={filteredUsers.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            className="pt-3 border-t border-border"
          />
        )}
      </Card>

      <StaffAccountDialog
        open={Boolean(staffDialog)}
        mode={staffDialog?.mode ?? "create"}
        target={staffDialog?.target}
        requesterRole={currentUser?.role}
        requesterBranchId={myBranchId}
        branches={branches}
        onClose={() => setStaffDialog(null)}
        onSaved={(saved) => {
          setUsers((prev) => {
            const exists = prev.some((u) => u.id === saved.id);
            // Quản lý thu hồi quyền nhân viên -> người đó không còn thuộc danh sách chi nhánh
            if (isManager && saved.branch_id !== myBranchId) return prev.filter((u) => u.id !== saved.id);
            return exists ? prev.map((u) => (u.id === saved.id ? { ...u, ...saved } : u)) : [saved, ...prev];
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(lockTarget)}
        title={
          lockTarget?.is_locked
            ? `Mở khóa tài khoản "${lockTarget.fullName || lockTarget.email}"?`
            : `Khóa tài khoản "${lockTarget?.fullName || lockTarget?.email || ""}"?`
        }
        description={
          lockTarget?.is_locked
            ? "Người dùng sẽ có thể đăng nhập và sử dụng hệ thống trở lại ngay sau khi mở khóa."
            : "Tài khoản này sẽ không thể đăng nhập và mọi phiên đăng nhập hiện tại sẽ bị thu hồi."
        }
        confirmLabel={lockTarget?.is_locked ? "Mở khóa" : "Khóa tài khoản"}
        cancelLabel="Hủy bỏ"
        tone={lockTarget?.is_locked ? "default" : "danger"}
        loading={locking}
        onConfirm={handleConfirmToggleLock}
        onCancel={() => {
          if (!locking) setLockTarget(null);
        }}
      />
    </div>
  );
}

export default CustomersPage;
