import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import AdminLayout from "@/components/admin/AdminLayout";
import { opsLoadError } from "@/components/admin/OpsPageHelpers";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { describeError } from "@/lib/errors";
import { formatDate, formatNumber, formatPercent } from "@/lib/format";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Tag, Trash2 } from "lucide-react";

type Brand = Tables<"partner_brands">;

const empty = {
  name: "", logo_url: "", description: "", category: "",
  discount_code: "", discount_type: "percent" as "percent" | "fixed",
  discount_value: 10, terms: "", website_url: "", expires_at: "",
};

// تاريخ الانتهاء يُحفظ نهاية اليوم المختار بتوقيت المتصفح، فيبقى الخصم سارياً طوال ذلك اليوم
const endOfDayIso = (date: string) => (date ? new Date(`${date}T23:59:59`).toISOString() : null);
const toDateInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// صفحة المنظم تفتح الرابط كما هو، فنكمل البروتوكول الناقص حتى لا يصبح رابطاً داخلياً معطلاً
const fullUrl = (value: string) => {
  const url = value.trim();
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
};

const AdminPartnerBrands = () => {
  const [items, setItems] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // silent: تحديث بعد حفظ ناجح، لا يخفي البطاقات المعروضة
  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    const { data, error } = await supabase.from("partner_brands").select("*").order("display_order");
    if (error) {
      const message = opsLoadError(error);
      if (silent) toast.error("تعذّر تحديث قائمة الشركاء");
      else setLoadError(message);
    } else {
      setItems(data ?? []);
    }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const openNew = () => { setForm(empty); setEditingId(null); setOpen(true); };
  const openEdit = (b: Brand) => {
    setForm({
      name: b.name, logo_url: b.logo_url || "", description: b.description || "",
      category: b.category || "", discount_code: b.discount_code,
      discount_type: b.discount_type, discount_value: b.discount_value,
      terms: b.terms || "", website_url: b.website_url || "",
      expires_at: toDateInput(b.expires_at),
    });
    setEditingId(b.id);
    setOpen(true);
  };

  // عند فشل الحفظ تبقى النافذة مفتوحة بما كُتب فيها
  const save = async () => {
    if (saving) return;
    const name = form.name.trim();
    const code = form.discount_code.trim();
    if (!name || !code) { toast.error("اسم الشريك وكود الخصم مطلوبان"); return; }
    const value = Number(form.discount_value);
    if (!Number.isFinite(value) || value <= 0) { toast.error("قيمة الخصم يجب أن تكون أكبر من صفر"); return; }
    if (form.discount_type === "percent" && value > 100) { toast.error("نسبة الخصم يجب أن تكون بين 1 و100"); return; }

    setSaving(true);
    const payload = {
      name,
      discount_code: code,
      discount_type: form.discount_type,
      discount_value: value,
      logo_url: fullUrl(form.logo_url),
      description: form.description.trim() || null,
      category: form.category.trim() || null,
      terms: form.terms.trim() || null,
      website_url: fullUrl(form.website_url),
      expires_at: endOfDayIso(form.expires_at),
    };
    const { error } = editingId
      ? await supabase.from("partner_brands").update(payload).eq("id", editingId)
      : await supabase.from("partner_brands").insert({
          ...payload,
          is_active: true,
          display_order: items.reduce((max, b) => Math.max(max, b.display_order), -1) + 1,
        });
    setSaving(false);
    if (error) {
      toast.error(describeError(error, editingId ? "تعذّر حفظ تعديلات الشريك" : "تعذّر إضافة الشريك"));
      return;
    }
    toast.success(editingId ? `حُفظت تعديلات الشريك «${name}»` : `أُضيف الشريك «${name}»`);
    setOpen(false);
    load(true);
  };

  const toggle = async (b: Brand) => {
    if (busyId) return;
    const next = !b.is_active;
    setBusyId(b.id);
    const { error } = await supabase.from("partner_brands").update({ is_active: next }).eq("id", b.id);
    setBusyId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر تحديث الشريك"));
      return;
    }
    setItems((prev) => prev.map((x) => (x.id === b.id ? { ...x, is_active: next } : x)));
    if (next) toast.success(`فُعّل الشريك «${b.name}»`);
    else toast.success(`أُوقف الشريك «${b.name}»`, { description: "لن يظهر كود خصمه للمنظمين." });
  };

  const remove = async (b: Brand) => {
    if (busyId) return;
    const ok = await confirmAction({
      title: `حذف الشريك «${b.name}»؟`,
      description: "يختفي كود خصمه من صفحة خصومات الشركاء لدى المنظمين، ولا يمكن التراجع عن الحذف. لإخفائه مؤقتاً أوقفه بدلاً من حذفه.",
      confirmLabel: "حذف الشريك",
      destructive: true,
    });
    if (!ok) return;
    setBusyId(b.id);
    const { error } = await supabase.from("partner_brands").delete().eq("id", b.id);
    setBusyId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف الشريك"));
      return;
    }
    setItems((prev) => prev.filter((x) => x.id !== b.id));
    toast.success(`حُذف الشريك «${b.name}»`);
  };

  const now = Date.now();

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="شركاء الخصومات"
          description="أكواد الخصم التي تظهر للمنظمين في صفحة خصومات الشركاء"
          actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> إضافة شريك</Button>}
        />

        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-60 animate-pulse rounded-2xl bg-card shadow-soft" />)}
          </div>
        ) : loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState description={loadError} onRetry={() => load()} />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Tag}
              title="لا يوجد شركاء بعد"
              description="أضف أول شريك ليظهر كود خصمه للمنظمين."
              action={<Button variant="soft" size="sm" onClick={openNew}><Plus className="h-4 w-4" /> إضافة شريك</Button>}
            />
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((b) => {
              const busy = busyId === b.id;
              const expired = !!b.expires_at && new Date(b.expires_at).getTime() <= now;
              return (
                <article key={b.id} className="flex min-w-0 flex-col gap-3 rounded-2xl bg-card p-5 shadow-soft">
                  <div className="flex items-center gap-3">
                    {b.logo_url ? (
                      <img src={b.logo_url} alt={b.name} className="h-9 w-9 flex-none rounded-[10px] object-cover" />
                    ) : (
                      <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
                        <Tag className="h-[18px] w-[18px]" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-base font-bold leading-6">{b.name}</h3>
                      {b.category && <p className="truncate text-xs leading-[18px] text-muted-foreground">{b.category}</p>}
                    </div>
                    <Switch checked={b.is_active} disabled={busy} onCheckedChange={() => toggle(b)} aria-label={`تفعيل الشريك ${b.name}`} />
                  </div>
                  {b.description && <p className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">{b.description}</p>}
                  <div className="mt-auto space-y-3">
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-2.5">
                      <p className="min-w-0 truncate text-sm font-bold leading-[22px]"><bdi dir="ltr">{b.discount_code}</bdi></p>
                      <span className="flex-none text-[13px] font-semibold text-muted-foreground">
                        {b.discount_type === "percent" ? formatPercent(b.discount_value) : `${formatNumber(b.discount_value)} ر.س`}
                      </span>
                    </div>
                    {/* العرض المنتهي لا يظهر للمنظمين حتى لو بقي نشطاً */}
                    <p className={`text-xs leading-[18px] ${expired ? "font-semibold text-[#B42F24]" : "text-muted-foreground"}`}>
                      {!b.expires_at ? "عرض مستمر بلا تاريخ انتهاء" : expired ? `انتهى في ${formatDate(b.expires_at)} ولم يعد يظهر للمنظمين` : `ينتهي في ${formatDate(b.expires_at)}`}
                    </p>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="soft" className="h-10 flex-1 sm:h-9" disabled={busy} onClick={() => openEdit(b)}>
                        <Pencil className="h-[15px] w-[15px]" /> تعديل
                      </Button>
                      <Button size="icon" variant="outline" aria-label={`حذف الشريك ${b.name}`} className="h-10 w-10 flex-none text-destructive hover:text-destructive sm:h-9 sm:w-9" disabled={busy} onClick={() => remove(b)}>
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
          <DialogContent dir="rtl" aria-describedby={undefined} className="max-h-[90vh] w-[calc(100%-1.5rem)] rounded-2xl max-w-lg overflow-y-auto">
            <DialogHeader className="pe-6 text-start">
              <DialogTitle>{editingId ? "تعديل شريك" : "إضافة شريك"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label htmlFor="brand-name">الاسم *</Label><Input id="brand-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor="brand-category">الفئة</Label><Input id="brand-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="مثال: مطاعم، فنادق" /></div>
              </div>
              <div className="space-y-2"><Label htmlFor="brand-logo">رابط الشعار</Label><Input id="brand-logo" dir="ltr" value={form.logo_url} onChange={(e) => setForm({ ...form, logo_url: e.target.value })} placeholder="https://" /></div>
              <div className="space-y-2"><Label htmlFor="brand-description">الوصف</Label><Textarea id="brand-description" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <div className="col-span-2 space-y-2 sm:col-span-1"><Label htmlFor="brand-code">كود الخصم *</Label><Input id="brand-code" dir="ltr" value={form.discount_code} onChange={(e) => setForm({ ...form, discount_code: e.target.value.toUpperCase() })} /></div>
                <div className="space-y-2">
                  <Label>النوع</Label>
                  <Select value={form.discount_type} onValueChange={(v) => setForm({ ...form, discount_type: v as "percent" | "fixed" })}>
                    <SelectTrigger aria-label="نوع الخصم"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percent">نسبة %</SelectItem>
                      <SelectItem value="fixed">ر.س</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2"><Label htmlFor="brand-value">القيمة</Label><Input id="brand-value" type="number" min={0} value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: Number(e.target.value) })} /></div>
              </div>
              <div className="space-y-2"><Label htmlFor="brand-terms">الشروط</Label><Textarea id="brand-terms" rows={2} value={form.terms} onChange={(e) => setForm({ ...form, terms: e.target.value })} /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label htmlFor="brand-site">رابط الموقع</Label><Input id="brand-site" dir="ltr" value={form.website_url} onChange={(e) => setForm({ ...form, website_url: e.target.value })} placeholder="https://" /></div>
                <div className="space-y-2">
                  <Label htmlFor="brand-expiry">تاريخ الانتهاء (اختياري)</Label>
                  <Input id="brand-expiry" type="date" value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} />
                </div>
              </div>
              <p className="text-xs leading-[18px] text-muted-foreground">يبقى الخصم ظاهراً للمنظمين حتى نهاية يوم الانتهاء. اتركه فارغاً لعرض مستمر.</p>
            </div>
            <DialogFooter className="flex-col sm:flex-row">
              <Button onClick={save} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? "جارٍ الحفظ..." : "حفظ"}
              </Button>
              <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>إلغاء</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
};
export default AdminPartnerBrands;
