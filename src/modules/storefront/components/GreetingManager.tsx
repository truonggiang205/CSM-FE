import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Package, Plus, RotateCcw, Save, Search, X } from "lucide-react";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { ProductImage } from "../../../components/ui/ProductImage";
import { useConfirmDialog } from "../../../components/ui/useConfirmDialog";
import { productApi } from "../../../api/productApi";
import { GreetingConfig, GreetingSlot, GreetingSlotKey, storefrontApi } from "../../../api/storefrontApi";
import { useAuthStore } from "../../../store/useAuthStore";
import { Product } from "../../../types/product";
import { HeroGreetingView } from "../../home/components/HeroGreeting";
import {
  GREETING_MAX_ITEMS,
  GREETING_PRESETS,
  GREETING_SLOT_KEYS,
  getGreetingSlotKey,
  resolveGreeting,
} from "../../home/heroGreeting";
import { getErrorMessage } from "../utils";

interface GreetingManagerProps {
  scope: string;
  isGlobalScope: boolean;
  onNotify: (msg: string) => void;
}

type TextField = "badge" | "title" | "subtitle" | "cta_text" | "cta_link";
type Draft = Record<GreetingSlotKey, GreetingSlot>;

const PRESET_FIELD = {
  badge: "badge",
  title: "title",
  subtitle: "subtitle",
  cta_text: "ctaText",
  cta_link: "ctaLink",
} as const;

const TEXT_FIELDS: { field: TextField; label: string; max: number; wide?: boolean }[] = [
  { field: "title", label: "Tiêu đề", max: 80 },
  { field: "badge", label: "Nhãn nhỏ phía trên tiêu đề", max: 60 },
  { field: "subtitle", label: "Mô tả", max: 200, wide: true },
  { field: "cta_text", label: "Chữ trên nút", max: 40 },
  { field: "cta_link", label: "Nút mở trang nào", max: 500 },
];

/** Điền sẵn chữ đang hiển thị vào form để Admin sửa trực tiếp thay vì gõ lại từ đầu. */
function toDraft(slots: GreetingSlot[] | null): Draft {
  const draft = {} as Draft;
  for (const key of GREETING_SLOT_KEYS) {
    const saved = slots?.find((s) => s.key === key);
    const preset = GREETING_PRESETS[key];
    draft[key] = {
      key,
      badge: saved?.badge || preset.badge,
      title: saved?.title || preset.title,
      subtitle: saved?.subtitle || preset.subtitle,
      cta_text: saved?.cta_text || preset.ctaText,
      cta_link: saved?.cta_link || preset.ctaLink,
      items: saved?.items || [],
    };
  }
  return draft;
}

/** Chữ giống mặc định được lưu là null để sau này đổi mặc định thì banner đổi theo. */
function toPayload(draft: Draft, products: Product[]): GreetingSlot[] {
  const existing = new Set(products.map((p) => p.id));
  return GREETING_SLOT_KEYS.map((key) => {
    const slot = draft[key];
    const text = (field: TextField) => {
      const value = slot[field]?.trim() || null;
      return value === GREETING_PRESETS[key][PRESET_FIELD[field]] ? null : value;
    };
    return {
      key,
      badge: text("badge"),
      title: text("title"),
      subtitle: text("subtitle"),
      cta_text: text("cta_text"),
      cta_link: text("cta_link"),
      items: slot.items
        .filter((i) => existing.has(i.product_id))
        .map((i) => ({ product_id: i.product_id, tag: i.tag?.trim() || null })),
    };
  });
}

const formatPrice = (p: Product) => `${Number(p.discountPrice || p.price).toLocaleString("vi-VN")}₫`;

