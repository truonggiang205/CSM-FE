/** Bỏ dấu và viết thường để tìm kiếm tiếng Việt không phân biệt dấu. */
export function normalizeVietnamese(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}
