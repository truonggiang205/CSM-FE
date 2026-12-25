import { Store } from "lucide-react";

/** Câu trả lời của cửa hàng dưới một đánh giá. */
export function StoreReply({ text }: { text?: string | null }) {
  if (!text) return null;
  return (
    <div className="rounded-xl bg-primary-tint/50 border border-primary/15 px-3 py-2 text-xs sm:text-sm">
      <p className="font-bold text-primary-dark flex items-center gap-1.5">
        <Store className="w-3.5 h-3.5" aria-hidden="true" />
        CSM Store trả lời
      </p>
      <p className="text-foreground mt-0.5 whitespace-pre-line break-words">{text}</p>
    </div>
  );
}
