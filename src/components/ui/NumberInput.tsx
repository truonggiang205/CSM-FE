import * as React from "react";

import { cn } from "../../lib/utils";

export interface NumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max"> {
  /** Giá trị số hiện tại. `null` nghĩa là ô đang để trống. */
  value: number | null | undefined;
  /** Gọi với số đã chuẩn hoá, hoặc `null` khi người dùng xoá trống ô. */
  onValueChange: (value: number | null) => void;
  /** Hiển thị dấu chấm phân tách hàng nghìn (15.000) — dùng cho ô tiền. */
  thousandSeparator?: boolean;
  /** Số chữ số tối đa được gõ (chặn nhập số quá dài làm vỡ giao diện / tràn số). */
  maxDigits?: number;
  /** Hậu tố hiển thị bên trong ô, ví dụ "đ" hoặc "%". */
  suffix?: React.ReactNode;
  /** Tô đỏ viền khi trường đang lỗi. */
  invalid?: boolean;
  wrapperClassName?: string;
}

const formatDisplay = (value: number | null | undefined, thousandSeparator: boolean) => {
  if (value === null || value === undefined || Number.isNaN(value)) return "";
  return thousandSeparator ? new Intl.NumberFormat("vi-VN").format(value) : String(value);
};

/** Tìm vị trí con trỏ tương ứng sau khi đi qua đúng `digitCount` chữ số trong chuỗi đã format. */
function findCaretIndexForDigits(formatted: string, digitCount: number): number {
  if (digitCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) {
      seen++;
      if (seen === digitCount) return i + 1;
    }
  }
  return formatted.length;
}

/**
 * Ô nhập số nguyên không âm.
 *
 * Khác với `<input type="number">`, ô này:
 * - Cho phép xoá trống mà không tự điền lại "0" (lỗi hiện "00" khi xoá rồi gõ lại).
 * - Tự bỏ các số 0 thừa ở đầu ("0050" → "50").
 * - Bỏ qua mọi ký tự không phải chữ số, nên gõ/spam chữ không làm ô bị "đơ".
 * - Giữ nguyên vị trí con trỏ khi định dạng dấu chấm hàng nghìn và cho phép Backspace/Delete mượt qua dấu chấm.
 */
export const NumberInput = React.forwardRef<HTMLInputElement, NumberInputProps>(
  (
    {
      value,
      onValueChange,
      thousandSeparator = false,
      maxDigits,
      suffix,
      invalid,
      className,
      wrapperClassName,
      onBlur,
      onFocus,
      onKeyDown,
      ...props
    },
    ref
  ) => {
    const innerRef = React.useRef<HTMLInputElement | null>(null);
    const pendingCaretRef = React.useRef<number | null>(null);

    const [draft, setDraft] = React.useState(() => formatDisplay(value, thousandSeparator));
    const [focused, setFocused] = React.useState(false);
    // Ép render lại cả khi `draft` không đổi (gõ chữ, vượt maxDigits) để con trỏ không nhảy về cuối ô.
    const [, forceRender] = React.useReducer((n: number) => n + 1, 0);

    const setMergedRef = React.useCallback(
      (node: HTMLInputElement | null) => {
        innerRef.current = node;
        if (typeof ref === "function") {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref]
    );

    // Đồng bộ khi giá trị bị đổi từ bên ngoài (mở form sửa, reset form...) lúc ô không được focus.
    React.useEffect(() => {
      if (!focused) setDraft(formatDisplay(value, thousandSeparator));
    }, [value, thousandSeparator, focused]);

    // Khôi phục vị trí con trỏ ngay sau lần render do người dùng gõ (chỉ chạy khi có vị trí đang chờ).
    React.useLayoutEffect(() => {
      if (pendingCaretRef.current !== null && innerRef.current) {
        const pos = pendingCaretRef.current;
        pendingCaretRef.current = null;
        try {
          innerRef.current.setSelectionRange(pos, pos);
        } catch {
          // ignore if input is not selectable
        }
      }
    });

    const applyDigits = (raw: string, digitsBeforeCaret: number) => {
      forceRender();
      const stripped = raw.replace(/\D/g, "");
      const leadingZeros = stripped.match(/^0+(?=\d)/)?.[0].length ?? 0;
      const normalized = stripped.slice(leadingZeros);
      const digits = typeof maxDigits === "number" ? normalized.slice(0, maxDigits) : normalized;

      if (digits === "") {
        pendingCaretRef.current = 0;
        setDraft("");
        onValueChange(null);
        return;
      }

      const num = Number(digits);
      const formatted = formatDisplay(num, thousandSeparator);
      const adjustedDigitsBefore = Math.max(0, Math.min(digits.length, digitsBeforeCaret - leadingZeros));
      pendingCaretRef.current = findCaretIndexForDigits(formatted, adjustedDigitsBefore);
      setDraft(formatted);
      onValueChange(num);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      onKeyDown?.(e);
      // Ô chỉ đọc vẫn nhận sự kiện phím, nên phải chặn để Backspace/Delete không sửa số đang hiển thị
      if (e.defaultPrevented || !thousandSeparator || e.currentTarget.readOnly) return;

      const el = e.currentTarget;
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (start !== end) return;

      // Khi bấm Backspace ngay sau dấu chấm phân tách (vd: "332.|000"), xoá chữ số đứng trước dấu chấm
      if (e.key === "Backspace" && start >= 2 && draft[start - 1] === ".") {
        e.preventDefault();
        const nextRaw = draft.slice(0, start - 2) + draft.slice(start);
        const digitsBefore = draft.slice(0, start - 2).replace(/\D/g, "").length;
        applyDigits(nextRaw, digitsBefore);
        return;
      }

      // Khi bấm Delete ngay trước dấu chấm phân tách (vd: "332|.000"), xoá chữ số đứng sau dấu chấm
      if (e.key === "Delete" && start + 1 < draft.length && draft[start] === ".") {
        e.preventDefault();
        const nextRaw = draft.slice(0, start) + draft.slice(start + 2);
        const digitsBefore = draft.slice(0, start).replace(/\D/g, "").length;
        applyDigits(nextRaw, digitsBefore);
      }
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const nextVal = e.target.value;
      const caret = e.target.selectionStart ?? nextVal.length;
      const digitsBeforeCaret = nextVal.slice(0, caret).replace(/\D/g, "").length;
      applyDigits(nextVal, digitsBeforeCaret);
    };

    return (
      <div className={cn("relative", wrapperClassName)}>
        <input
          ref={setMergedRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={draft}
          onKeyDown={handleKeyDown}
          onChange={handleChange}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            setDraft(formatDisplay(value, thousandSeparator));
            onBlur?.(e);
          }}
          aria-invalid={invalid || undefined}
          className={cn(
            "flex h-10 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-foreground placeholder:text-muted/70 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:border-primary disabled:cursor-not-allowed disabled:opacity-50 read-only:bg-surface-soft read-only:text-muted read-only:cursor-default",
            suffix ? "pr-9" : "",
            invalid ? "border-danger ring-1 ring-danger/30 focus-visible:border-danger focus-visible:ring-danger/30" : "",
            className
          )}
          {...props}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted">
            {suffix}
          </span>
        )}
      </div>
    );
  }
);
NumberInput.displayName = "NumberInput";
