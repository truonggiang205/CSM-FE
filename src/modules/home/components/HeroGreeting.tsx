import { useState, useEffect, useMemo } from "react";
import { motion, useMotionValue, useTransform, useSpring, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import { Sparkles, ArrowRight, Clock, MapPin } from "lucide-react";
import { Button } from "../../../components/ui/Button";
import { useBranchStore } from "../../../store/useBranchStore";
import { ProductImage } from "../../../components/ui/ProductImage";
import { GreetingSlot } from "../../../api/storefrontApi";
import { Product } from "../../../types/product";
import { GreetingContent, getGreetingSlotKey, resolveGreeting } from "../heroGreeting";
import {
  MOTION_DURATION,
  MOTION_EASE,
  fadeUpVariants,
  staggerContainerVariants,
  getReducedMotionVariants,
} from "../../../lib/motion";

// 4 Góc chuẩn quanh tâm không bao giờ chồng chéo nhau
const CORNER_POSITIONS = [
  "top-1 sm:top-2 left-0 sm:left-1",        // 0: Trên - Trái
  "top-1 sm:top-2 right-0 sm:right-1",      // 1: Trên - Phải
  "bottom-1 sm:bottom-2 left-0 sm:left-1",    // 2: Dưới - Trái
  "bottom-1 sm:bottom-2 right-0 sm:right-1",  // 3: Dưới - Phải
];

// Độ lệch parallax của từng góc (3 = xa nhất) để các thẻ không trôi đều nhau
const CORNER_LAYERS = [3, 2, 1, 2];

interface HeroGreetingProps {
  products: Product[];
  /** Nội dung Admin/Quản lý đã cấu hình; null = mặc định. */
  greeting?: GreetingSlot[] | null;
  /** Đang tải cấu hình: giữ chỗ, chưa hiện chữ để không nháy từ mặc định sang nội dung đã chỉnh. */
  isLoading?: boolean;
}

export function HeroGreeting({ products, greeting, isLoading = false }: HeroGreetingProps) {
  const { selectedBranch } = useBranchStore();

  // Cập nhật giờ mỗi phút
  const [currentHour, setCurrentHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const timer = setInterval(() => setCurrentHour(new Date().getHours()), 60000);
    return () => clearInterval(timer);
  }, []);

  const slotKey = getGreetingSlotKey(currentHour);
  const content = useMemo(
    () => resolveGreeting(slotKey, greeting?.find((s) => s.key === slotKey), products),
    [slotKey, greeting, products]
  );

  return (
    <div className={isLoading ? "invisible" : undefined} data-testid="hero-greeting">
      <HeroGreetingView content={content} branchName={selectedBranch?.name} />
    </div>
  );
}

