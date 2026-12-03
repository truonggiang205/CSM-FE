import React, { useState, useEffect, useMemo } from "react";
import {
  Building2,
  Search,
  Plus,
  RefreshCw,
  MapPin,
  Phone,
  Trash2,
  AlertCircle,
  Copy,
  ExternalLink,
  X,
  RotateCcw,
  Navigation,
  Lock,
} from "lucide-react";
import { branchApi, CreateBranchInput, UpdateBranchInput } from "../../../api/branchApi";
import { Branch } from "../../../types/branch";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Badge } from "../../../components/ui/Badge";
import { useAuthStore } from "../../../store/useAuthStore";
import { PageHeader, RefreshButton } from "../../../components/admin/PageHeader";
import { FilterTabs } from "../../../components/admin/FilterTabs";
import { RowActionsMenu, type RowAction } from "../../../components/admin/RowActionsMenu";
import { EmptyState } from "../../../components/admin/EmptyState";

interface BranchFormData {
  id: string;
  name: string;
  address: string;
  phone: string;
  latitude: string;
  longitude: string;
  is_active: boolean;
}

const initialFormData: BranchFormData = {
  id: "",
  name: "",
  address: "",
  phone: "",
  latitude: "",
  longitude: "",
  is_active: true,
};

export function BranchesPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";

  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Phân trang
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);
  const [formData, setFormData] = useState<BranchFormData>(initialFormData);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Delete / Deactivate Dialog
  const [deletingBranch, setDeletingBranch] = useState<Branch | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchBranches = async () => {
    setLoading(true);
    try {
      // Gọi API lấy toàn bộ chi nhánh (cả active và inactive cho admin)
      const data = await branchApi.getAllBranchesAdmin();
      if (Array.isArray(data)) {
        setBranches(data);
      } else {
        setBranches([]);
      }
    } catch {
      setBranches([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBranches();
  }, []);

  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleOpenCreateModal = () => {
    setEditingBranch(null);
    setFormData(initialFormData);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (branch: Branch) => {
    setEditingBranch(branch);
    setFormData({
      id: branch.id,
      name: branch.name,
      address: branch.address || "",
      phone: branch.phone || "",
      latitude: branch.latitude !== null && branch.latitude !== undefined ? String(branch.latitude) : "",
      longitude: branch.longitude !== null && branch.longitude !== undefined ? String(branch.longitude) : "",
      is_active: branch.is_active !== undefined ? branch.is_active : true,
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingBranch(null);
    setFormData(initialFormData);
    setFormError(null);
  };

  const handleGetLiveLocation = () => {
    if (!navigator.geolocation) {
      setFormError("Trình duyệt không hỗ trợ xác định toạ độ GPS.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFormData((prev) => ({
          ...prev,
          latitude: pos.coords.latitude.toFixed(7),
          longitude: pos.coords.longitude.toFixed(7),
        }));
      },
      (err) => {
        setFormError(`Không thể lấy toạ độ: ${err.message}`);
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formData.name.trim()) {
      setFormError("Vui lòng nhập tên chi nhánh.");
      return;
    }
    if (!formData.address.trim()) {
      setFormError("Vui lòng nhập địa chỉ chi nhánh.");
      return;
    }

    const lat = formData.latitude ? parseFloat(formData.latitude) : null;
    const lng = formData.longitude ? parseFloat(formData.longitude) : null;

    if (lat !== null && (isNaN(lat) || lat < -90 || lat > 90)) {
      setFormError("Vĩ độ (latitude) không hợp lệ (phải từ -90 đến 90).");
      return;
    }
    if (lng !== null && (isNaN(lng) || lng < -180 || lng > 180)) {
      setFormError("Kinh độ (longitude) không hợp lệ (phải từ -180 đến 180).");
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingBranch) {
        const updatePayload: UpdateBranchInput = {
          name: formData.name.trim(),
          address: formData.address.trim(),
          phone: formData.phone.trim() || undefined,
          latitude: lat,
          longitude: lng,
          is_active: formData.is_active,
        };
        await branchApi.updateBranch(editingBranch.id, updatePayload);
      } else {
        // ID khóa hệ thống tự sinh - không gửi id lên client để backend tự sinh UUID
        const createPayload: CreateBranchInput = {
          name: formData.name.trim(),
          address: formData.address.trim(),
          phone: formData.phone.trim() || undefined,
          latitude: lat,
          longitude: lng,
          is_active: formData.is_active,
        };
        await branchApi.createBranch(createPayload);
      }
      handleCloseModal();
      await fetchBranches();
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Có lỗi xảy ra khi lưu chi nhánh.";
      setFormError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (branch: Branch) => {
    const nextStatus = !branch.is_active;
    try {
      await branchApi.updateBranch(branch.id, { is_active: nextStatus });
      await fetchBranches();
    } catch (err: any) {
      alert(`Không thể thay đổi trạng thái: ${err.response?.data?.message || err.message}`);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingBranch) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await branchApi.deleteBranch(deletingBranch.id);
      setDeletingBranch(null);
      await fetchBranches();
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || "Không thể vô hiệu hoá chi nhánh này.";
      setDeleteError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setIsDeleting(false);
    }
  };

  // Filter & Search
  const filteredBranches = useMemo(() => {
    return branches.filter((b) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        b.name.toLowerCase().includes(q) ||
        (b.address && b.address.toLowerCase().includes(q)) ||
        (b.phone && b.phone.toLowerCase().includes(q)) ||
        b.id.toLowerCase().includes(q);

      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && b.is_active !== false) ||
        (statusFilter === "INACTIVE" && b.is_active === false);

      return matchesSearch && matchesStatus;
    });
  }, [branches, searchQuery, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredBranches.length / pageSize));
  const paginatedBranches = filteredBranches.slice((page - 1) * pageSize, page * pageSize);

  // Thống kê nhanh
  const stats = useMemo(() => {
    const total = branches.length;
    const active = branches.filter((b) => b.is_active !== false).length;
    const inactive = total - active;
    return { total, active, inactive };
  }, [branches]);

  const branchActions = (branch: Branch): RowAction[] => {
    const isActive = branch.is_active !== false;
    const hasCoords = branch.latitude != null && branch.longitude != null;
    return [
      { label: copiedId === branch.id ? "Đã sao chép mã" : "Sao chép mã chi nhánh", icon: Copy, onClick: () => handleCopyId(branch.id) },
      {
        label: "Xem trên bản đồ",
        icon: ExternalLink,
        hidden: !hasCoords,
        onClick: () => void window.open(`https://www.google.com/maps?q=${branch.latitude},${branch.longitude}`, "_blank", "noopener,noreferrer"),
      },
      {
        label: "Kích hoạt lại",
        icon: RotateCcw,
        hidden: !isAdmin || isActive,
        onClick: () => handleToggleActive(branch),
      },
      {
        label: "Tạm ngưng chi nhánh…",
        icon: Trash2,
        danger: true,
        hidden: !isAdmin || !isActive,
        onClick: () => {
          setDeletingBranch(branch);
          setDeleteError(null);
        },
      },
    ];
  };

  const statusPill = (isActive: boolean) =>
    isActive ? (
      <Badge variant="success" className="font-semibold text-xs shrink-0">Đang hoạt động</Badge>
    ) : (
      <Badge variant="destructive" className="bg-rose-50 text-rose-600 border border-rose-200 font-semibold text-xs shrink-0">
        Tạm ngưng
      </Badge>
    );

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <PageHeader
        title="Chi nhánh"
        actions={
          <>
            <RefreshButton onClick={fetchBranches} loading={loading} label="Làm mới danh sách chi nhánh" />
            {isAdmin && (
              <Button
                onClick={handleOpenCreateModal}
                className="h-9 flex items-center gap-1.5 rounded-xl text-sm font-semibold"
              >
                <Plus className="w-4 h-4" /> Thêm chi nhánh
              </Button>
            )}
          </>
        }
      />

      <Card className="p-4 border-border bg-surface rounded-2xl shadow-2xs">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
          <FilterTabs
            options={[
              { value: "ALL", label: "Tất cả", count: stats.total },
              { value: "ACTIVE", label: "Đang hoạt động", count: stats.active, tone: "success" },
              { value: "INACTIVE", label: "Tạm ngưng", count: stats.inactive },
            ]}
            value={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Lọc chi nhánh theo trạng thái"
          />
          <div className="relative flex-1 lg:max-w-sm lg:ml-auto">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <Input
              type="text"
              placeholder="Tìm tên, địa chỉ, số điện thoại…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-9 rounded-xl text-sm"
              aria-label="Tìm chi nhánh"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground p-0.5"
                aria-label="Xoá tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </Card>

      <Card className="border-border bg-surface rounded-2xl overflow-hidden shadow-2xs">
        {loading ? (
          <div className="p-12 text-center text-muted space-y-3">
            <RefreshCw className="w-7 h-7 mx-auto animate-spin text-primary" />
            <p className="text-sm font-semibold">Đang tải danh sách chi nhánh...</p>
          </div>
        ) : filteredBranches.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="Không tìm thấy chi nhánh nào"
            description="Thử đổi từ khoá hoặc bộ lọc."
          />
        ) : (
          <>
            <div className="hidden md:block relative overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-soft/60 text-xs text-muted font-semibold">
                    <th className="py-3 px-4">Chi nhánh</th>
                    <th className="py-3 px-4">Liên hệ</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-4 text-right"><span className="sr-only">Thao tác</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {paginatedBranches.map((branch) => {
                    const isActive = branch.is_active !== false;
                    return (
                      <tr key={branch.id} className="hover:bg-surface-soft/40 transition-colors">
                        <td className="py-3 px-4 max-w-md">
                          <div className="font-semibold text-foreground">{branch.name}</div>
                          <div className="text-xs text-muted flex items-start gap-1 mt-0.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{branch.address || "Chưa có địa chỉ"}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-sm">
                          {branch.phone ? (
                            <a href={`tel:${branch.phone}`} className="inline-flex items-center gap-1.5 text-foreground hover:text-primary">
                              <Phone className="w-3.5 h-3.5 text-muted" />
                              {branch.phone}
                            </a>
                          ) : (
                            <span className="text-xs text-muted">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">{statusPill(isActive)}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {isAdmin && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenEditModal(branch)}
                                className="h-8 px-3 rounded-lg text-xs font-semibold"
                              >
                                Sửa
                              </Button>
                            )}
                            <RowActionsMenu label={`Thao tác khác cho ${branch.name}`} actions={branchActions(branch)} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden divide-y divide-border">
              {paginatedBranches.map((branch) => {
                const isActive = branch.is_active !== false;
                return (
                  <li key={branch.id} className="p-4 flex items-start gap-3">
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-foreground text-sm">{branch.name}</span>
                        {statusPill(isActive)}
                      </div>
                      <div className="text-xs text-muted">{branch.address || "Chưa có địa chỉ"}</div>
                      {branch.phone && (
                        <a href={`tel:${branch.phone}`} className="inline-flex items-center gap-1 text-xs text-foreground">
                          <Phone className="w-3 h-3 text-muted" /> {branch.phone}
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isAdmin && (
                        <Button variant="outline" size="sm" onClick={() => handleOpenEditModal(branch)} className="h-8 px-3 rounded-lg text-xs font-semibold">
                          Sửa
                        </Button>
                      )}
                      <RowActionsMenu label={`Thao tác khác cho ${branch.name}`} actions={branchActions(branch)} />
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Phân trang */}
            {totalPages > 1 && (
              <div className="p-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted">
                <div>
                  {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filteredBranches.length)} / {filteredBranches.length} chi nhánh
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-8 px-2.5 rounded-lg text-xs font-semibold"
                  >
                    Trước
                  </Button>

                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <button
                      key={p}
                      onClick={() => setPage(p)}
                      className={`h-8 w-8 rounded-lg text-xs font-bold transition-all ${
                        p === page
                          ? "bg-primary text-white shadow-xs"
                          : "text-foreground hover:bg-surface-soft border border-border/60"
                      }`}
                    >
                      {p}
                    </button>
                  ))}

                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-8 px-2.5 rounded-lg text-xs font-semibold"
                  >
                    Sau
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      {/* Modal Thêm / Chỉnh Sửa Chi Nhánh */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-surface border border-border rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between shrink-0 bg-surface-soft/40">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-primary-tint text-primary flex items-center justify-center">
                  <Building2 className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-foreground">
                  {editingBranch ? "Sửa chi nhánh" : "Thêm chi nhánh"}
                </h3>
              </div>
              <button
                onClick={handleCloseModal}
                className="p-1 rounded-xl text-muted hover:text-foreground hover:bg-surface-soft transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
              {formError && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Mã chi nhánh (Khóa) */}
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-muted" />
                  <span>Mã chi nhánh (ID)</span>
                </label>
                <div className="relative">
                  <Input
                    type="text"
                    value={editingBranch ? formData.id : ""}
                    placeholder={editingBranch ? "" : "Tự động sinh khi tạo mới"}
                    disabled
                    readOnly
                    className="rounded-xl h-10 text-xs bg-surface-soft/80 border-border font-mono text-muted cursor-not-allowed select-none pl-9"
                  />
                  <Lock className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {/* Tên chi nhánh */}
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Tên chi nhánh <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Vd: CSM Quận 3 - Nam Kỳ Khởi Nghĩa"
                  value={formData.name}
                  required
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="rounded-xl h-10 text-sm bg-background border-border"
                />
              </div>

              {/* Địa chỉ */}
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Địa chỉ chi nhánh <span className="text-rose-500">*</span>
                </label>
                <textarea
                  placeholder="Vd: 200 Nam Kỳ Khởi Nghĩa, Phường Võ Thị Sáu, Quận 3, TP.HCM"
                  value={formData.address}
                  required
                  rows={2}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl text-sm bg-background border border-border text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/20 resize-none"
                />
              </div>

              {/* Số điện thoại */}
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Số điện thoại liên hệ
                </label>
                <Input
                  type="text"
                  placeholder="Vd: 028.3930.0004"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="rounded-xl h-10 text-sm bg-background border-border"
                />
              </div>

              {/* Toạ độ GPS */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5 text-primary" />
                    <span>Toạ độ GPS</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleGetLiveLocation}
                    className="text-[11px] font-bold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Lấy vị trí của tôi</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-muted mb-1">Vĩ độ (Latitude)</label>
                    <Input
                      type="number"
                      step="any"
                      placeholder="Vd: 10.7850000"
                      value={formData.latitude}
                      onChange={(e) => setFormData({ ...formData, latitude: e.target.value })}
                      className="rounded-xl h-9 text-xs bg-background border-border font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-muted mb-1">Kinh độ (Longitude)</label>
                    <Input
                      type="number"
                      step="any"
                      placeholder="Vd: 106.6900000"
                      value={formData.longitude}
                      onChange={(e) => setFormData({ ...formData, longitude: e.target.value })}
                      className="rounded-xl h-9 text-xs bg-background border-border font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Trạng thái hoạt động */}
              <div className="pt-2">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formData.is_active}
                    onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                    className="w-4 h-4 rounded text-primary focus:ring-primary/20 accent-primary"
                  />
                  <span className="text-xs font-bold text-foreground">
                    Đang hoạt động
                  </span>
                </label>
              </div>

              {/* Modal Actions */}
              <div className="pt-4 border-t border-border flex items-center justify-end gap-3 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCloseModal}
                  disabled={isSubmitting}
                  className="rounded-xl text-xs font-semibold"
                >
                  Huỷ bỏ
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmitting}
                  className="rounded-xl text-xs font-bold bg-primary hover:bg-primary-dark text-white px-5 shadow-sm"
                >
                  {isSubmitting ? "Đang lưu..." : editingBranch ? "Cập nhật" : "Tạo chi nhánh"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal xác nhận Vô hiệu hoá / Xoá chi nhánh */}
      {deletingBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-surface border border-border rounded-3xl w-full max-w-md shadow-2xl p-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-foreground">Xác nhận tạm ngưng chi nhánh?</h3>
              <p className="text-xs text-muted leading-relaxed">
                Bạn sắp tạm ngưng hoạt động chi nhánh:{" "}
                <span className="font-bold text-foreground">{deletingBranch.name}</span> ({deletingBranch.id}).
              </p>
            </div>

            <div className="p-3 bg-surface-soft rounded-2xl text-xs text-muted space-y-1.5 border border-border/60">
              <div className="font-semibold text-foreground">⚠️ Quy tắc kiểm tra an toàn:</div>
              <ul className="list-disc list-inside space-y-1 text-[11px]">
                <li>Hệ thống sẽ từ chối nếu chi nhánh còn hàng tồn kho &gt; 0.</li>
                <li>Hệ thống sẽ từ chối nếu còn đơn hàng đang Chờ thanh toán hoặc Đã xác nhận.</li>
              </ul>
            </div>

            {deleteError && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold leading-relaxed">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={isDeleting}
                onClick={() => {
                  setDeletingBranch(null);
                  setDeleteError(null);
                }}
                className="rounded-xl text-xs font-semibold flex-1"
              >
                Giữ lại
              </Button>
              <Button
                size="sm"
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                className="rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white flex-1"
              >
                {isDeleting ? "Đang xử lý..." : "Xác nhận ngưng"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
