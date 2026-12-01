import { useState, useEffect, useMemo } from "react";
import {
  Users,
  Search,
  ShieldCheck,
  Building2,
  UserCheck,
  RefreshCw,
  Mail,
  Copy,
  X,
} from "lucide-react";
import { authApi, UserProfile } from "../../../api/authApi";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { useQuery } from "@tanstack/react-query";
import { branchApi } from "../../../api/branchApi";
import { PageHeader, RefreshButton } from "../../../components/admin/PageHeader";
import { FilterTabs } from "../../../components/admin/FilterTabs";
import { RowActionsMenu, type RowAction } from "../../../components/admin/RowActionsMenu";
import { EmptyState } from "../../../components/admin/EmptyState";

export function CustomersPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRole, setSelectedRole] = useState<string>("ALL");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Phân trang
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const data = await authApi.getUsers();
      if (Array.isArray(data)) {
        setUsers(data);
      } else {
        setUsers([]);
      }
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
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchesSearch =
        u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (u.fullName && u.fullName.toLowerCase().includes(searchQuery.toLowerCase())) ||
        u.id.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesRole = selectedRole === "ALL" || u.role === selectedRole;

      return matchesSearch && matchesRole;
    });
  }, [users, searchQuery, selectedRole]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, selectedRole]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const paginatedUsers = filteredUsers.slice((page - 1) * pageSize, page * pageSize);

  // Thống kê người dùng theo vai trò
  const counts = useMemo(() => {
    return {
      total: users.length,
      customers: users.filter((u) => u.role === "CUSTOMER").length,
      staff: users.filter((u) => u.role === "STAFF").length,
      managers: users.filter((u) => u.role === "BRANCH_MANAGER").length,
      admins: users.filter((u) => u.role === "ADMIN").length,
    };
  }, [users]);

  const getRoleBadge = (role: string) => {
    switch (role) {
      case "ADMIN":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-danger-pastel text-danger-dark border border-danger/25">
            <ShieldCheck className="w-3.5 h-3.5" /> Quản trị viên
          </span>
        );
      case "BRANCH_MANAGER":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-accent-tint text-accent-dark border border-accent/25">
            <Building2 className="w-3.5 h-3.5" /> Quản lý chi nhánh
          </span>
        );
      case "STAFF":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-info-pastel text-info-dark border border-info/25">
            <UserCheck className="w-3.5 h-3.5" /> Nhân viên
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-primary-tint text-primary-dark border border-primary/25">
            <Users className="w-3.5 h-3.5" /> Khách hàng
          </span>
        );
    }
  };

  const userActions = (u: UserProfile): RowAction[] => [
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

  const branchLabel = (id?: string | null) => (id ? branchNames.get(id) ?? id : null);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Người dùng"
        actions={<RefreshButton onClick={fetchUsers} loading={loading} label="Làm mới danh sách người dùng" />}
      />

      <Card className="p-4 bg-surface border-border rounded-2xl space-y-4">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
          <FilterTabs
            options={[
              { value: "ALL", label: "Tất cả", count: counts.total },
              { value: "CUSTOMER", label: "Khách hàng", count: counts.customers },
              { value: "STAFF", label: "Nhân viên", count: counts.staff, tone: "info" },
              { value: "BRANCH_MANAGER", label: "Quản lý", count: counts.managers, tone: "warning" },
              { value: "ADMIN", label: "Admin", count: counts.admins, tone: "danger" },
            ]}
            value={selectedRole}
            onChange={setSelectedRole}
            ariaLabel="Lọc người dùng theo vai trò"
          />
          <div className="relative flex-1 lg:max-w-sm lg:ml-auto">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              type="text"
              placeholder="Tìm tên hoặc email…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-9 rounded-xl text-sm"
              aria-label="Tìm người dùng"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-muted hover:text-foreground hover:bg-surface-soft transition-colors"
                aria-label="Xoá tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center gap-2 text-muted text-sm">
            <RefreshCw className="w-6 h-6 animate-spin text-primary" />
            <span>Đang tải danh sách người dùng...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <EmptyState icon={Users} title="Không tìm thấy người dùng nào" description="Thử đổi từ khoá hoặc vai trò." />
        ) : (
          <>
            <ul className="md:hidden divide-y divide-border rounded-xl border border-border">
              {paginatedUsers.map((u) => (
                <li key={u.id} className="p-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary font-bold text-xs uppercase shrink-0">
                    {u.email.charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground text-sm truncate">{u.fullName || u.email.split("@")[0]}</p>
                    <p className="text-xs text-muted truncate">{u.email}</p>
                    <div className="mt-1 flex items-center gap-2 flex-wrap">
                      {getRoleBadge(u.role)}
                      {branchLabel(u.branch_id) && <span className="text-xs text-muted">{branchLabel(u.branch_id)}</span>}
                    </div>
                  </div>
                  <RowActionsMenu label={`Thao tác khác cho ${u.email}`} actions={userActions(u)} />
                </li>
              ))}
            </ul>

            <div className="hidden md:block relative overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-sm">
                <thead className="bg-surface-soft text-muted text-xs font-semibold border-b border-border">
                  <tr>
                    <th className="px-4 py-3">Người dùng</th>
                    <th className="px-4 py-3">Vai trò</th>
                    <th className="px-4 py-3">Chi nhánh</th>
                    <th className="px-4 py-3">Tham gia</th>
                    <th className="px-4 py-3 text-right"><span className="sr-only">Thao tác</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-surface-soft/60 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-primary-tint border border-primary/20 flex items-center justify-center text-primary font-bold text-xs uppercase shrink-0">
                            {u.email.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate">{u.fullName || u.email.split("@")[0]}</p>
                            <p className="text-xs text-muted truncate">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">{getRoleBadge(u.role)}</td>
                      <td className="px-4 py-3 text-sm text-foreground">
                        {branchLabel(u.branch_id) ?? <span className="text-muted">—</span>}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">
                        {u.created_at ? new Date(u.created_at).toLocaleDateString("vi-VN") : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <RowActionsMenu label={`Thao tác khác cho ${u.email}`} actions={userActions(u)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Phân trang người dùng */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted">
          <div>
            Trang {page}/{totalPages} · {filteredUsers.length} người dùng
          </div>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-xl h-8 text-xs font-semibold"
              >
                &larr; Trước
              </Button>
              <div className="flex items-center gap-1 px-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                  .map((p, idx, arr) => (
                    <span key={p} className="flex items-center">
                      {idx > 0 && arr[idx - 1] !== p - 1 && <span className="px-1 text-muted">...</span>}
                      <button
                        type="button"
                        onClick={() => setPage(p)}
                        className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          page === p
                            ? "bg-primary text-white shadow-2xs"
                            : "text-muted hover:text-foreground hover:bg-surface"
                        }`}
                      >
                        {p}
                      </button>
                    </span>
                  ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-xl h-8 text-xs font-semibold"
              >
                Sau &rarr;
              </Button>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

export default CustomersPage;