export function GreetingManager({ scope, isGlobalScope, onNotify }: GreetingManagerProps) {
  const [confirm, confirmDialog] = useConfirmDialog();
  const isAdmin = useAuthStore((s) => s.user?.role === "ADMIN");
  const [activeKey, setActiveKey] = useState<GreetingSlotKey>(() => getGreetingSlotKey(new Date().getHours()));
  const [config, setConfig] = useState<GreetingConfig | null>(null);
  const [draft, setDraft] = useState<Draft>(() => toDraft(null));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const { data: products = [], isSuccess: productsReady } = useQuery({
    queryKey: ["products", "greeting-admin", isAdmin],
    queryFn: () => productApi.getProducts({ includeInactive: isAdmin }),
    staleTime: 60_000,
  });

  const applyConfig = (next: GreetingConfig) => {
    setConfig(next);
    setDraft(toDraft(next.slots ?? next.inherited_slots));
    setDirty(false);
  };

  const fetchGreeting = useCallback(async () => {
    setError(null);
    try {
      applyConfig(await storefrontApi.getGreeting(scope));
    } catch (err) {
      setError(getErrorMessage(err, "Không tải được banner chào"));
    }
  }, [scope]);

  useEffect(() => {
    fetchGreeting();
  }, [fetchGreeting]);

  const slot = draft[activeKey];
  const preset = GREETING_PRESETS[activeKey];
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const content = useMemo(
    () => resolveGreeting(activeKey, slot, products.filter((p) => p.isActive !== false)),
    [activeKey, slot, products]
  );

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => p.isActive !== false && !slot.items.some((i) => i.product_id === p.id))
      .filter((p) => p.name.toLowerCase().includes(q) || (p.sku || "").toLowerCase().includes(q))
      .slice(0, 8);
  }, [search, products, slot.items]);

  const updateSlot = (patch: Partial<GreetingSlot>) => {
    setDraft((d) => ({ ...d, [activeKey]: { ...d[activeKey], ...patch } }));
    setDirty(true);
    setError(null);
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slot.items.length) return;
    const items = [...slot.items];
    [items[index], items[target]] = [items[target], items[index]];
    updateSlot({ items });
  };

  const handleSave = async () => {
    const badLink = GREETING_SLOT_KEYS.find((k) => {
      const link = draft[k].cta_link?.trim();
      return link && !/^\/(?![/\\])/.test(link);
    });
    if (badLink) {
      setActiveKey(badLink);
      setError('Ô "Nút mở trang nào" phải bắt đầu bằng "/", ví dụ /products hoặc /products?q=trà sữa.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      applyConfig(await storefrontApi.saveGreeting(scope, toPayload(draft, products)));
      onNotify("Đã lưu banner chào");
    } catch (err) {
      setError(getErrorMessage(err, "Lưu banner chào thất bại"));
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const ok = await confirm({
      title: "Khôi phục banner chào mặc định?",
      description: `Cả 4 khung giờ sẽ quay về ${isGlobalScope ? "nội dung mặc định" : "nội dung toàn chuỗi"}.`,
      confirmLabel: "Khôi phục",
    });
    if (!ok) return;
    try {
      await storefrontApi.deleteGreeting(scope);
      await fetchGreeting();
      onNotify("Đã khôi phục banner chào");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      {confirmDialog}
      <div className="flex flex-wrap items-center gap-2">
        {GREETING_SLOT_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setActiveKey(key);
              setSearch("");
            }}
            aria-pressed={activeKey === key}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${
              activeKey === key
                ? "bg-primary text-white border-primary shadow-sm"
                : "bg-surface text-foreground border-border hover:bg-primary-tint/50"
            }`}
            data-testid={`greeting-slot-${key}`}
          >
            {GREETING_PRESETS[key].label} · {GREETING_PRESETS[key].hours}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-danger-pastel text-danger-dark border border-danger/20 text-xs font-medium">
          {error}
        </div>
      )}

      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-foreground">
          Xem trước{" "}
          <span className="text-muted font-normal">
            ·{" "}
            {config?.slots
              ? "phạm vi này đang dùng nội dung riêng"
              : config?.inherited_slots
              ? "chi nhánh đang dùng nội dung toàn chuỗi"
              : "đang dùng nội dung mặc định"}
          </span>
        </p>
        {/* inert: chỉ để xem, không bấm hay focus được (React 18 chưa khai báo kiểu cho thuộc tính này) */}
        <div className="pointer-events-none" {...{ inert: "" }} data-testid="greeting-preview">
          <HeroGreetingView content={content} />
        </div>
      </div>

      <div className="bg-surface rounded-3xl border border-border shadow-card p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {TEXT_FIELDS.map(({ field, label, max, wide }) => (
            <label key={field} className={`space-y-1 block ${wide ? "sm:col-span-2" : ""}`}>
              <span className="text-xs font-semibold text-foreground">{label}</span>
              <Input
                value={slot[field] || ""}
                onChange={(e) => updateSlot({ [field]: e.target.value })}
                placeholder={preset[PRESET_FIELD[field]]}
                maxLength={max}
                data-testid={`greeting-${field}`}
              />
            </label>
          ))}
          <p className="sm:col-span-2 text-[11px] text-muted">Ô để trống sẽ dùng nội dung mặc định của khung giờ.</p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-foreground">
            Sản phẩm quanh vòng tròn ({slot.items.length}/{GREETING_MAX_ITEMS}){" "}
            <span className="text-muted font-normal">· ảnh, tên và giá lấy từ sản phẩm</span>
          </p>

          {slot.items.length < GREETING_MAX_ITEMS && (
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Tìm sản phẩm theo tên hoặc SKU để thêm..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs"
                data-testid="greeting-product-search"
              />
              {searchResults.length > 0 && (
                <div className="absolute z-20 mt-1 w-full bg-surface border border-border rounded-2xl shadow-xl max-h-72 overflow-y-auto">
                  {searchResults.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        updateSlot({ items: [...slot.items, { product_id: p.id, tag: null }] });
                        setSearch("");
                      }}
                      className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-primary-tint/40"
                      data-testid="greeting-product-option"
                    >
                      <div className="w-9 h-9 rounded-lg overflow-hidden border border-border shrink-0">
                        <ProductImage src={p.images[0]} alt={p.name} productName={p.name} width={36} height={36} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{p.name}</p>
                        <p className="text-[11px] text-muted">
                          {p.sku} · {formatPrice(p)}
                        </p>
                      </div>
                      <Plus className="w-4 h-4 text-primary" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-border divide-y divide-border/60">
            {slot.items.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-muted">
                <Package className="w-5 h-5 mx-auto mb-1.5" />
                Chưa chọn sản phẩm: banner đang tự lấy {content.cards.length} sản phẩm hợp khung giờ như phần xem trước.
              </div>
            ) : (
              slot.items.map((item, index) => {
                const product = productById.get(item.product_id);
                const name = product?.name || (productsReady ? "Sản phẩm không còn bán" : "Đang tải...");
                return (
                  <div key={item.product_id} className="p-3 flex flex-col sm:flex-row gap-3 sm:items-center">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="w-10 h-10 rounded-lg overflow-hidden border border-border shrink-0">
                        <ProductImage src={product?.images[0]} alt={name} productName={name} width={40} height={40} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{name}</p>
                        <p className="text-[11px] text-muted">
                          {product && formatPrice(product)}
                          {product?.isActive === false && " · Tạm ngưng, khách không thấy"}
                        </p>
                      </div>
                    </div>
                    <Input
                      placeholder="Nhãn (tuỳ chọn), vd: Mát lạnh"
                      aria-label={`Nhãn của ${name}`}
                      value={item.tag || ""}
                      maxLength={20}
                      onChange={(e) =>
                        updateSlot({
                          items: slot.items.map((it, i) => (i === index ? { ...it, tag: e.target.value } : it)),
                        })
                      }
                      className="text-xs sm:w-56"
                      data-testid="greeting-item-tag"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => moveItem(index, -1)} disabled={index === 0} className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted hover:text-foreground disabled:opacity-30" aria-label={`Đưa ${name} lên`}>
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => moveItem(index, 1)} disabled={index === slot.items.length - 1} className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-muted hover:text-foreground disabled:opacity-30" aria-label={`Đưa ${name} xuống`}>
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => updateSlot({ items: slot.items.filter((_, i) => i !== index) })} className="w-8 h-8 rounded-lg border border-border flex items-center justify-center text-danger-dark hover:bg-danger-pastel" aria-label={`Bỏ ${name}`}>
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row justify-between sm:items-center gap-2 pt-3 border-t border-border">
          <Button variant="outline" size="sm" onClick={handleReset} disabled={!config?.slots || saving} className="rounded-xl text-xs gap-1.5">
            <RotateCcw className="w-3.5 h-3.5" />
            Khôi phục mặc định
          </Button>
          <div className="flex items-center justify-between sm:justify-end gap-3">
            {dirty && <span className="text-[11px] text-amber-700 font-semibold">Chưa lưu</span>}
            <Button
              size="sm"
              onClick={handleSave}
              disabled={saving || !dirty || !config || !productsReady}
              className="rounded-xl text-xs font-semibold gap-1.5"
              data-testid="greeting-save"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? "Đang lưu..." : "Lưu cả 4 khung giờ"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
