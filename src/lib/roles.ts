export function getRoleLabel(role?: string): string {
  if (role === "ADMIN") return "Admin";
  if (role === "BRANCH_MANAGER") return "Quản lý";
  if (role === "STAFF") return "Nhân viên";
  return "Người dùng";
}
