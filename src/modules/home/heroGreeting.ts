import { GreetingSlot, GreetingSlotKey } from "../../api/storefrontApi";
import { Product } from "../../types/product";

interface SlotPreset {
  label: string;
  hours: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaLink: string;
  gradient: string;
  accentColor: string;
  /** Gợi ý để tự tìm sản phẩm thật trong kho khi Admin chưa chọn món. */
  suggestions: { keyword: string; tag: string }[];
}

/** Nội dung mặc định của từng khung giờ, dùng cho các ô Admin/Quản lý để trống. */
export const GREETING_PRESETS: Record<GreetingSlotKey, SlotPreset> = {
  MORNING: {
    label: "Buổi sáng",
    hours: "6h - 10h",
    badge: "☀️ Năng Lượng Đầu Ngày",
    title: "Chào Buổi Sáng Sảng Khoái",
    subtitle: "Bắt đầu ngày mới cùng Cà phê pha phin thơm lừng & Bánh mì kẹp nóng giòn chuẩn vị.",
    ctaText: "Khám phá bữa sáng",
    ctaLink: "/products?q=cà phê",
    gradient: "from-amber-500/10 via-surface to-pastel-peach/30",
    accentColor: "text-amber-700 bg-amber-100/70 border-amber-300/40",
    suggestions: [
      { keyword: "cà phê sữa", tag: "Đậm vị" },
      { keyword: "bánh bao", tag: "Nóng sốt" },
      { keyword: "sữa tươi", tag: "Bổ dưỡng" },
      { keyword: "cơm nắm", tag: "Tiện lợi" },
    ],
  },
  NOON: {
    label: "Buổi trưa",
    hours: "10h - 14h",
    badge: "🍱 Tiếp Sức Bữa Trưa",
    title: "Bữa Trưa Nóng Hổi, Nhanh Gọn",
    subtitle: "Cơm nóng, mì trộn cay giòn & thức uống mát lạnh sẵn sàng nạp năng lượng tiếp sức ngày dài.",
    ctaText: "Khám phá combo trưa",
    ctaLink: "/products?q=mì",
    gradient: "from-orange-500/10 via-surface to-pastel-butter/40",
    accentColor: "text-orange-700 bg-orange-100/70 border-orange-300/40",
    suggestions: [
      { keyword: "mì trộn", tag: "Đậm đà" },
      { keyword: "bánh bao", tag: "Nóng sốt" },
      { keyword: "cơm nắm", tag: "Gọn gàng" },
      { keyword: "trà đào", tag: "Thanh mát" },
    ],
  },
  AFTERNOON: {
    label: "Xế chiều",
    hours: "14h - 18h",
    badge: "🧋 Nạp Năng Lượng Xế",
    title: "Giờ Xế Chiều Ngọt Ngào",
    subtitle: "Đổi gió giờ giải lao cùng Trà sữa trân châu hoàng kim & Snack khoai tây giòn rụm.",
    ctaText: "Chọn món xế chiều",
    ctaLink: "/products?q=trà sữa",
    gradient: "from-emerald-500/10 via-surface to-pastel-sky/30",
    accentColor: "text-primary-dark bg-primary-tint/70 border-primary/30",
    suggestions: [
      { keyword: "trà sữa", tag: "Mát lạnh" },
      { keyword: "snack khoai tây", tag: "Giòn tan" },
      { keyword: "bánh quy", tag: "Ngọt dịu" },
      { keyword: "trà đào", tag: "Tươi ngon" },
    ],
  },
  NIGHT: {
    label: "Tối & đêm",
    hours: "18h - 6h",
    badge: "🌙 Mở Cửa 24/7",
    title: "Đêm Muộn Vẫn Luôn Phục Vụ",
    subtitle: "Cú đêm không lo đói! Mì ly nóng hổi, snack ăn vặt & nước giải khát ướp lạnh phục vụ xuyên đêm.",
    ctaText: "Ăn khuya tiện lợi",
    ctaLink: "/products?filter=late-night",
    gradient: "from-indigo-500/10 via-surface to-pastel-lavender/40",
    accentColor: "text-indigo-700 bg-indigo-100/70 border-indigo-300/40",
    suggestions: [
      { keyword: "mì ly", tag: "Nóng hổi" },
      { keyword: "xúc xích", tag: "Tiện lợi" },
      { keyword: "nước tăng lực", tag: "Tỉnh táo" },
      { keyword: "snack", tag: "Ăn vặt" },
    ],
  },
};

export const GREETING_SLOT_KEYS = Object.keys(GREETING_PRESETS) as GreetingSlotKey[];
export const GREETING_MAX_ITEMS = 4;

export function getGreetingSlotKey(hour: number): GreetingSlotKey {
  if (hour >= 6 && hour < 10) return "MORNING";
  if (hour >= 10 && hour < 14) return "NOON";
  if (hour >= 14 && hour < 18) return "AFTERNOON";
  return "NIGHT";
}

export interface GreetingCard {
  product: Product;
  tag: string | null;
}

export interface GreetingContent {
  badge: string;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaLink: string;
  gradient: string;
  accentColor: string;
  cards: GreetingCard[];
}

const NON_FOOD_CATEGORY = /đồ dùng|tiện ích|cá nhân/;

/** Tự chọn sản phẩm thật theo gợi ý của khung giờ; thiếu thì lấp bằng món ăn/uống khác (không gắn nhãn). */
function autoPickCards(key: GreetingSlotKey, products: Product[]): GreetingCard[] {
  const food = products.filter((p) => !NON_FOOD_CATEGORY.test((p.category?.name || "").toLowerCase()));
  const used = new Set<string>();
  const cards: GreetingCard[] = [];
  const add = (product: Product, tag: string | null) => {
    used.add(product.id);
    cards.push({ product, tag });
  };

  for (const { keyword, tag } of GREETING_PRESETS[key].suggestions) {
    const match = food.find((p) => !used.has(p.id) && p.name.toLowerCase().includes(keyword));
    if (match) add(match, tag);
  }
  for (const product of food) {
    if (cards.length >= GREETING_MAX_ITEMS) break;
    if (!used.has(product.id)) add(product, null);
  }
  return cards;
}

/** Ghép nội dung Admin đã lưu với mặc định; sản phẩm đã xóa / tạm ngưng tự được bỏ qua. */
export function resolveGreeting(
  key: GreetingSlotKey,
  slot: GreetingSlot | null | undefined,
  products: Product[]
): GreetingContent {
  const preset = GREETING_PRESETS[key];
  const chosen = (slot?.items || []).flatMap((item) => {
    const product = products.find((p) => p.id === item.product_id);
    return product && product.isActive !== false ? [{ product, tag: item.tag?.trim() || null }] : [];
  });
  return {
    badge: slot?.badge?.trim() || preset.badge,
    title: slot?.title?.trim() || preset.title,
    subtitle: slot?.subtitle?.trim() || preset.subtitle,
    ctaText: slot?.cta_text?.trim() || preset.ctaText,
    ctaLink: slot?.cta_link?.trim() || preset.ctaLink,
    gradient: preset.gradient,
    accentColor: preset.accentColor,
    cards: chosen.length > 0 ? chosen.slice(0, GREETING_MAX_ITEMS) : autoPickCards(key, products),
  };
}
