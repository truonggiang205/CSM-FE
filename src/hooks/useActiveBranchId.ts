import { useQuery } from "@tanstack/react-query";
import { branchApi } from "../api/branchApi";
import { useBranchStore } from "../store/useBranchStore";

/**
 * Chi nhánh đang xem tồn kho: chi nhánh khách đã chọn, chưa chọn thì tạm lấy chi nhánh đầu tiên đang hoạt động.
 * Trả về chuỗi rỗng khi chưa tải xong danh sách.
 */
export function useActiveBranchId(): string {
  const selectedId = useBranchStore((s) => s.selectedBranch?.id);
  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: branchApi.getBranches,
    staleTime: 5 * 60 * 1000,
    enabled: !selectedId,
  });
  return selectedId || branches[0]?.id || "";
}
