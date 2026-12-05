import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface ExpandableTextProps {
  text: string;
  /** Số dòng tối đa trước khi hiện nút "Xem thêm" (mặc định 3 dòng) */
  maxLines?: 2 | 3 | 4;
  /** Giữ lại để tương thích ngược */
  maxChars?: number;
  className?: string;
}

const LINE_CLAMP_CLASS: Record<2 | 3 | 4, string> = {
  2: "line-clamp-2",
  3: "line-clamp-3",
  4: "line-clamp-4",
};

/**
 * Hiển thị văn bản dài an toàn: tự xuống dòng kể cả với chuỗi liền không có khoảng trắng.
 * Chỉ khi nội dung thực tế vượt quá `maxLines` (mặc định 3 dòng) mới rút gọn bằng "..." và hiện nút "Xem thêm" / "Thu gọn".
 */
export function ExpandableText({
  text,
  maxLines = 3,
  className = "",
}: ExpandableTextProps) {
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const textRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    setExpanded(false);
  }, [text]);

  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el || expanded) return;

    const checkOverflow = () => {
      setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
    };

    checkOverflow();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(checkOverflow);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, maxLines, expanded]);

  if (!text) return null;

  return (
    <span className="block min-w-0">
      <span
        ref={textRef}
        className={`block break-words [overflow-wrap:anywhere] whitespace-pre-line ${
          !expanded ? LINE_CLAMP_CLASS[maxLines] : ""
        } ${className}`}
      >
        {text}
      </span>
      {(isOverflowing || expanded) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          className="mt-1 inline-block text-xs font-semibold text-primary-dark underline underline-offset-2 hover:text-primary transition-colors cursor-pointer"
        >
          {expanded ? "Thu gọn" : "Xem thêm"}
        </button>
      )}
    </span>
  );
}
