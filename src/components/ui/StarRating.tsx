import { Star } from "lucide-react";
import { cn } from "../../lib/utils";

const STARS = [1, 2, 3, 4, 5];

/** Dãy 5 sao chỉ để xem. */
export function Stars({ value, className = "w-4 h-4" }: { value: number; className?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${value} trên 5 sao`}>
      {STARS.map((star) => (
        <Star
          key={star}
          aria-hidden="true"
          className={cn(className, star <= Math.round(value) ? "text-amber-400 fill-amber-400" : "text-border")}
        />
      ))}
    </span>
  );
}

/** Dãy 5 sao để khách chấm điểm. */
export function StarInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="flex items-center gap-1" role="radiogroup" aria-label="Số sao">
      {STARS.map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={star === value}
          aria-label={`${star} sao`}
          onClick={() => onChange(star)}
          className="p-1 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Star className={cn("w-6 h-6", star <= value ? "text-amber-400 fill-amber-400" : "text-border")} />
        </button>
      ))}
    </div>
  );
}
