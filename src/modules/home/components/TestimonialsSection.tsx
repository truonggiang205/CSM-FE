import { Star, MessageSquareQuote } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { orderApi } from "../../../api/orderApi";
import { StoreReply } from "../../reviews/components/StoreReply";
import { UserAvatar } from "../../../components/ui/UserAvatar";

export function TestimonialsSection() {
  const { data: realReviews = [] } = useQuery({
    queryKey: ["public-order-reviews"],
    queryFn: orderApi.getPublicReviews,
  });

  // Chỉ hiện đánh giá thật của khách đã nhận hàng; chưa có đánh giá nào thì ẩn cả khối
  const displayReviews = realReviews.map((r) => ({
    id: r.id,
    name: r.customer_name,
    role: "Khách hàng đã mua hàng",
    rating: r.rating,
    comment: r.comment,
    reply: r.admin_reply,
    date: new Date(r.created_at).toLocaleDateString("vi-VN"),
    purchasedItem: r.purchased_item || "Đơn hàng CSM",
  }));

  if (displayReviews.length === 0) return null;

  return (
    <section className="py-14 sm:py-18 bg-background border-b border-border/80">
      <div className="container mx-auto px-4 md:px-6">
        <div className="text-center max-w-xl mx-auto space-y-2 mb-10">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-dark uppercase tracking-wider bg-accent-tint px-3 py-1 rounded-full border border-accent/20 shadow-xs">
            <MessageSquareQuote className="w-3.5 h-3.5" />
            <span>Trải nghiệm khách hàng</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            Khách Hàng Nói Gì Về CSM Store?
          </h2>
          <p className="text-xs sm:text-sm text-muted">
            Đánh giá thật từ khách hàng sau khi nhận đơn tại chuỗi cửa hàng tiện lợi CSM.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {displayReviews.map((item) => (
            <div
              key={item.id}
              className="p-6 rounded-3xl bg-surface border border-border/80 shadow-card hover:shadow-card-hover transition-all duration-200 flex flex-col justify-between space-y-4"
            >
              {/* Stars & Quote */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1 text-amber-400">
                    {Array.from({ length: item.rating }).map((_, i) => (
                      <Star key={i} className="w-4 h-4 fill-current text-amber-400" />
                    ))}
                  </div>
                  <span className="text-[11px] text-muted">{item.date}</span>
                </div>
                <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed italic">
                  &ldquo;{item.comment}&rdquo;
                </p>
                <StoreReply text={item.reply} />
              </div>

              {/* User profile & Item */}
              <div className="pt-3 border-t border-border/60 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <UserAvatar name={item.name} className="w-10 h-10 rounded-full text-xs" />
                  <div>
                    <h4 className="text-xs font-bold text-foreground">{item.name}</h4>
                    <p className="text-[10px] text-muted">{item.role}</p>
                  </div>
                </div>
                <span className="text-[10px] font-semibold text-primary-dark bg-primary-tint/60 px-2 py-0.5 rounded-full border border-primary/15 max-w-[110px] truncate">
                  {item.purchasedItem}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
