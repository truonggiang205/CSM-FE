import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Undo2 } from "lucide-react";
import { paymentApi, REFUND_REQUIRED_QUERY_KEY } from "../../../api/paymentApi";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { formatDateVN } from "../../../lib/datetime";

const COLLAPSED_COUNT = 5;

const formatCurrency = (v: number | string) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(Number(v) || 0);

interface RefundRequiredListProps {
  /** Admin đang lọc một chi nhánh; quản lý thì BE đã tự giới hạn */
  branchId?: string;
  branchNameOf: (id: string) => string;
}

/** Các khoản đã nhận tiền mà đơn bị huỷ, chờ quản lý chuyển trả khách. Không có khoản nào thì không hiện. */
export function RefundRequiredList({ branchId, branchNameOf }: RefundRequiredListProps) {
  const [expanded, setExpanded] = useState(false);
  const { data = [], isError } = useQuery({
    queryKey: REFUND_REQUIRED_QUERY_KEY,
    queryFn: paymentApi.getRefundRequired,
    refetchInterval: 60_000,
  });

  if (isError) return <p className="text-xs text-danger-dark">Không tải được danh sách cần hoàn tiền.</p>;
  const refunds = branchId ? data.filter((t) => t.branch_id === branchId) : data;
  if (refunds.length === 0) return null;
  const total = refunds.reduce((sum, t) => sum + Number(t.amount), 0);
  const shown = expanded ? refunds : refunds.slice(0, COLLAPSED_COUNT);

  return (
    <Card className="p-4 sm:p-5 rounded-2xl border border-danger/30 bg-surface shadow-card space-y-3" data-testid="refund-required">
      <h2 className="text-sm font-semibold text-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
        <Undo2 className="w-4 h-4 text-danger-dark" />
        Cần hoàn tiền
        <span className="font-normal text-muted tabular-nums">
          {refunds.length} giao dịch, tổng {formatCurrency(total)}
        </span>
      </h2>
      <ul className="divide-y divide-border/60 text-xs">
        {shown.map((t) => (
          <li key={t.id} className="py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-mono font-semibold text-foreground">#{t.order_id.slice(0, 8)}</span>
            <span className="font-bold text-danger-dark tabular-nums">{formatCurrency(t.amount)}</span>
            <span className="text-muted">{branchNameOf(t.branch_id)}</span>
            <span className="text-muted tabular-nums">Nhận tiền {formatDateVN(t.received_at || t.created_at)}</span>
            <Link to={`/admin/orders/${t.order_id}`} className="ml-auto font-semibold text-primary-dark hover:underline">
              Mở đơn để hoàn tiền
            </Link>
          </li>
        ))}
      </ul>
      {refunds.length > COLLAPSED_COUNT && (
        <Button variant="outline" size="sm" onClick={() => setExpanded((v) => !v)} className="rounded-xl text-xs">
          {expanded ? "Thu gọn" : `Xem cả ${refunds.length} giao dịch`}
        </Button>
      )}
    </Card>
  );
}
