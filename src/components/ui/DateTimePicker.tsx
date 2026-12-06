import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, Clock, ChevronLeft, ChevronRight, X } from "lucide-react";

const pad = (n: number) => String(n).padStart(2, "0");

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));
const MINUTES = Array.from({ length: 60 }, (_, i) => pad(i));

function parseDateParts(dateStr: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function formatDateDisplay(dateStr: string): string {
  const p = parseDateParts(dateStr);
  if (!p) return "";
  return `${pad(p.day)}/${pad(p.month + 1)}/${p.year}`;
}

function toDateStr(year: number, month: number, day: number): string {
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

export function getTodayDateStr(): string {
  const d = new Date();
  return toDateStr(d.getFullYear(), d.getMonth(), d.getDate());
}

function todayStr(): string {
  return getTodayDateStr();
}

function buildCalendarCells(viewYear: number, viewMonth: number) {
  const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
  // Monday = 0 ... Sunday = 6
  const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

  const cells: { dateStr: string; day: number; inCurrentMonth: boolean }[] = [];

  for (let i = startOffset - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    const prevDate = new Date(viewYear, viewMonth - 1, day);
    cells.push({
      dateStr: toDateStr(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate()),
      day,
      inCurrentMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateStr: toDateStr(viewYear, viewMonth, day),
      day,
      inCurrentMonth: true,
    });
  }

  const remaining = 42 - cells.length;
  for (let day = 1; day <= remaining; day++) {
    const nextDate = new Date(viewYear, viewMonth + 1, day);
    cells.push({
      dateStr: toDateStr(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate()),
      day,
      inCurrentMonth: false,
    });
  }

  return cells;
}

function usePopoverClose(open: boolean, onClose: () => void, ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, ref]);
}

type CalendarViewMode = "days" | "months" | "years";

const MONTH_LABELS = [
  "Thg 1",
  "Thg 2",
  "Thg 3",
  "Thg 4",
  "Thg 5",
  "Thg 6",
  "Thg 7",
  "Thg 8",
  "Thg 9",
  "Thg 10",
  "Thg 11",
  "Thg 12",
];

