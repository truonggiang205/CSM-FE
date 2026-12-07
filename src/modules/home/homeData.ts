export interface HeroBannerItem {
  id: string;
  badge: string;
  title: string;
  highlight: string;
  description: string;
  ctaText: string;
  ctaLink: string;
  image: string;
  bgGradient: string;
  tagColor: string;
}

export const HERO_BANNER_PRESETS: HeroBannerItem[] = [
  {
    id: "b1",
    badge: "🔥 FLASH SALE ĐỒNG GIÁ",
    title: "Giờ Vàng Tiện Lợi",
    highlight: "Đồng Giá Từ 15.000₫",
    description: "Thưởng thức các món ăn vặt, mì ly và nước giải khát mát lạnh với mức giá ưu đãi nhất khung giờ trưa và tối.",
    ctaText: "Săn deal ngay",
    ctaLink: "/deals",
    image: "https://images.unsplash.com/photo-1566478989037-eec170784d0b?auto=format&fit=crop&w=700&q=80",
    bgGradient: "from-primary-tint/70 via-surface to-pastel-peach/40",
    tagColor: "bg-danger-pastel text-danger-dark border-danger/30",
  },
  {
    id: "b2",
    badge: "🍱 COMBO TIẾT KIỆM",
    title: "Bữa Trưa Nhanh Gọn",
    highlight: "Tiết Kiệm Đến 25%",
    description: "Bánh mì tươi kẹp thịt + Trà sữa trân châu hoặc Cà phê sữa đá. Nạp năng lượng tức thì trong vòng 5 phút.",
    ctaText: "Xem combo",
    ctaLink: "/deals?tab=combo",
    image: "https://images.unsplash.com/photo-1509722747041-616f39b57569?auto=format&fit=crop&w=700&q=80",
    bgGradient: "from-pastel-peach/70 via-surface to-pastel-butter/50",
    tagColor: "bg-accent-tint text-accent-dark border-accent/30",
  },
  {
    id: "b3",
    badge: "🧃 ĐỒ UỐNG TƯƠI MÁT",
    title: "Trà Trái Cây & Trà Sữa",
    highlight: "Mua 2 Tặng 1 Mỗi Ngày",
    description: "Hương vị trà thanh mát, trân châu dai giòn được pha chế chuẩn vị cửa hàng tiện lợi Nhật - Hàn.",
    ctaText: "Đặt đồ uống",
    ctaLink: "/products?category=Đồ uống",
    image: "https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=700&q=80",
    bgGradient: "from-pastel-sky/70 via-surface to-pastel-mint/50",
    tagColor: "bg-info-pastel text-info-dark border-info/30",
  },
  {
    id: "b4",
    badge: "⚡ GIAO SIÊU TỐC 30P",
    title: "Cần Gì Có Đó Ngay",
    highlight: "Freeship Đơn Từ 100k",
    description: "Đóng gói kỹ lưỡng và giao đến tận bàn làm việc hoặc trước cửa nhà bạn từ chi nhánh CSM gần nhất.",
    ctaText: "Khám phá ngay",
    ctaLink: "/explore",
    image: "https://images.unsplash.com/photo-1607344645866-009c320c5ab8?auto=format&fit=crop&w=700&q=80",
    bgGradient: "from-pastel-lavender/70 via-surface to-primary-tint/50",
    tagColor: "bg-pastel-mint text-primary-dark border-primary/30",
  },
];

export interface WhyChooseItem {
  id: string;
  iconName: string;
  title: string;
  description: string;
  badge: string;
}

export const WHY_CHOOSE_US: WhyChooseItem[] = [
  {
    id: "w1",
    iconName: "Truck",
    title: "Giao Nhanh Trong 30 Phút",
    description: "Đơn hàng được điều phối đến chi nhánh gần bạn nhất để đóng gói và giao tức thì.",
    badge: "Siêu tốc",
  },
  {
    id: "w2",
    iconName: "ShieldCheck",
    title: "100% Nguồn Gốc Sạch",
    description: "Kiểm tra hạn sử dụng và tiêu chuẩn an toàn thực phẩm mỗi sáng trước khi lên kệ.",
    badge: "An tâm",
  },
  {
    id: "w3",
    iconName: "Store",
    title: "Mạng Lưới Rộng Khắp",
    description: "Chuỗi cửa hàng phủ rộng các quận trung tâm, dễ dàng ghé mua hoặc nhận tại quầy.",
    badge: "Tiện lợi",
  },
  {
    id: "w4",
    iconName: "Clock",
    title: "Phục Vụ 24/7 Không Nghỉ",
    description: "Dù nửa đêm hay sáng sớm, CSM luôn sẵn sàng đồ ăn nóng và nước uống phục vụ bạn.",
    badge: "24/7",
  },
];

export interface SpinPrize {
  id: string;
  label: string;
  subLabel: string;
  icon: string;
  weight: number;
  color: string;
  textColor: string;
  accentBg: string;
  isWinning: boolean;
  code?: string;
}

export const SPIN_PRIZES: SpinPrize[] = [
  {
    id: "prize-10k",
    label: "Voucher 10K",
    subLabel: "Đơn từ 50.000₫",
    icon: "🎟️",
    weight: 25,
    color: "#E8F5E9",
    textColor: "#2E7D32",
    accentBg: "bg-emerald-500",
    isWinning: true,
    code: "CSM10K",
  },
  {
    id: "prize-topping",
    label: "Free Topping",
    subLabel: "Thêm trân châu/thạch",
    icon: "🧋",
    weight: 25,
    color: "#FFF3E0",
    textColor: "#E65100",
    accentBg: "bg-amber-500",
    isWinning: true,
    code: "TOPPINGFREE",
  },
  {
    id: "prize-drink15",
    label: "Giảm 15% Nước",
    subLabel: "Áp dụng cho đồ uống",
    icon: "🥤",
    weight: 20,
    color: "#E3F2FD",
    textColor: "#1565C0",
    accentBg: "bg-sky-500",
    isWinning: true,
    code: "DRINK15",
  },
  {
    id: "prize-freeship",
    label: "Freeship Đơn",
    subLabel: "Đơn từ 99.000₫",
    icon: "🚚",
    weight: 15,
    color: "#F3E5F5",
    textColor: "#6A1B9A",
    accentBg: "bg-purple-500",
    isWinning: true,
    code: "FREESHIP99",
  },
  {
    id: "prize-luck",
    label: "Chúc May Mắn",
    subLabel: "Hẹn gặp lại ngày mai",
    icon: "🍀",
    weight: 10,
    color: "#FFFDE7",
    textColor: "#F57F17",
    accentBg: "bg-yellow-500",
    isWinning: false,
  },
  {
    id: "prize-20k",
    label: "Voucher 20K",
    subLabel: "Giải đặc biệt hôm nay",
    icon: "🎁",
    weight: 5,
    color: "#FFEBEE",
    textColor: "#C62828",
    accentBg: "bg-rose-500",
    isWinning: true,
    code: "CSM20KSPECIAL",
  },
];
