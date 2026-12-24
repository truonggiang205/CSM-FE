import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { VoucherScope, VoucherScopeTarget } from "../../../api/discountApi";
import { productApi } from "../../../api/productApi";
import { TimePicker } from "../../../components/ui/DateTimePicker";
import { FieldError } from "../../../components/ui/FieldError";
import { Label } from "../../../components/ui/Label";
import { ProductSearchSelect } from "../../../components/ui/ProductSearchSelect";

export interface VoucherConditionValues {
  scope: VoucherScope;
  scope_targets: VoucherScopeTarget[];
  has_daily_window: boolean;
  daily_start_time: string;
  daily_end_time: string;
}

interface OptionGroupProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  disabled: boolean;
  onChange: (value: T) => void;
}

function OptionGroup<T extends string>({ label, options, value, disabled, onChange }: OptionGroupProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(opt.value)}
            className={`h-9 px-3.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
              selected
                ? "border-primary bg-primary-tint text-primary-dark"
                : "border-border bg-surface text-foreground hover:bg-surface-soft"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

const SCOPE_OPTIONS = [
  { value: "ALL", label: "Toàn đơn hàng" },
  { value: "PRODUCT", label: "Sản phẩm chọn riêng" },
  { value: "CATEGORY", label: "Nhóm sản phẩm" },
] as const;

const WINDOW_OPTIONS = [
  { value: "ALL_DAY", label: "Cả ngày" },
  { value: "WINDOW", label: "Theo khung giờ" },
] as const;

interface VoucherConditionFieldsProps {
  values: VoucherConditionValues;
  errors: { scope_targets?: string; daily_window?: string };
  disabled: boolean;
  onChange: (patch: Partial<VoucherConditionValues>) => void;
}

/** Điều kiện áp dụng voucher: phạm vi sản phẩm và khung giờ trong ngày. */
export function VoucherConditionFields({ values, errors, disabled, onChange }: VoucherConditionFieldsProps) {
  const isProduct = values.scope === "PRODUCT";
  const { data: products = [] } = useQuery({
    queryKey: ["voucher-form", "products"],
    queryFn: () => productApi.getProducts(),
    enabled: isProduct && !disabled,
  });
  const { data: categories = [] } = useQuery({
    queryKey: ["voucher-form", "categories"],
    queryFn: productApi.getCategories,
    enabled: values.scope === "CATEGORY" && !disabled,
  });
  const options = isProduct
    ? products.map((p) => ({ id: p.id, name: p.name, sku: p.sku, price: p.price }))
    : categories.map((c) => ({ id: c.id, name: c.name }));

  return (
    <>
      <div className="space-y-2" data-field="scope_targets">
        <Label className="text-xs font-bold text-foreground">Áp dụng cho *</Label>
        <OptionGroup
          label="Phạm vi áp dụng"
          options={SCOPE_OPTIONS}
          value={values.scope}
          disabled={disabled}
          onChange={(scope) => scope !== values.scope && onChange({ scope, scope_targets: [] })}
        />

        {values.scope !== "ALL" && (
          <div className="space-y-2">
            {!disabled && (
              <ProductSearchSelect
                options={options}
                value=""
                excludeIds={values.scope_targets.map((t) => t.id)}
                showPrice={isProduct}
                invalid={!!errors.scope_targets}
                emptyLabel={isProduct ? "Thêm sản phẩm..." : "Thêm nhóm sản phẩm..."}
                placeholder={isProduct ? "Gõ tên hoặc mã sản phẩm để tìm..." : "Gõ tên nhóm sản phẩm để tìm..."}
                notFoundLabel={isProduct ? "Không tìm thấy sản phẩm phù hợp" : "Không tìm thấy nhóm sản phẩm phù hợp"}
                onChange={(opt) =>
                  opt && onChange({ scope_targets: [...values.scope_targets, { id: opt.id, name: opt.name }] })
                }
              />
            )}
            {values.scope_targets.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label="Đã chọn">
                {values.scope_targets.map((t) => (
                  <li
                    key={t.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-soft px-2 py-1 text-xs font-medium text-foreground"
                  >
                    <span>{t.name}</span>
                    {!disabled && (
                      <button
                        type="button"
                        aria-label={`Bỏ ${t.name}`}
                        onClick={() => onChange({ scope_targets: values.scope_targets.filter((x) => x.id !== t.id) })}
                        className="p-0.5 rounded text-muted hover:text-danger cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[11px] text-muted">
              Chỉ giảm trên tiền của các món này khi mua lẻ, không tính món nằm trong combo.
            </p>
          </div>
        )}
        <FieldError message={errors.scope_targets} />
      </div>

      <div className="space-y-2" data-field="daily_window">
        <Label className="text-xs font-bold text-foreground">Khung giờ trong ngày *</Label>
        <OptionGroup
          label="Khung giờ trong ngày"
          options={WINDOW_OPTIONS}
          value={values.has_daily_window ? "WINDOW" : "ALL_DAY"}
          disabled={disabled}
          onChange={(v) => onChange({ has_daily_window: v === "WINDOW" })}
        />
        {values.has_daily_window && (
          <div className="grid grid-cols-2 gap-4 sm:max-w-md">
            <TimePicker
              id="dailyStartTime"
              aria-label="Từ giờ"
              placeholder="Từ giờ..."
              value={values.daily_start_time}
              onChange={(v) => onChange({ daily_start_time: v })}
              disabled={disabled}
              invalid={!!errors.daily_window}
            />
            <TimePicker
              id="dailyEndTime"
              aria-label="Đến giờ"
              placeholder="Đến giờ..."
              value={values.daily_end_time}
              onChange={(v) => onChange({ daily_end_time: v })}
              disabled={disabled}
              invalid={!!errors.daily_window}
              align="right"
            />
          </div>
        )}
        <FieldError message={errors.daily_window} />
      </div>
    </>
  );
}