/** Phần hiển thị thuần của banner chào, dùng chung cho trang chủ và khung xem trước trong trang quản trị. */
export function HeroGreetingView({ content, branchName }: { content: GreetingContent; branchName?: string }) {
  const shouldReduceMotion = useReducedMotion();

  // Kiểm tra thiết bị cảm ứng để tắt Parallax (hover: none)
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined") {
      const media = window.matchMedia("(hover: none)");
      setIsTouchDevice(media.matches);
      const listener = (e: MediaQueryListEvent) => setIsTouchDevice(e.matches);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    }
  }, []);

  // Chuột Parallax với useMotionValue và useTransform
  const mouseNormX = useMotionValue(0);
  const mouseNormY = useMotionValue(0);

  const springConfig = { damping: 25, stiffness: 220 };
  const smoothX = useSpring(mouseNormX, springConfig);
  const smoothY = useSpring(mouseNormY, springConfig);

  // 3 tầng độ lệch nhẹ: Layer 1 (2px), Layer 2 (5px), Layer 3 (8px)
  const moveX1 = useTransform(smoothX, [-1, 1], [-2, 2]);
  const moveY1 = useTransform(smoothY, [-1, 1], [-2, 2]);

  const moveX2 = useTransform(smoothX, [-1, 1], [-5, 5]);
  const moveY2 = useTransform(smoothY, [-1, 1], [-5, 5]);

  const moveX3 = useTransform(smoothX, [-1, 1], [-8, 8]);
  const moveY3 = useTransform(smoothY, [-1, 1], [-8, 8]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const isMobileWidth = typeof window !== "undefined" && window.innerWidth <= 768;
    if (shouldReduceMotion || isTouchDevice || isMobileWidth) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left - rect.width / 2) / (rect.width / 2);
    const y = (e.clientY - rect.top - rect.height / 2) / (rect.height / 2);
    mouseNormX.set(Math.max(-1, Math.min(1, x)));
    mouseNormY.set(Math.max(-1, Math.min(1, y)));
  };

  const handleMouseLeave = () => {
    mouseNormX.set(0);
    mouseNormY.set(0);
  };

  const containerVariants = getReducedMotionVariants(staggerContainerVariants, shouldReduceMotion);
  const itemVariants = getReducedMotionVariants(fadeUpVariants, shouldReduceMotion);

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative w-full rounded-3xl bg-gradient-to-br ${content.gradient} border border-border/70 overflow-hidden shadow-card transition-colors duration-500`}
    >
      {/* Background radial glow */}
      <div className="absolute inset-0 pointer-events-none opacity-40 bg-[radial-gradient(circle_at_30%_30%,rgba(78,159,118,0.15),transparent_60%)]" />

      <div className="container mx-auto px-4 sm:px-6 py-5 sm:py-6 lg:py-6 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-center">
          {/* Cột trái: Thông điệp chào hỏi & Nút bấm (Left Col) */}
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="space-y-3 text-left"
          >
            {/* Time Slot Badge & Branch Info */}
            <motion.div variants={itemVariants} className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border shadow-2xs ${content.accentColor}`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{content.badge}</span>
              </span>

              {branchName && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-surface/90 text-muted border border-border shadow-2xs">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  <span>{branchName}</span>
                </span>
              )}
            </motion.div>

            {/* Tiêu đề & Câu phụ */}
            <motion.div variants={itemVariants} className="space-y-1.5 sm:space-y-2">
              <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-[2.5rem] font-black text-foreground tracking-tight leading-tight">
                {content.title}
              </h1>
              <p className="text-xs sm:text-sm text-muted leading-relaxed max-w-lg">
                {content.subtitle}
              </p>
            </motion.div>

            {/* Các nút Call-To-Action */}
            <motion.div variants={itemVariants} className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                asChild
                size="lg"
                className="rounded-2xl h-10 sm:h-11 px-5 sm:px-6 font-bold text-xs sm:text-sm shadow-sm gap-2"
              >
                <Link to={content.ctaLink}>
                  <span>{content.ctaText}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </Button>

              <Button
                asChild
                variant="outline"
                size="lg"
                className="rounded-2xl h-10 sm:h-11 px-4 sm:px-5 font-semibold text-xs sm:text-sm bg-surface/80 hover:bg-surface border-border text-foreground"
              >
                <Link to="/products">Xem tất cả món</Link>
              </Button>
            </motion.div>

            {/* Điểm nhấn dịch vụ nhanh */}
            <motion.div
              variants={itemVariants}
              className="flex items-center gap-3 sm:gap-4 pt-1.5 text-[11px] sm:text-xs text-muted font-medium"
            >
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                <span>Giao nhanh 30 phút</span>
              </div>
              <span className="w-1 h-1 rounded-full bg-border" />
              <div>Sẵn sàng 24/7</div>
              <span className="w-1 h-1 rounded-full bg-border" />
              <div>Chuẩn tươi ngon</div>
            </motion.div>
          </motion.div>

          {/* Cột phải: Sân khấu sản phẩm độc lập (Stage 4 góc + Tâm) */}
          <div className="flex justify-center items-center w-full">
            <div className="relative w-full max-w-[340px] sm:max-w-[420px] lg:max-w-[480px] h-[260px] sm:h-[280px] lg:h-[290px] mx-auto overflow-visible select-none">
              {/* Vòng tròn trung tâm z-0 bọc trong div tĩnh chống xung đột Framer Motion transform */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-0 pointer-events-none">
                <motion.div
                  initial={shouldReduceMotion ? { scale: 1, opacity: 1 } : { scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: MOTION_DURATION.emphasis, ease: MOTION_EASE }}
                  className="w-28 h-28 sm:w-32 sm:h-32 lg:w-[140px] lg:h-[140px] rounded-full bg-surface/90 backdrop-blur-md border border-border shadow-card flex items-center justify-center"
                >
                  <div className="w-20 h-20 sm:w-24 sm:h-24 lg:w-28 lg:h-28 rounded-full bg-gradient-to-br from-primary-tint/70 to-surface-soft border border-primary/20 flex flex-col items-center justify-center text-center p-2">
                    <span className="text-2xl sm:text-3xl animate-bounce">🛒</span>
                    <span className="text-[10px] sm:text-[11px] font-extrabold text-primary-dark mt-0.5">CSM Store</span>
                    <span className="text-[8px] sm:text-[9px] text-muted font-medium">24/7 Tiện Lợi</span>
                  </div>
                </motion.div>
              </div>

              {/* Tối đa 4 thẻ sản phẩm thật tại 4 góc riêng biệt (z-10, không chạm nhau) */}
              {content.cards.map(({ product, tag }, idx) => {
                const layer = CORNER_LAYERS[idx];
                const layerTransformX = layer === 3 ? moveX3 : layer === 2 ? moveX2 : moveX1;
                const layerTransformY = layer === 3 ? moveY3 : layer === 2 ? moveY2 : moveY1;
                const isStatic = shouldReduceMotion || isTouchDevice;

                return (
                  <div key={product.id} className={`absolute z-10 ${CORNER_POSITIONS[idx]}`}>
                    <Link to={`/products/${product.id}`} className="block" data-testid="hero-greeting-card">
                      <motion.div
                        style={isStatic ? undefined : { x: layerTransformX, y: layerTransformY }}
                        animate={isStatic ? {} : { y: idx % 2 === 0 ? [-2, 2, -2] : [2, -2, 2] }}
                        transition={{ repeat: Infinity, duration: 3.2 + idx * 0.4, ease: "easeInOut" }}
                        className="w-[155px] sm:w-[190px] lg:w-[205px] p-2 sm:p-2.5 rounded-2xl bg-surface/95 backdrop-blur-md border border-border/80 shadow-card hover:shadow-card-hover hover:border-primary/40 transition-all duration-200 flex items-center gap-2 sm:gap-2.5 cursor-pointer group"
                      >
                        <div className="w-8 h-8 sm:w-11 sm:h-11 shrink-0 rounded-xl overflow-hidden bg-primary-tint/70 border border-primary/25 group-hover:scale-105 transition-transform">
                          <ProductImage
                            src={product.images[0]}
                            alt={product.name}
                            productName={product.name}
                            loading="eager"
                            width={44}
                            height={44}
                          />
                        </div>

                        <div className="min-w-0 flex-1 text-left">
                          <h4
                            className="text-[11px] sm:text-xs font-bold text-foreground group-hover:text-primary transition-colors truncate"
                            title={product.name}
                          >
                            {product.name}
                          </h4>
                          <div className="flex items-center justify-between gap-1 mt-0.5">
                            <span className="text-[10px] sm:text-[11px] font-black text-primary-dark shrink-0">
                              {Number(product.discountPrice || product.price).toLocaleString("vi-VN")}₫
                            </span>
                            {tag && (
                              <span className="text-[8px] sm:text-[9px] font-extrabold px-1 sm:px-1.5 rounded bg-accent-tint text-accent-dark truncate">
                                {tag}
                              </span>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
