import { useQuery } from "@tanstack/react-query";
import { reviewApi, type ProductRating } from "../api/reviewApi";

const toMap = (ratings: ProductRating[]) => new Map(ratings.map((r) => [r.productId, r]));

/** Điểm đánh giá thật của một sản phẩm; undefined khi chưa có đánh giá. Mọi thẻ sản phẩm dùng chung một lần gọi API. */
export function useProductRating(productId?: string): ProductRating | undefined {
  const { data } = useQuery({
    queryKey: ["product-ratings"],
    queryFn: reviewApi.getRatings,
    staleTime: 60_000,
    select: toMap,
  });
  return productId ? data?.get(String(productId)) : undefined;
}
