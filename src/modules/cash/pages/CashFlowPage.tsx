import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ReceiptText, Wallet } from "lucide-react";
import { branchApi } from "../../../api/branchApi";
import { cashApi, type BranchCashSummary } from "../../../api/cashApi";
import { EmptyState } from "../../../components/admin/EmptyState";
import { PageHeader, RefreshButton } from "../../../components/admin/PageHeader";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ErrorState } from "../../../components/ui/ErrorState";
import { FilterSelect } from "../../../components/ui/FilterSelect";
import { Pagination } from "../../../components/ui/Pagination";
import { Skeleton } from "../../../components/ui/Skeleton";
import { formatDateTimeVN, formatDateVN } from "../../../lib/datetime";
import { useAuthStore } from "../../../store/useAuthStore";
import { HoldingOrdersDialog } from "../components/HoldingOrdersDialog";

const formatMoney = (value: number) => `${value.toLocaleString("vi-VN")}đ`;

const EMPTY_CASH = {
  onlineAmount: 0,
  onlineOrders: 0,
  holdingAmount: 0,
  holdingOrders: 0,
  remittedAmount: 0,
  remittedOrders: 0,
};

/**
 * Tiền bán hàng về công ty: online vào thẳng công ty, COD chi nhánh thu rồi nộp lại.
 * Admin xác nhận đã nhận tiền; quản lý chi nhánh chỉ xem số liệu chi nhánh mình.
 */
