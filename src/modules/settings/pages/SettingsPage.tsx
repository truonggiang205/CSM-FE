import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Store,
  Truck,
  CreditCard,
  Save,
  CheckCircle2,
  Clock,
  Phone,
  Mail,
  MapPin,
  Loader2,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { Input } from "../../../components/ui/Input";
import { Label } from "../../../components/ui/Label";
import { NumberInput } from "../../../components/ui/NumberInput";
import { FieldError, FormErrorSummary, invalidClass } from "../../../components/ui/FieldError";
import { settingsApi, StoreSettings } from "../../../api/settingsApi";
import { STORE_SETTINGS_QUERY_KEY } from "../../../hooks/useStoreSettings";
import { formatDateTimeVN } from "../../../lib/datetime";
import { PageHeader } from "../../../components/admin/PageHeader";

type TabKey = "store" | "delivery" | "payment";
type FormState = Omit<StoreSettings, "updatedAt" | "baseShippingFee" | "freeShippingThreshold" | "paymentTimeoutMinutes"> & {
  baseShippingFee: number | null;
  freeShippingThreshold: number | null;
  paymentTimeoutMinutes: number | null;
};
type FieldKey = keyof FormState | "paymentMethods";

const FIELD_LABELS: Record<FieldKey, string> = {
  storeName: "Tên chuỗi cửa hàng",
  hotline: "Tổng đài hỗ trợ",
  supportEmail: "Email hỗ trợ",
  openingHours: "Khung giờ hoạt động",
  headquarters: "Địa chỉ trụ sở",
  baseShippingFee: "Phí ship cơ bản",
  freeShippingThreshold: "Mốc miễn phí ship",
  paymentTimeoutMinutes: "Thời gian chờ thanh toán",
  enableCod: "COD",
  enableMomo: "MoMo",
  enableZalopay: "ZaloPay",
  enableAtm: "ATM",
  paymentMethods: "Phương thức thanh toán",
};
const FIELD_TAB: Partial<Record<FieldKey, TabKey>> = {
  storeName: "store",
  hotline: "store",
  supportEmail: "store",
  openingHours: "store",
  headquarters: "store",
  baseShippingFee: "delivery",
  freeShippingThreshold: "delivery",
  paymentTimeoutMinutes: "payment",
  paymentMethods: "payment",
};
const FIELD_ORDER: FieldKey[] = [
  "storeName",
  "hotline",
  "supportEmail",
  "openingHours",
  "headquarters",
  "baseShippingFee",
  "freeShippingThreshold",
  "paymentTimeoutMinutes",
  "paymentMethods",
];

function toForm(s: StoreSettings): FormState {
  const { updatedAt: _updatedAt, ...rest } = s;
  return rest;
}

/** Kiểm tra giống DTO phía server để báo lỗi ngay trên form. */
function validate(f: FormState): Partial<Record<FieldKey, string>> {
  const e: Partial<Record<FieldKey, string>> = {};
  if (!f.storeName.trim()) e.storeName = "Vui lòng nhập tên chuỗi cửa hàng";
  else if (f.storeName.trim().length > 150) e.storeName = "Tối đa 150 ký tự";
  if (!/^[0-9 +().-]{6,30}$/.test(f.hotline.trim())) e.hotline = "Chỉ gồm chữ số, khoảng trắng và + ( ) . -, từ 6 đến 30 ký tự";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.supportEmail.trim())) e.supportEmail = "Email không hợp lệ";
  if (!f.openingHours.trim()) e.openingHours = "Vui lòng nhập khung giờ hoạt động";
  if (!f.headquarters.trim()) e.headquarters = "Vui lòng nhập địa chỉ trụ sở";
  if (f.baseShippingFee === null) e.baseShippingFee = "Vui lòng nhập phí ship (nhập 0 nếu miễn phí)";
  else if (f.baseShippingFee > 1_000_000) e.baseShippingFee = "Phí ship tối đa 1.000.000đ";
  if (f.freeShippingThreshold === null) e.freeShippingThreshold = "Vui lòng nhập mốc miễn phí ship";
  if (f.paymentTimeoutMinutes === null) e.paymentTimeoutMinutes = "Vui lòng nhập số phút";
  else if (f.paymentTimeoutMinutes < 5 || f.paymentTimeoutMinutes > 1440)
    e.paymentTimeoutMinutes = "Từ 5 đến 1440 phút (1 ngày)";
  if (!f.enableCod && !f.enableMomo && !f.enableZalopay && !f.enableAtm)
    e.paymentMethods = "Phải bật ít nhất một phương thức thanh toán";
  return e;
}