function MonthPickerGrid({
  viewYear,
  viewMonth,
  min,
  max,
  onSelectMonth,
}: {
  viewYear: number;
  viewMonth: number;
  min?: string;
  max?: string;
  onSelectMonth: (month: number) => void;
}) {
  const now = new Date();
  const curY = now.getFullYear();
  const curM = now.getMonth();

  return (
    <div className="grid grid-cols-3 gap-1.5 py-1">
      {MONTH_LABELS.map((label, m) => {
        const monthFirst = toDateStr(viewYear, m, 1);
        const monthLast = toDateStr(viewYear, m, new Date(viewYear, m + 1, 0).getDate());
        const isDisabled = Boolean((min && monthLast < min) || (max && monthFirst > max));
        const isSelected = m === viewMonth;
        const isCurrent = viewYear === curY && m === curM;

        return (
          <button
            key={m}
            type="button"
            disabled={isDisabled}
            onClick={() => onSelectMonth(m)}
            className={`h-9 rounded-xl text-xs transition-colors ${
              isDisabled
                ? "opacity-30 cursor-not-allowed text-muted"
                : isSelected
                  ? "bg-primary text-white font-bold shadow-2xs cursor-pointer"
                  : isCurrent
                    ? "ring-1 ring-inset ring-primary text-primary-dark font-bold hover:bg-primary-tint/50 cursor-pointer"
                    : "text-foreground font-medium hover:bg-primary-tint/50 cursor-pointer"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function YearPickerGrid({
  yearPageStart,
  viewYear,
  min,
  max,
  onSelectYear,
}: {
  yearPageStart: number;
  viewYear: number;
  min?: string;
  max?: string;
  onSelectYear: (year: number) => void;
}) {
  const curY = new Date().getFullYear();
  const minYear = min ? Number(min.slice(0, 4)) : null;
  const maxYear = max ? Number(max.slice(0, 4)) : null;
  const years = Array.from({ length: 12 }, (_, i) => yearPageStart + i);

  return (
    <div className="grid grid-cols-3 gap-1.5 py-1">
      {years.map((y) => {
        const isDisabled = Boolean((minYear !== null && y < minYear) || (maxYear !== null && y > maxYear));
        const isSelected = y === viewYear;
        const isCurrent = y === curY;

        return (
          <button
            key={y}
            type="button"
            disabled={isDisabled}
            onClick={() => onSelectYear(y)}
            className={`h-9 rounded-xl text-xs tabular-nums transition-colors ${
              isDisabled
                ? "opacity-30 cursor-not-allowed text-muted"
                : isSelected
                  ? "bg-primary text-white font-bold shadow-2xs cursor-pointer"
                  : isCurrent
                    ? "ring-1 ring-inset ring-primary text-primary-dark font-bold hover:bg-primary-tint/50 cursor-pointer"
                    : "text-foreground font-medium hover:bg-primary-tint/50 cursor-pointer"
            }`}
          >
            {y}
          </button>
        );
      })}
    </div>
  );
}

interface CalendarGridProps {
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  min?: string;
  max?: string;
  rangeStart?: string;
  rangeEnd?: string;
  rangeRole?: "start" | "end";
}

function CalendarGrid({
  selectedDate,
  onSelectDate,
  min,
  max,
  rangeStart,
  rangeEnd,
  rangeRole,
}: CalendarGridProps) {
  const initial =
    parseDateParts(selectedDate) ??
    parseDateParts(rangeStart || "") ??
    parseDateParts(rangeEnd || "") ??
    (() => {
      const now = new Date();
      return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
    })();

  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("days");
  const [yearPageStart, setYearPageStart] = useState(() => Math.floor(initial.year / 12) * 12);
  const [hoverDate, setHoverDate] = useState<string | null>(null);

  useEffect(() => {
    const p = parseDateParts(selectedDate) ?? parseDateParts(rangeStart || "") ?? parseDateParts(rangeEnd || "");
    if (p) {
      setViewYear(p.year);
      setViewMonth(p.month);
      setYearPageStart(Math.floor(p.year / 12) * 12);
    }
  }, [selectedDate, rangeStart, rangeEnd]);

  const cells = useMemo(() => buildCalendarCells(viewYear, viewMonth), [viewYear, viewMonth]);
  const today = todayStr();

  const handlePrev = () => {
    if (viewMode === "days") {
      if (viewMonth === 0) {
        setViewMonth(11);
        setViewYear((y) => y - 1);
      } else {
        setViewMonth((m) => m - 1);
      }
    } else if (viewMode === "months") {
      setViewYear((y) => y - 1);
    } else {
      setYearPageStart((s) => s - 12);
    }
  };

  const handleNext = () => {
    if (viewMode === "days") {
      if (viewMonth === 11) {
        setViewMonth(0);
        setViewYear((y) => y + 1);
      } else {
        setViewMonth((m) => m + 1);
      }
    } else if (viewMode === "months") {
      setViewYear((y) => y + 1);
    } else {
      setYearPageStart((s) => s + 12);
    }
  };

  const handleHeaderClick = () => {
    if (viewMode === "days") {
      setViewMode("months");
    } else if (viewMode === "months") {
      setYearPageStart(Math.floor(viewYear / 12) * 12);
      setViewMode("years");
    }
  };

  const hasRangeMode = Boolean(rangeRole || rangeStart || rangeEnd);
  let effStart = rangeStart || "";
  let effEnd = rangeEnd || "";
  if (rangeRole === "end" && effStart) {
    if (hoverDate && hoverDate >= effStart) effEnd = hoverDate;
  } else if (rangeRole === "start" && effEnd) {
    if (hoverDate && hoverDate <= effEnd) effStart = hoverDate;
  }
  const hasValidRange = Boolean(effStart && effEnd && effStart <= effEnd);

  return (
    <div className="w-[244px] select-none">
      <div className="flex items-center justify-between mb-2.5">
        <button
          type="button"
          onClick={handlePrev}
          aria-label={viewMode === "days" ? "Tháng trước" : viewMode === "months" ? "Năm trước" : "12 năm trước"}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-soft transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        {viewMode === "years" ? (
          <span className="text-xs font-bold text-foreground tabular-nums">
            {yearPageStart} – {yearPageStart + 11}
          </span>
        ) : (
          <button
            type="button"
            onClick={handleHeaderClick}
            title={viewMode === "days" ? "Chọn tháng" : "Chọn năm"}
            className="px-2 py-1 rounded-lg text-xs font-bold text-foreground hover:bg-surface-soft hover:text-primary-dark transition-colors cursor-pointer"
          >
            {viewMode === "days" ? `Tháng ${viewMonth + 1}, ${viewYear}` : `${viewYear}`}
          </button>
        )}
        <button
          type="button"
          onClick={handleNext}
          aria-label={viewMode === "days" ? "Tháng sau" : viewMode === "months" ? "Năm sau" : "12 năm sau"}
          className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-soft transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {viewMode === "months" ? (
        <MonthPickerGrid
          viewYear={viewYear}
          viewMonth={viewMonth}
          min={min}
          max={max}
          onSelectMonth={(m) => {
            setViewMonth(m);
            setViewMode("days");
          }}
        />
      ) : viewMode === "years" ? (
        <YearPickerGrid
          yearPageStart={yearPageStart}
          viewYear={viewYear}
          min={min}
          max={max}
          onSelectYear={(y) => {
            setViewYear(y);
            setViewMode("months");
          }}
        />
      ) : (
        <>
          <div className="grid grid-cols-7 mb-1">
            {WEEKDAYS.map((w) => (
              <div key={w} className="h-7 flex items-center justify-center text-[10px] font-bold text-muted">
                {w}
              </div>
            ))}
          </div>

          <div
            className={hasRangeMode ? "grid grid-cols-7 gap-y-0.5" : "grid grid-cols-7 gap-0.5"}
            onMouseLeave={() => setHoverDate(null)}
          >
            {cells.map((cell) => {
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === today;
              const isDisabled = Boolean((min && cell.dateStr < min) || (max && cell.dateStr > max));

              if (hasRangeMode) {
                const isStart = Boolean(effStart && cell.dateStr === effStart);
                const isEnd = Boolean(effEnd && cell.dateStr === effEnd);
                const isSingle =
                  (isStart && (!hasValidRange || effStart === effEnd)) ||
                  (isEnd && !hasValidRange) ||
                  (!effStart && !effEnd && isSelected);
                const isInRange = Boolean(hasValidRange && cell.dateStr > effStart && cell.dateStr < effEnd);

                let cellCls: string;
                if (isDisabled) {
                  cellCls = "opacity-30 cursor-not-allowed text-muted rounded-lg";
                } else if (isSingle) {
                  cellCls = "bg-primary text-white font-bold rounded-lg shadow-2xs cursor-pointer";
                } else if (isStart && hasValidRange) {
                  cellCls = "bg-primary text-white font-bold rounded-l-lg cursor-pointer";
                } else if (isEnd && hasValidRange) {
                  cellCls = "bg-primary text-white font-bold rounded-r-lg cursor-pointer";
                } else if (isInRange) {
                  cellCls = "bg-primary-tint text-primary-dark font-semibold cursor-pointer";
                } else if (isToday) {
                  cellCls = "ring-1 ring-inset ring-primary text-primary-dark font-bold rounded-lg hover:bg-primary-tint/50 cursor-pointer";
                } else if (cell.inCurrentMonth) {
                  cellCls = "text-foreground font-medium rounded-lg hover:bg-primary-tint/50 cursor-pointer";
                } else {
                  cellCls = "text-muted/60 rounded-lg hover:bg-surface-soft cursor-pointer";
                }

                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    disabled={isDisabled}
                    onMouseEnter={() => {
                      if (!isDisabled) setHoverDate(cell.dateStr);
                    }}
                    onClick={() => onSelectDate(cell.dateStr)}
                    className={`h-8 w-full text-xs flex items-center justify-center transition-colors ${cellCls}`}
                  >
                    {cell.day}
                  </button>
                );
              }

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => onSelectDate(cell.dateStr)}
                  className={`h-8 w-8 mx-auto rounded-lg text-xs flex items-center justify-center transition-colors ${
                    isDisabled
                      ? "opacity-30 cursor-not-allowed text-muted"
                      : isSelected
                        ? "bg-primary text-white font-bold shadow-2xs cursor-pointer"
                        : isToday
                          ? "ring-1 ring-primary text-primary-dark font-bold hover:bg-primary-tint/50 cursor-pointer"
                          : cell.inCurrentMonth
                            ? "text-foreground font-medium hover:bg-primary-tint/50 cursor-pointer"
                            : "text-muted/60 hover:bg-surface-soft cursor-pointer"
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

interface TimeColumnsProps {
  hour: string;
  minute: string;
  onChangeHour: (h: string) => void;
  onChangeMinute: (m: string) => void;
}

function TimeColumns({ hour, minute, onChangeHour, onChangeMinute }: TimeColumnsProps) {
  return (
    <div className="flex gap-2 select-none">
      <div className="w-16">
        <div className="text-[10px] font-bold text-muted text-center pb-1.5 border-b border-border/60 mb-1">Giờ</div>
        <div className="h-[228px] overflow-y-auto space-y-0.5 pr-0.5">
          {HOURS.map((h) => {
            const active = h === hour;
            return (
              <button
                key={h}
                type="button"
                onClick={() => onChangeHour(h)}
                className={`w-full py-1.5 rounded-lg text-xs font-mono text-center transition-colors cursor-pointer ${
                  active
                    ? "bg-primary text-white font-bold"
                    : "text-foreground hover:bg-primary-tint/50 font-medium"
                }`}
              >
                {h}
              </button>
            );
          })}
        </div>
      </div>

      <div className="w-16">
        <div className="text-[10px] font-bold text-muted text-center pb-1.5 border-b border-border/60 mb-1">Phút</div>
        <div className="h-[228px] overflow-y-auto space-y-0.5 pr-0.5">
          {MINUTES.map((m) => {
            const active = m === minute;
            return (
              <button
                key={m}
                type="button"
                onClick={() => onChangeMinute(m)}
                className={`w-full py-1.5 rounded-lg text-xs font-mono text-center transition-colors cursor-pointer ${
                  active
                    ? "bg-primary text-white font-bold"
                    : "text-foreground hover:bg-primary-tint/50 font-medium"
                }`}
              >
                {m}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. DatePicker (YYYY-MM-DD)
 * ========================================================================== */
export interface DatePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  rangeStart?: string;
  rangeEnd?: string;
  rangeRole?: "start" | "end";
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  align?: "left" | "right";
  className?: string;
  triggerClassName?: string;
  "aria-label"?: string;
}

export function DatePicker({
  id,
  value,
  onChange,
  min,
  max,
  rangeStart,
  rangeEnd,
  rangeRole,
  placeholder = "Chọn ngày...",
  disabled = false,
  invalid = false,
  clearable = true,
  align = "left",
  className = "",
  triggerClassName = "",
  "aria-label": ariaLabel,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  usePopoverClose(open, () => setOpen(false), rootRef);

  const display = formatDateDisplay(value);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-9 px-3 rounded-xl border bg-surface hover:bg-surface-soft text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60 disabled:cursor-not-allowed ${
          invalid ? "border-danger ring-1 ring-danger/30" : "border-border"
        } ${display ? "text-foreground" : "text-muted"} ${triggerClassName}`}
      >
        <span className="flex items-center gap-2 truncate">
          <Calendar className="w-3.5 h-3.5 text-muted shrink-0" />
          <span className="truncate tabular-nums">{display || placeholder}</span>
        </span>
        {clearable && value && !disabled && (
          <span
            role="button"
            tabIndex={-1}
            aria-label="Xoá ngày"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
            className="p-0.5 rounded-full text-muted hover:text-foreground hover:bg-surface-soft"
          >
            <X className="w-3 h-3" />
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute top-full mt-1.5 z-50 rounded-2xl border border-border bg-surface shadow-modal p-3.5 ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <CalendarGrid
            selectedDate={value}
            min={min}
            max={max}
            rangeStart={rangeStart ? rangeStart.slice(0, 10) : undefined}
            rangeEnd={rangeEnd ? rangeEnd.slice(0, 10) : undefined}
            rangeRole={rangeRole}
            onSelectDate={(d) => {
              onChange(d);
              setOpen(false);
            }}
          />
          <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-border/70">
            <button
              type="button"
              onClick={() => {
                const t = todayStr();
                if ((!min || t >= min) && (!max || t <= max)) {
                  onChange(t);
                  setOpen(false);
                }
              }}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Hôm nay
            </button>
            {clearable && value && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="text-xs font-semibold text-muted hover:text-foreground cursor-pointer"
              >
                Xoá
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 2. TimePicker (HH:mm)
 * ========================================================================== */
export interface TimePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  align?: "left" | "right";
  className?: string;
  "aria-label"?: string;
}

export function TimePicker({
  id,
  value,
  onChange,
  placeholder = "Chọn giờ...",
  disabled = false,
  invalid = false,
  align = "left",
  className = "",
  "aria-label": ariaLabel,
}: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  usePopoverClose(open, () => setOpen(false), rootRef);

  const [curHour, curMinute] = value && /^\d{2}:\d{2}/.test(value) ? value.slice(0, 5).split(":") : ["", ""];

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-9 px-3 rounded-xl border bg-surface hover:bg-surface-soft text-xs font-mono font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60 disabled:cursor-not-allowed ${
          invalid ? "border-danger ring-1 ring-danger/30" : "border-border"
        } ${value ? "text-foreground" : "text-muted"}`}
      >
        <span className="flex items-center gap-2 truncate">
          <Clock className="w-3.5 h-3.5 text-muted shrink-0" />
          <span className="truncate tabular-nums">{value ? value.slice(0, 5) : placeholder}</span>
        </span>
      </button>

      {open && (
        <div
          className={`absolute top-full mt-1.5 z-50 rounded-2xl border border-border bg-surface shadow-modal p-3 ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <TimeColumns
            hour={curHour}
            minute={curMinute}
            onChangeHour={(h) => onChange(`${h}:${curMinute || "00"}`)}
            onChangeMinute={(m) => onChange(`${curHour || "00"}:${m}`)}
          />
          <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-border/70">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                onChange(`${pad(now.getHours())}:${pad(now.getMinutes())}`);
              }}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Bây giờ
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-2.5 py-1 rounded-lg bg-primary text-white text-xs font-bold hover:bg-primary-dark cursor-pointer"
            >
              Xong
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 3. DateTimePicker (YYYY-MM-DDTHH:mm)
 * ========================================================================== */
export interface DateTimePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  rangeStart?: string;
  rangeEnd?: string;
  rangeRole?: "start" | "end";
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  clearable?: boolean;
  align?: "left" | "right";
  className?: string;
  "aria-label"?: string;
}

export function DateTimePicker({
  id,
  value,
  onChange,
  min,
  max,
  rangeStart,
  rangeEnd,
  rangeRole,
  placeholder = "Chọn ngày & giờ...",
  disabled = false,
  invalid = false,
  clearable = true,
  align = "left",
  className = "",
  "aria-label": ariaLabel,
}: DateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  usePopoverClose(open, () => setOpen(false), rootRef);

  const [datePart, timePartRaw] = value && value.includes("T") ? value.split("T") : ["", ""];
  const [hour, minute] = timePartRaw && /^\d{2}:\d{2}/.test(timePartRaw) ? timePartRaw.slice(0, 5).split(":") : ["", ""];

  const display =
    datePart && hour && minute
      ? `${hour}:${minute} - ${formatDateDisplay(datePart)}`
      : datePart
        ? formatDateDisplay(datePart)
        : "";

  const emit = (nextDate: string, nextHour: string, nextMinute: string) => {
    const d = nextDate || todayStr();
    const h = nextHour || "00";
    const m = nextMinute || "00";
    onChange(`${d}T${h}:${m}`);
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`w-full h-9 px-3 rounded-xl border bg-surface hover:bg-surface-soft text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60 disabled:cursor-not-allowed ${
          invalid ? "border-danger ring-1 ring-danger/30" : "border-border"
        } ${display ? "text-foreground" : "text-muted"}`}
      >
        <span className="flex items-center gap-2 truncate">
          <Calendar className="w-3.5 h-3.5 text-muted shrink-0" />
          <span className="truncate tabular-nums">{display || placeholder}</span>
        </span>
        {clearable && value && !disabled && (
          <span
            role="button"
            tabIndex={-1}
            aria-label="Xoá thời gian"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
            className="p-0.5 rounded-full text-muted hover:text-foreground hover:bg-surface-soft"
          >
            <X className="w-3 h-3" />
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute top-full mt-1.5 z-50 rounded-2xl border border-border bg-surface shadow-modal p-3.5 ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <div className="flex flex-col sm:flex-row gap-3.5">
            <CalendarGrid
              selectedDate={datePart}
              min={min ? min.slice(0, 10) : undefined}
              max={max ? max.slice(0, 10) : undefined}
              rangeStart={rangeStart ? rangeStart.slice(0, 10) : undefined}
              rangeEnd={rangeEnd ? rangeEnd.slice(0, 10) : undefined}
              rangeRole={rangeRole}
              onSelectDate={(d) => emit(d, hour, minute)}
            />
            <div className="sm:border-l sm:border-border/70 sm:pl-3.5">
              <TimeColumns
                hour={hour}
                minute={minute}
                onChangeHour={(h) => emit(datePart, h, minute)}
                onChangeMinute={(m) => emit(datePart, hour, m)}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2.5 mt-3 border-t border-border/70">
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                emit(toDateStr(now.getFullYear(), now.getMonth(), now.getDate()), pad(now.getHours()), pad(now.getMinutes()));
              }}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Bây giờ
            </button>
            <div className="flex items-center gap-2">
              {clearable && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange("");
                    setOpen(false);
                  }}
                  className="text-xs font-semibold text-muted hover:text-foreground cursor-pointer"
                >
                  Xoá
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1 rounded-lg bg-primary text-white text-xs font-bold hover:bg-primary-dark cursor-pointer"
              >
                Xong
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 4. DateRangePicker (chọn ngày bắt đầu & kết thúc trong 1 khung, tô dải ngày)
 * ========================================================================== */
export interface DateRangePickerProps {
  id?: string;
  startDate: string;
  endDate: string;
  onChange: (range: { startDate: string; endDate: string }) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  align?: "left" | "right";
  className?: string;
  triggerClassName?: string;
  "aria-label"?: string;
}

function shiftDays(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return toDateStr(d.getFullYear(), d.getMonth(), d.getDate());
}

export function DateRangePicker({
  id,
  startDate,
  endDate,
  onChange,
  min,
  max,
  placeholder = "Chọn khoảng ngày...",
  disabled = false,
  clearable = true,
  align = "left",
  className = "",
  triggerClassName = "",
  "aria-label": ariaLabel,
}: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const initial = parseDateParts(startDate) ?? (() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  })();
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("days");
  const [yearPageStart, setYearPageStart] = useState(() => Math.floor(initial.year / 12) * 12);

  useEffect(() => {
    if (open) {
      setDraftStart(startDate);
      setDraftEnd(endDate);
      setHoverDate(null);
      setViewMode("days");
      setRangeError(
        startDate && endDate && startDate > endDate
          ? "Ngày bắt đầu không được lớn hơn ngày kết thúc."
          : null,
      );
      const p = parseDateParts(startDate);
      if (p) {
        setViewYear(p.year);
        setViewMonth(p.month);
        setYearPageStart(Math.floor(p.year / 12) * 12);
      }
    }
  }, [open, startDate, endDate]);

  usePopoverClose(open, () => setOpen(false), rootRef);

  const cells = useMemo(() => buildCalendarCells(viewYear, viewMonth), [viewYear, viewMonth]);
  const today = todayStr();

  const handleRangePrev = () => {
    if (viewMode === "days") {
      if (viewMonth === 0) {
        setViewMonth(11);
        setViewYear((y) => y - 1);
      } else {
        setViewMonth((m) => m - 1);
      }
    } else if (viewMode === "months") {
      setViewYear((y) => y - 1);
    } else {
      setYearPageStart((s) => s - 12);
    }
  };

  const handleRangeNext = () => {
    if (viewMode === "days") {
      if (viewMonth === 11) {
        setViewMonth(0);
        setViewYear((y) => y + 1);
      } else {
        setViewMonth((m) => m + 1);
      }
    } else if (viewMode === "months") {
      setViewYear((y) => y + 1);
    } else {
      setYearPageStart((s) => s + 12);
    }
  };

  const handleRangeHeaderClick = () => {
    if (viewMode === "days") {
      setViewMode("months");
    } else if (viewMode === "months") {
      setYearPageStart(Math.floor(viewYear / 12) * 12);
      setViewMode("years");
    }
  };

  const isSelectingEnd = Boolean(draftStart && !draftEnd);
  const hasInvalidPropRange = Boolean(startDate && endDate && startDate > endDate);

  // Dải ngày đang tô sáng (khi đang chọn ngày kết thúc, chỉ preview từ ngày bắt đầu trở về sau)
  const rangeStart = draftStart;
  const rangeEnd = draftEnd
    ? draftEnd >= draftStart
      ? draftEnd
      : ""
    : isSelectingEnd && hoverDate && hoverDate >= draftStart
      ? hoverDate
      : "";

  const handleDayClick = (d: string) => {
    if (!draftStart || (draftStart && draftEnd)) {
      setDraftStart(d);
      setDraftEnd("");
      setHoverDate(null);
      setRangeError(null);
      return;
    }
    if (d < draftStart) {
      setRangeError("Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");
      return;
    }
    setRangeError(null);
    setDraftEnd(d);
    onChange({ startDate: draftStart, endDate: d });
    setOpen(false);
  };

  const applyPreset = (s: string, e: string) => {
    if (s > e) {
      setRangeError("Ngày bắt đầu không được lớn hơn ngày kết thúc.");
      return;
    }
    setRangeError(null);
    onChange({ startDate: s, endDate: e });
    setOpen(false);
  };

  const display =
    startDate && endDate
      ? `${formatDateDisplay(startDate)} – ${formatDateDisplay(endDate)}`
      : startDate
        ? `${formatDateDisplay(startDate)} – ...`
        : endDate
          ? `... – ${formatDateDisplay(endDate)}`
          : "";

  return (
    <div ref={rootRef} className={`relative w-full sm:w-auto shrink-0 ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || "Chọn khoảng ngày"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`w-full sm:w-auto h-9 px-3 rounded-xl border bg-surface hover:bg-surface-soft text-xs font-medium flex items-center justify-between gap-2.5 whitespace-nowrap transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/25 disabled:opacity-60 disabled:cursor-not-allowed ${
          hasInvalidPropRange ? "border-danger ring-1 ring-danger/30" : "border-border"
        } ${
          display ? "text-foreground" : "text-muted"
        } ${triggerClassName}`}
      >
        <span className="flex items-center gap-2 whitespace-nowrap">
          <Calendar className="w-3.5 h-3.5 text-muted shrink-0" />
          <span className="tabular-nums">{display || placeholder}</span>
        </span>
        {clearable && (startDate || endDate) && !disabled && (
          <span
            role="button"
            tabIndex={-1}
            aria-label="Xoá khoảng ngày"
            onClick={(e) => {
              e.stopPropagation();
              onChange({ startDate: "", endDate: "" });
            }}
            className="p-0.5 rounded-full text-muted hover:text-foreground hover:bg-surface-soft"
          >
            <X className="w-3 h-3" />
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute top-full mt-1.5 z-50 rounded-2xl border border-border bg-surface shadow-modal p-3.5 w-[276px] select-none ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {/* Header tháng/năm */}
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={handleRangePrev}
              aria-label={viewMode === "days" ? "Tháng trước" : viewMode === "months" ? "Năm trước" : "12 năm trước"}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-soft transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            {viewMode === "years" ? (
              <span className="text-xs font-bold text-foreground tabular-nums">
                {yearPageStart} – {yearPageStart + 11}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleRangeHeaderClick}
                title={viewMode === "days" ? "Chọn tháng" : "Chọn năm"}
                className="px-2 py-1 rounded-lg text-xs font-bold text-foreground hover:bg-surface-soft hover:text-primary-dark transition-colors cursor-pointer"
              >
                {viewMode === "days" ? `Tháng ${viewMonth + 1}, ${viewYear}` : `${viewYear}`}
              </button>
            )}
            <button
              type="button"
              onClick={handleRangeNext}
              aria-label={viewMode === "days" ? "Tháng sau" : viewMode === "months" ? "Năm sau" : "12 năm sau"}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-foreground hover:bg-surface-soft transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {viewMode === "months" ? (
            <MonthPickerGrid
              viewYear={viewYear}
              viewMonth={viewMonth}
              min={isSelectingEnd ? draftStart : min}
              max={max}
              onSelectMonth={(m) => {
                setViewMonth(m);
                setViewMode("days");
              }}
            />
          ) : viewMode === "years" ? (
            <YearPickerGrid
              yearPageStart={yearPageStart}
              viewYear={viewYear}
              min={isSelectingEnd ? draftStart : min}
              max={max}
              onSelectYear={(y) => {
                setViewYear(y);
                setViewMode("months");
              }}
            />
          ) : (
            <>
              {/* Gợi ý bước chọn */}
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted text-center mb-2">
                {!isSelectingEnd ? (
                  <span>Chọn ngày bắt đầu</span>
                ) : (
                  <>
                    <span>Từ {formatDateDisplay(draftStart)} — chọn ngày kết thúc</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftStart("");
                        setDraftEnd("");
                        setHoverDate(null);
                        setRangeError(null);
                      }}
                      className="text-primary font-semibold hover:underline cursor-pointer shrink-0"
                    >
                      Chọn lại
                    </button>
                  </>
                )}
              </div>

              {rangeError && (
                <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-danger/10 text-danger text-[11px] font-medium text-center">
                  {rangeError}
                </div>
              )}

              {/* Thứ trong tuần */}
              <div className="grid grid-cols-7 mb-1">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="h-7 flex items-center justify-center text-[10px] font-bold text-muted">
                    {w}
                  </div>
                ))}
              </div>

              {/* Lưới ngày với dải tô sáng liên tục */}
              <div className="grid grid-cols-7 gap-y-0.5" onMouseLeave={() => setHoverDate(null)}>
                {cells.map((cell) => {
                  const isStart = Boolean(rangeStart && cell.dateStr === rangeStart);
                  const isEnd = Boolean(rangeEnd && cell.dateStr === rangeEnd);
                  const isSingle = isStart && (!rangeEnd || rangeStart === rangeEnd);
                  const isInRange = Boolean(rangeStart && rangeEnd && cell.dateStr > rangeStart && cell.dateStr < rangeEnd);
                  const isToday = cell.dateStr === today;
                  const isBeforeDraftStart = Boolean(isSelectingEnd && cell.dateStr < draftStart);
                  const isDisabled = Boolean((min && cell.dateStr < min) || (max && cell.dateStr > max) || isBeforeDraftStart);

                  let cellCls: string;
                  if (isDisabled) {
                    cellCls = "opacity-30 cursor-not-allowed text-muted rounded-lg";
                  } else if (isSingle) {
                    cellCls = "bg-primary text-white font-bold rounded-lg shadow-2xs cursor-pointer";
                  } else if (isStart) {
                    cellCls = "bg-primary text-white font-bold rounded-l-lg cursor-pointer";
                  } else if (isEnd) {
                    cellCls = "bg-primary text-white font-bold rounded-r-lg cursor-pointer";
                  } else if (isInRange) {
                    cellCls = "bg-primary-tint text-primary-dark font-semibold cursor-pointer";
                  } else if (isToday) {
                    cellCls = "ring-1 ring-inset ring-primary text-primary-dark font-bold rounded-lg hover:bg-primary-tint/50 cursor-pointer";
                  } else if (cell.inCurrentMonth) {
                    cellCls = "text-foreground font-medium rounded-lg hover:bg-primary-tint/50 cursor-pointer";
                  } else {
                    cellCls = "text-muted/60 rounded-lg hover:bg-surface-soft cursor-pointer";
                  }

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      disabled={isDisabled}
                      title={isBeforeDraftStart ? "Ngày kết thúc không được nhỏ hơn ngày bắt đầu" : undefined}
                      onMouseEnter={() => {
                        if (!isDisabled && isSelectingEnd) setHoverDate(cell.dateStr);
                      }}
                      onClick={() => handleDayClick(cell.dateStr)}
                      className={`h-8 w-full text-xs flex items-center justify-center transition-colors ${cellCls}`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Nút chọn nhanh + Xoá */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2.5 mt-2.5 border-t border-border/70">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyPreset(today, today)}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => applyPreset(shiftDays(6), today)}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                7 ngày
              </button>
              <button
                type="button"
                onClick={() => applyPreset(shiftDays(29), today)}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                30 ngày
              </button>
            </div>
            {clearable && (startDate || endDate || draftStart) && (
              <button
                type="button"
                onClick={() => {
                  setDraftStart("");
                  setDraftEnd("");
                  onChange({ startDate: "", endDate: "" });
                  setOpen(false);
                }}
                className="text-[11px] font-semibold text-muted hover:text-foreground cursor-pointer"
              >
                Xoá
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