export function CashFlowPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "ADMIN";
  const queryClient = useQueryClient();

  const [openBranchId, setOpenBranchId] = useState<string | null>(null);
  const [historyBranchId, setHistoryBranchId] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const { data: branches = [] } = useQuery({
    queryKey: ["branches"],
    queryFn: () => branchApi.getBranches(),
    staleTime: 5 * 60 * 1000,
  });
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? id;

  const summary = useQuery({ queryKey: ["cash", "summary", user?.id], queryFn: cashApi.getSummary });
  const history = useQuery({
    queryKey: ["cash", "remittances", user?.id, historyBranchId, page, pageSize],
    queryFn: () =>
      cashApi.getRemittances({
        branchId: historyBranchId === "ALL" ? undefined : historyBranchId,
        page,
        limit: pageSize,
      }),
    placeholderData: keepPreviousData,
  });

  // Chi nhánh chưa có đơn nào không nằm trong số liệu BE, vẫn hiện với số 0
  const summaryByBranch = new Map((summary.data ?? []).map((s) => [s.branchId, s]));
  const visibleBranchIds = isAdmin
    ? [...new Set([...branches.map((b) => b.id), ...summaryByBranch.keys()])]
    : user?.branch_id
      ? [user.branch_id]
      : [];
  const rows: BranchCashSummary[] = visibleBranchIds
    .map((branchId) => summaryByBranch.get(branchId) ?? { ...EMPTY_CASH, branchId, oldestHoldingAt: null })
    .sort((a, b) => b.holdingAmount - a.holdingAmount);
  const total = rows.reduce(
    (acc, r) => ({
      onlineAmount: acc.onlineAmount + r.onlineAmount,
      onlineOrders: acc.onlineOrders + r.onlineOrders,
      holdingAmount: acc.holdingAmount + r.holdingAmount,
      holdingOrders: acc.holdingOrders + r.holdingOrders,
      remittedAmount: acc.remittedAmount + r.remittedAmount,
      remittedOrders: acc.remittedOrders + r.remittedOrders,
    }),
    EMPTY_CASH,
  );

  const cards = [
    {
      label: "Đã về công ty",
      amount: total.onlineAmount + total.remittedAmount,
      detail: "Gồm tiền online và COD đã nộp",
      valueClass: "text-primary-dark",
    },
    { label: "Khách trả online", amount: total.onlineAmount, detail: `${total.onlineOrders} đơn, vào thẳng công ty`, valueClass: "text-foreground" },
    { label: "COD đã nộp", amount: total.remittedAmount, detail: `${total.remittedOrders} đơn`, valueClass: "text-foreground" },
    {
      label: "COD chi nhánh đang giữ",
      amount: total.holdingAmount,
      detail: `${total.holdingOrders} đơn chưa nộp`,
      valueClass: total.holdingAmount > 0 ? "text-warning-dark" : "text-foreground",
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dòng tiền"
        subtitle={
          isAdmin
            ? "Tiền bán hàng của các chi nhánh về công ty"
            : `Tiền ${user?.branch_id ? branchName(user.branch_id) : "chi nhánh"} nộp về công ty. Công ty xác nhận khi nhận tiền, quản lý chỉ xem.`
        }
        actions={
          <RefreshButton
            onClick={() => queryClient.invalidateQueries({ queryKey: ["cash"] })}
            loading={summary.isFetching || history.isFetching}
          />
        }
      />

      {summary.isError ? (
        <Card className="rounded-2xl border border-border bg-surface shadow-card">
          <ErrorState message="Không tải được số liệu dòng tiền." onRetry={() => summary.refetch()} />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {cards.map((c) => (
              <Card key={c.label} className="p-4 rounded-2xl border border-border bg-surface shadow-card">
                <p className="text-sm text-muted">{c.label}</p>
                {summary.isLoading ? (
                  <Skeleton className="h-8 w-32 mt-1" />
                ) : (
                  <p className={`text-2xl font-bold tabular-nums mt-1 ${c.valueClass}`}>{formatMoney(c.amount)}</p>
                )}
                <p className="text-xs text-muted mt-1">{c.detail}</p>
              </Card>
            ))}
          </div>

          <Card className="rounded-2xl border border-border bg-surface shadow-card overflow-hidden">
            <h2 className="px-5 py-4 text-base font-semibold text-foreground border-b border-border">
              {isAdmin ? "Tiền theo chi nhánh" : "Tiền của chi nhánh"}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm" aria-label="Tiền theo chi nhánh">
                <thead className="bg-surface-soft text-xs font-semibold text-muted border-b border-border">
                  <tr>
                    <th scope="col" className="px-5 py-3">Chi nhánh</th>
                    <th scope="col" className="px-4 py-3 text-right">Online</th>
                    <th scope="col" className="px-4 py-3 text-right">COD đã nộp</th>
                    <th scope="col" className="px-4 py-3 text-right">COD đang giữ</th>
                    <th scope="col" className="px-4 py-3">Giữ từ ngày</th>
                    <th scope="col" className="px-5 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {summary.isLoading ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-4"><Skeleton className="h-6 w-full" /></td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={6}><EmptyState compact icon={Wallet} title="Chưa có chi nhánh để hiển thị" /></td>
                    </tr>
                  ) : (
                    rows.map((r) => (
                      <tr key={r.branchId} className="hover:bg-surface-soft/50 transition-colors">
                        <td className="px-5 py-3 font-medium text-foreground min-w-[180px]">{branchName(r.branchId)}</td>
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">{formatMoney(r.onlineAmount)}</td>
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">{formatMoney(r.remittedAmount)}</td>
                        <td className={`px-4 py-3 text-right tabular-nums whitespace-nowrap font-semibold ${r.holdingAmount > 0 ? "text-warning-dark" : "text-muted"}`}>
                          {formatMoney(r.holdingAmount)}
                        </td>
                        <td className="px-4 py-3 text-muted whitespace-nowrap">{formatDateVN(r.oldestHoldingAt)}</td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {r.holdingOrders > 0 ? (
                            <Button
                              variant={isAdmin ? "default" : "outline"}
                              size="sm"
                              onClick={() => setOpenBranchId(r.branchId)}
                              className="rounded-lg text-xs font-semibold"
                            >
                              {isAdmin ? "Nhận tiền" : "Xem đơn"}
                            </Button>
                          ) : (
                            <span className="text-xs text-muted">Đã nộp đủ</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Card className="rounded-2xl border border-border bg-surface shadow-card overflow-hidden">
        <div className="px-5 py-3 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-foreground">Phiếu nộp tiền</h2>
          {isAdmin && (
            <FilterSelect
              value={historyBranchId}
              onChange={(v) => {
                setHistoryBranchId(v);
                setPage(1);
              }}
              ariaLabel="Lọc phiếu theo chi nhánh"
              align="right"
              icon={<Building2 className="w-4 h-4 text-primary shrink-0" />}
              options={[
                { value: "ALL", label: "Tất cả chi nhánh" },
                ...branches.map((b) => ({ value: b.id, label: b.name })),
              ]}
            />
          )}
        </div>
        {history.isError ? (
          <ErrorState message="Không tải được phiếu nộp tiền." onRetry={() => history.refetch()} />
        ) : history.isLoading ? (
          <div className="p-5"><Skeleton className="h-6 w-full" /></div>
        ) : !history.data?.items.length ? (
          <EmptyState
            compact
            icon={ReceiptText}
            title="Chưa có phiếu nộp tiền"
            description="Phiếu xuất hiện khi công ty xác nhận đã nhận tiền COD của chi nhánh."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm" aria-label="Phiếu nộp tiền">
                <thead className="bg-surface-soft text-xs font-semibold text-muted border-b border-border">
                  <tr>
                    <th scope="col" className="px-5 py-3">Mã phiếu</th>
                    <th scope="col" className="px-4 py-3">Thời gian</th>
                    <th scope="col" className="px-4 py-3">Chi nhánh</th>
                    <th scope="col" className="px-4 py-3 text-right">Số đơn</th>
                    <th scope="col" className="px-4 py-3 text-right">Số tiền</th>
                    <th scope="col" className="px-4 py-3">Người nhận</th>
                    <th scope="col" className="px-5 py-3">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {history.data.items.map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-3 font-mono whitespace-nowrap">#{r.id.slice(0, 8).toUpperCase()}</td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDateTimeVN(r.created_at)}</td>
                      <td className="px-4 py-3 min-w-[160px]">{branchName(r.branch_id)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{r.order_count}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold whitespace-nowrap">{formatMoney(r.amount)}</td>
                      <td className="px-4 py-3 text-muted">{r.received_by}</td>
                      <td className="px-5 py-3 text-muted max-w-[240px] break-words">{r.note || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={page}
              pageSize={pageSize}
              total={history.data.total}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              className="px-4 py-3 border-t border-border bg-surface-soft/40"
            />
          </>
        )}
      </Card>

      {openBranchId && (
        <HoldingOrdersDialog
          branchId={openBranchId}
          branchName={branchName(openBranchId)}
          canConfirm={isAdmin}
          onClose={() => setOpenBranchId(null)}
        />
      )}
    </div>
  );
}