function serverMessage(err: any): string {
  const m = err?.response?.data?.message;
  if (Array.isArray(m)) return m.join(". ");
  return m || "Không lưu được cấu hình, vui lòng thử lại";
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<TabKey>("store");
  const [form, setForm] = useState<FormState | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const query = useQuery({
    queryKey: STORE_SETTINGS_QUERY_KEY,
    queryFn: settingsApi.get,
    staleTime: 0,
  });

  // Nạp dữ liệu từ server vào form lần đầu
  useEffect(() => {
    if (query.data && form === null) setForm(toForm(query.data));
  }, [query.data, form]);

  const mutation = useMutation({
    mutationFn: (payload: Omit<StoreSettings, "updatedAt">) => settingsApi.update(payload),
    onSuccess: (saved) => {
      queryClient.setQueryData(STORE_SETTINGS_QUERY_KEY, saved);
      setForm(toForm(saved));
      setSubmitted(false);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    },
  });

  if (query.isLoading || (!form && !query.isError)) {
    return (
      <div className="flex items-center justify-center py-24 text-muted gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> Đang tải cấu hình...
      </div>
    );
  }

  if (query.isError || !form) {
    return (
      <Card className="p-8 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 mx-auto text-warning" />
        <p className="font-semibold text-foreground">Không tải được cấu hình cửa hàng</p>
        <Button onClick={() => query.refetch()} className="inline-flex items-center gap-2">
          <RotateCcw className="w-4 h-4" /> Thử lại
        </Button>
      </Card>
    );
  }

  const errors = submitted ? validate(form) : {};
  const isDirty = !!query.data && JSON.stringify(form) !== JSON.stringify(toForm(query.data));
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm({ ...form, [key]: value });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validate(form);
    const firstKey = FIELD_ORDER.find((k) => errs[k]);
    if (firstKey) {
      const tab = FIELD_TAB[firstKey];
      if (tab) setActiveTab(tab);
      return;
    }
    mutation.mutate({
      ...form,
      storeName: form.storeName.trim(),
      hotline: form.hotline.trim(),
      supportEmail: form.supportEmail.trim(),
      openingHours: form.openingHours.trim(),
      headquarters: form.headquarters.trim(),
      baseShippingFee: form.baseShippingFee ?? 0,
      freeShippingThreshold: form.freeShippingThreshold ?? 0,
      paymentTimeoutMinutes: form.paymentTimeoutMinutes ?? 15,
    });
  };

  const tabHasError = (tab: TabKey) => FIELD_ORDER.some((k) => FIELD_TAB[k] === tab && errors[k]);

  const textField = (
    key: "storeName" | "hotline" | "supportEmail" | "openingHours" | "headquarters",
    icon?: React.ReactNode,
    className = "",
  ) => (
    <div className={`space-y-1.5 ${className}`} data-field={key}>
      <Label htmlFor={key}>{FIELD_LABELS[key]}</Label>
      <div className="relative">
        {icon && <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">{icon}</span>}
        <Input
          id={key}
          value={form[key]}
          onChange={(e) => set(key, e.target.value)}
          className={`${icon ? "pl-9" : ""} rounded-xl ${invalidClass(errors[key])}`}
          aria-invalid={Boolean(errors[key])}
        />
      </div>
      <FieldError message={errors[key]} />
    </div>
  );

  const toggle = (key: "enableCod" | "enableMomo" | "enableZalopay" | "enableAtm", title: string, desc: string) => (
    <label className="flex items-center justify-between px-4 py-3 rounded-xl bg-surface-soft border border-border cursor-pointer">
      <div>
        <p className="font-semibold text-foreground">{title}</p>
        {desc && <p className="text-xs text-muted">{desc}</p>}
      </div>
      <input
        type="checkbox"
        checked={form[key]}
        onChange={(e) => set(key, e.target.checked)}
        className="w-5 h-5 accent-primary rounded cursor-pointer"
      />
    </label>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cài đặt"
        subtitle={query.data?.updatedAt ? `Lưu lần cuối ${formatDateTimeVN(query.data.updatedAt)}` : undefined}
      />

      <div role="tablist" aria-label="Nhóm cài đặt" className="inline-flex p-1 rounded-xl bg-surface-soft border border-border max-w-full overflow-x-auto">
        {[
          { key: "store" as TabKey, label: "Cửa hàng", icon: Store },
          { key: "delivery" as TabKey, label: "Giao hàng", icon: Truck },
          { key: "payment" as TabKey, label: "Thanh toán", icon: CreditCard },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-all ${
                isActive ? "bg-surface text-foreground shadow-xs" : "text-muted hover:text-foreground"
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
              {tabHasError(tab.key) && <span className="w-2 h-2 rounded-full bg-danger" aria-label="Có lỗi" />}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSave} className="space-y-4" noValidate>
        <FormErrorSummary errors={errors} order={FIELD_ORDER} labels={FIELD_LABELS} />
        {mutation.isError && (
          <div role="alert" className="p-3.5 rounded-2xl bg-danger-pastel/70 border border-danger/30 text-danger-dark text-xs font-semibold">
            {serverMessage(mutation.error)}
          </div>
        )}

        {activeTab === "store" && (
          <Card className="p-5 sm:p-6 bg-surface border-border rounded-2xl space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {textField("storeName")}
              {textField("hotline", <Phone className="w-4 h-4" />)}
              {textField("supportEmail", <Mail className="w-4 h-4" />)}
              {textField("openingHours", <Clock className="w-4 h-4" />)}
              {textField("headquarters", <MapPin className="w-4 h-4" />, "md:col-span-2")}
            </div>
          </Card>
        )}

        {activeTab === "delivery" && (
          <Card className="p-5 sm:p-6 bg-surface border-border rounded-2xl space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5" data-field="baseShippingFee">
                <Label htmlFor="baseShippingFee">Phí ship cơ bản</Label>
                <NumberInput
                  id="baseShippingFee"
                  value={form.baseShippingFee}
                  onValueChange={(v) => set("baseShippingFee", v)}
                  thousandSeparator
                  maxDigits={7}
                  suffix="đ"
                  invalid={Boolean(errors.baseShippingFee)}
                  className="rounded-xl font-mono"
                />
                <FieldError message={errors.baseShippingFee} />
              </div>

              <div className="space-y-1.5" data-field="freeShippingThreshold">
                <Label htmlFor="freeShippingThreshold">Miễn phí ship cho đơn từ</Label>
                <NumberInput
                  id="freeShippingThreshold"
                  value={form.freeShippingThreshold}
                  onValueChange={(v) => set("freeShippingThreshold", v)}
                  thousandSeparator
                  maxDigits={9}
                  suffix="đ"
                  invalid={Boolean(errors.freeShippingThreshold)}
                  className="rounded-xl font-mono"
                />
                <FieldError message={errors.freeShippingThreshold} />
                <p className="text-xs text-muted">Nhập 0 để miễn phí ship mọi đơn.</p>
              </div>
            </div>
          </Card>
        )}

        {activeTab === "payment" && (
          <Card className="p-5 sm:p-6 bg-surface border-border rounded-2xl space-y-5">
            <div className="space-y-4">
              <div className="space-y-1.5 max-w-sm" data-field="paymentTimeoutMinutes">
                <Label htmlFor="paymentTimeoutMinutes">Thời gian chờ thanh toán online</Label>
                <NumberInput
                  id="paymentTimeoutMinutes"
                  value={form.paymentTimeoutMinutes}
                  onValueChange={(v) => set("paymentTimeoutMinutes", v)}
                  maxDigits={4}
                  suffix="phút"
                  invalid={Boolean(errors.paymentTimeoutMinutes)}
                  className="rounded-xl font-mono"
                />
                <FieldError message={errors.paymentTimeoutMinutes} />
                <p className="text-xs text-muted">
                  Quá thời gian này, đơn online chưa trả tiền sẽ tự huỷ.
                </p>
              </div>

              <div className="space-y-2" data-field="paymentMethods">
                <p className="text-sm font-semibold text-foreground">Phương thức thanh toán</p>
                {toggle("enableCod", "Tiền mặt khi nhận hàng (COD)", "")}
                {toggle("enableMomo", "Ví MoMo", "MoMo sandbox")}
                {toggle("enableZalopay", "Ví ZaloPay", "Mô phỏng")}
                {toggle("enableAtm", "Thẻ ATM / VNPay", "VNPay sandbox")}
                <FieldError message={errors.paymentMethods} />
              </div>
            </div>
          </Card>
        )}

        <div className="sticky bottom-0 z-10 -mx-1 px-1 py-3 bg-background/90 backdrop-blur-sm border-t border-border flex flex-wrap items-center justify-end gap-3">
          <span className="mr-auto text-sm" aria-live="polite">
            {savedSuccess ? (
              <span className="inline-flex items-center gap-1.5 text-primary-dark font-semibold">
                <CheckCircle2 className="w-4 h-4 text-primary" /> Đã lưu
              </span>
            ) : isDirty ? (
              <span className="text-warning-dark font-medium">Có thay đổi chưa lưu</span>
            ) : (
              <span className="text-muted">Chưa có thay đổi</span>
            )}
          </span>
          {isDirty && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (query.data) setForm(toForm(query.data));
                setSubmitted(false);
              }}
              disabled={mutation.isPending}
              className="h-10 rounded-xl"
            >
              Hoàn tác
            </Button>
          )}
          <Button
            type="submit"
            disabled={mutation.isPending || !isDirty}
            className="flex items-center gap-2 px-5 h-10 rounded-xl"
          >
            {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {mutation.isPending ? "Đang lưu..." : "Lưu thay đổi"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default SettingsPage;
