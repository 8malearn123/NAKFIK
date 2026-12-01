import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import AdminLayout from "@/components/admin/AdminLayout";
import { opsLoadError, useOpsQueryParam } from "@/components/admin/OpsPageHelpers";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Tabs, TabsContent, TabsList, TabsTrigger,
} from "@/components/ui/tabs";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeError } from "@/lib/errors";
import { formatDate, formatNumber } from "@/lib/format";
import { toast } from "sonner";
import { CalendarCheck, Loader2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";

type Service = Tables<"featured_services">;
type BookingStatus = Tables<"service_bookings">["status"];
type Booking = Tables<"service_bookings"> & { featured_services: { name: string } | null };

const PAGE_TABS = ["services", "bookings"] as const;
type PageTab = (typeof PAGE_TABS)[number];

const empty = {
  name: "", description: "", category: "", image_url: "",
  starting_price: "", duration: "", features: "",
  is_active: true, is_featured: false,
};

const bookingLabels: Record<BookingStatus, string> = {
  new: "جديد", contacted: "تم التواصل", confirmed: "مؤكد", completed: "مكتمل", cancelled: "ملغي",
};
const bookingTones: Record<BookingStatus, StatusTone> = {
  new: "warning", contacted: "primary", confirmed: "success", completed: "neutral", cancelled: "danger",
};
const bookingStatuses = Object.keys(bookingLabels) as BookingStatus[];

// تمييز العدد بصيغته الصحيحة: 3 ضيوف، 40 ضيفاً، 100 ضيف
const guestsLabel = (n: number) => {
  if (n === 2) return "ضيفان";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "ضيوف" : tail >= 11 ? "ضيفاً" : "ضيف"}`;
};
// حجز واحد، حجزان، 3 حجوزات، 12 حجزاً
const bookingsLabel = (n: number) => {
  if (n === 1) return "حجز واحد";
  if (n === 2) return "حجزان";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "حجوزات" : tail >= 11 ? "حجزاً" : "حجز"}`;
};

// الصورة تُعرض برابطها كما هو، فنكمل البروتوكول الناقص
const fullUrl = (value: string) => {
  const url = value.trim();
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
};

const AdminFeaturedServices = () => {
  const [services, setServices] = useState<Service[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [busyServiceId, setBusyServiceId] = useState<string | null>(null);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  // التبويب في الرابط: ?tab=bookings يفتح الحجوزات مباشرة
  const [tab, setTab] = useOpsQueryParam<PageTab>("tab", PAGE_TABS, "services");

  // silent: تحديث بعد حفظ ناجح، لا يخفي المعروض
  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    const [s, b] = await Promise.all([
      supabase.from("featured_services").select("*").order("display_order"),
      supabase.from("service_bookings").select("*, featured_services(name)").order("created_at", { ascending: false }),
    ]);
    const error = s.error || b.error;
    if (error) {
      const message = opsLoadError(error);
      if (silent) toast.error("تعذّر تحديث القائمة");
      else setLoadError(message);
    } else {
      setServices(s.data ?? []);
      setBookings((b.data ?? []) as Booking[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const openNew = () => { setForm(empty); setEditingId(null); setOpen(true); };
  const openEdit = (s: Service) => {
    setForm({
      name: s.name, description: s.description || "", category: s.category || "",
      image_url: s.image_url || "", starting_price: s.starting_price == null ? "" : String(s.starting_price),
      duration: s.duration || "",
      features: Array.isArray(s.features) ? s.features.join("\n") : "",
      is_active: s.is_active, is_featured: s.is_featured,
    });
    setEditingId(s.id); setOpen(true);
  };

  // عند فشل الحفظ تبقى النافذة مفتوحة بما كُتب فيها
  const save = async () => {
    if (saving) return;
    const name = form.name.trim();
    if (!name) { toast.error("اسم الخدمة مطلوب"); return; }
    const price = form.starting_price === "" ? null : Number(form.starting_price);
    if (price !== null && (!Number.isFinite(price) || price < 0)) { toast.error("أدخل سعراً صحيحاً للخدمة"); return; }

    setSaving(true);
    const payload = {
      name,
      description: form.description.trim() || null,
      category: form.category.trim() || null,
      image_url: fullUrl(form.image_url),
      duration: form.duration.trim() || null,
      starting_price: price,
      features: form.features ? form.features.split("\n").map(s => s.trim()).filter(Boolean) : [],
      is_active: form.is_active,
      is_featured: form.is_featured,
    };
    const { error } = editingId
      ? await supabase.from("featured_services").update(payload).eq("id", editingId)
      : await supabase.from("featured_services").insert({
          ...payload,
          display_order: services.reduce((max, s) => Math.max(max, s.display_order), -1) + 1,
        });
    setSaving(false);
    if (error) {
      toast.error(describeError(error, editingId ? "تعذّر حفظ تعديلات الخدمة" : "تعذّر إضافة الخدمة"));
      return;
    }
    toast.success(editingId ? `حُفظت تعديلات خدمة «${name}»` : `أُضيفت خدمة «${name}»`);
    setOpen(false);
    load(true);
  };

  const toggle = async (s: Service) => {
    if (busyServiceId) return;
    const next = !s.is_active;
    setBusyServiceId(s.id);
    const { error } = await supabase.from("featured_services").update({ is_active: next }).eq("id", s.id);
    setBusyServiceId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر تحديث الخدمة"));
      return;
    }
    setServices((prev) => prev.map((x) => (x.id === s.id ? { ...x, is_active: next } : x)));
    if (next) toast.success(`فُعّلت خدمة «${s.name}»`);
    else toast.success(`أُوقفت خدمة «${s.name}»`, { description: "لن تظهر للمنظمين في سوق الخدمات، وحجوزاتها تبقى محفوظة." });
  };

  const remove = async (s: Service) => {
    if (busyServiceId) return;
    const related = bookings.filter((b) => b.service_id === s.id).length;
    const ok = await confirmAction({
      title: `حذف خدمة «${s.name}»؟`,
      description: related > 0
        ? `تُحذف معها حجوزاتها أيضاً (${bookingsLabel(related)})، ولا يمكن التراجع عن الحذف. لإخفائها مع إبقاء حجوزاتها أوقفها بدلاً من حذفها.`
        : "تختفي من سوق الخدمات لدى المنظمين، ولا يمكن التراجع عن الحذف.",
      confirmLabel: "حذف الخدمة",
      destructive: true,
    });
    if (!ok) return;
    setBusyServiceId(s.id);
    const { error } = await supabase.from("featured_services").delete().eq("id", s.id);
    // قاعدة البيانات تحذف حجوزات الخدمة معها. الطلب التالي يبقي بيانات الوضع التجريبي مطابقة لها
    if (!error && related > 0) await supabase.from("service_bookings").delete().eq("service_id", s.id);
    setBusyServiceId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف الخدمة"));
      return;
    }
    setServices((prev) => prev.filter((x) => x.id !== s.id));
    setBookings((prev) => prev.filter((b) => b.service_id !== s.id));
    toast.success(`حُذفت خدمة «${s.name}»`);
  };

  const updateBooking = async (b: Booking, status: BookingStatus) => {
    if (status === b.status || busyBookingId) return;
    if (status === "cancelled") {
      const ok = await confirmAction({
        title: `إلغاء حجز «${b.customer_name}»؟`,
        description: `${b.featured_services?.name ? `حجز خدمة «${b.featured_services.name}». ` : ""}لا يصل إلى العميل إشعار تلقائي، فتواصل معه لإبلاغه.`,
        confirmLabel: "إلغاء الحجز",
        cancelLabel: "تراجع",
        destructive: true,
      });
      if (!ok) return;
    }
    setBusyBookingId(b.id);
    const { error } = await supabase.from("service_bookings").update({ status }).eq("id", b.id);
    setBusyBookingId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر تغيير حالة الحجز"));
      return;
    }
    setBookings((prev) => prev.map((x) => (x.id === b.id ? { ...x, status } : x)));
    toast.success(`أصبحت حالة حجز «${b.customer_name}»: ${bookingLabels[status]}`);
  };

  const errorCard = (
    <div className="rounded-2xl bg-card shadow-soft">
      <ErrorState description={loadError ?? undefined} onRetry={() => load()} />
    </div>
  );

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="خدمات نكفيك والحجوزات"
          description="الخدمات المعروضة للمنظمين في سوق الخدمات وطلبات حجزها"
          actions={<Button onClick={openNew}><Plus className="h-4 w-4" /> إضافة خدمة</Button>}
        />

        <Tabs value={tab} onValueChange={(v) => setTab(v as PageTab)}>
          <TabsList>
            <TabsTrigger value="services">الخدمات المعروضة</TabsTrigger>
            <TabsTrigger value="bookings" className="gap-1.5">
              الحجوزات
              {!loading && !loadError && <span className="text-xs font-normal text-muted-foreground">{formatNumber(bookings.length)}</span>}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="services" className="mt-6">
            {loading ? (
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((i) => <div key={i} className="h-56 animate-pulse rounded-2xl bg-card shadow-soft" />)}
              </div>
            ) : loadError ? errorCard : services.length === 0 ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState
                  icon={Sparkles}
                  title="لا توجد خدمات بعد"
                  description="أضف أول خدمة لتظهر للمنظمين في سوق الخدمات."
                  action={<Button variant="soft" size="sm" onClick={openNew}><Plus className="h-4 w-4" /> إضافة خدمة</Button>}
                />
              </div>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {services.map((s) => {
                  const busy = busyServiceId === s.id;
                  return (
                    <article key={s.id} className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-soft">
                      {s.image_url && <img src={s.image_url} alt={s.name} className="h-32 w-full object-cover" />}
                      <div className="flex flex-1 flex-col gap-3 p-5">
                        <div className="flex items-center gap-3">
                          {!s.image_url && (
                            <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
                              <Sparkles className="h-[18px] w-[18px]" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <h3 className="truncate text-base font-bold leading-6">{s.name}</h3>
                            {s.category && <p className="truncate text-xs leading-[18px] text-muted-foreground">{s.category}</p>}
                          </div>
                          <Switch checked={s.is_active} disabled={busy} onCheckedChange={() => toggle(s)} aria-label={`تفعيل خدمة ${s.name}`} />
                        </div>
                        {s.description && <p className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">{s.description}</p>}
                        <div className="mt-auto space-y-4">
                          {(s.starting_price || s.is_featured) && (
                            <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-2">
                              <span className="text-[13px] font-semibold">
                                {s.starting_price ? `يبدأ من ${formatNumber(s.starting_price)} ر.س` : ""}
                              </span>
                              {s.is_featured && <StatusBadge tone="primary">مميزة</StatusBadge>}
                            </div>
                          )}
                          <div className="flex items-center gap-2">
                            <Button size="sm" variant="soft" className="h-10 flex-1 sm:h-9" disabled={busy} onClick={() => openEdit(s)}>
                              <Pencil className="h-[15px] w-[15px]" /> تعديل
                            </Button>
                            <Button size="icon" variant="outline" aria-label={`حذف خدمة ${s.name}`} className="h-10 w-10 flex-none text-destructive hover:text-destructive sm:h-9 sm:w-9" disabled={busy} onClick={() => remove(s)}>
                              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="bookings" className="mt-6">
            {loading ? (
              <OpsRowsSkeleton rows={4} />
            ) : loadError ? errorCard : bookings.length === 0 ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState icon={CalendarCheck} title="لا توجد حجوزات بعد" description="تظهر هنا طلبات حجز خدمات نكفيك التي يرسلها المنظمون." />
              </div>
            ) : (
              <Panel flush>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">الخدمة</TableHead>
                      <TableHead className="hidden sm:table-cell">العميل</TableHead>
                      <TableHead className="hidden sm:table-cell">الفعالية</TableHead>
                      <TableHead className="pe-4 sm:pe-6">الحالة</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bookings.map((b) => {
                      const details = [
                        b.event_date && formatDate(b.event_date),
                        b.city,
                        b.attendees_count && guestsLabel(b.attendees_count),
                      ].filter(Boolean).join("، ");
                      return (
                        <TableRow key={b.id}>
                          <TableCell className="ps-6 align-top sm:align-middle">
                            <p className="font-semibold leading-[22px] sm:whitespace-nowrap">{b.featured_services?.name || "خدمة محذوفة"}</p>
                            <p className="text-xs leading-[18px] text-muted-foreground sm:whitespace-nowrap">طُلب في {formatDate(b.created_at)}</p>
                            {/* على الهاتف يُطوى العميل وتفاصيل الفعالية تحت اسم الخدمة، وتبقى الحالة ظاهرة */}
                            <div className="mt-1.5 space-y-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                              <p>
                                <span className="font-semibold text-foreground">{b.customer_name}</span>{" "}
                                <a href={`tel:${b.customer_phone}`} className="text-primary"><bdi dir="ltr">{b.customer_phone}</bdi></a>
                              </p>
                              {details && <p>{details}</p>}
                              {b.notes && <p>{b.notes}</p>}
                            </div>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <p className="whitespace-nowrap leading-[22px]">{b.customer_name}</p>
                            <p className="whitespace-nowrap text-xs leading-[18px] text-muted-foreground"><bdi dir="ltr">{b.customer_phone}</bdi></p>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <div className="max-w-xs">
                              <p className="leading-[22px]">{details || "—"}</p>
                              {b.notes && <p className="text-xs leading-[18px] text-muted-foreground">{b.notes}</p>}
                            </div>
                          </TableCell>
                          <TableCell className="pe-4 align-top sm:pe-6 sm:align-middle">
                            <Select value={b.status} onValueChange={(v) => updateBooking(b, v as BookingStatus)} disabled={busyBookingId === b.id}>
                              <SelectTrigger aria-label={`حالة حجز ${b.customer_name}`} className="-ms-1.5 h-10 w-auto gap-1.5 border-0 bg-transparent px-1.5 hover:bg-muted sm:h-9">
                                <SelectValue>
                                  <StatusBadge tone={bookingTones[b.status] || "neutral"}>{bookingLabels[b.status] || b.status}</StatusBadge>
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {bookingStatuses.map(s => <SelectItem key={s} value={s}>{bookingLabels[s]}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Panel>
            )}
          </TabsContent>
        </Tabs>

        <Dialog open={open} onOpenChange={(next) => { if (!saving) setOpen(next); }}>
          <DialogContent dir="rtl" aria-describedby={undefined} className="max-h-[90vh] w-[calc(100%-1.5rem)] rounded-2xl max-w-lg overflow-y-auto">
            <DialogHeader className="pe-6 text-start"><DialogTitle>{editingId ? "تعديل خدمة" : "إضافة خدمة"}</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2"><Label htmlFor="service-name">اسم الخدمة *</Label><Input id="service-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor="service-category">الفئة</Label><Input id="service-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="مثال: تنظيم فعاليات" /></div>
              </div>
              <div className="space-y-2"><Label htmlFor="service-description">الوصف</Label><Textarea id="service-description" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
              <div className="space-y-2"><Label htmlFor="service-image">رابط الصورة</Label><Input id="service-image" dir="ltr" value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} placeholder="https://" /></div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label htmlFor="service-price">السعر يبدأ من (ر.س)</Label><Input id="service-price" type="number" min={0} value={form.starting_price} onChange={(e) => setForm({ ...form, starting_price: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor="service-duration">المدة</Label><Input id="service-duration" value={form.duration} onChange={(e) => setForm({ ...form, duration: e.target.value })} placeholder="مثال: يوم واحد" /></div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="service-features">المميزات (سطر لكل ميزة)</Label>
                <Textarea id="service-features" rows={4} value={form.features} onChange={(e) => setForm({ ...form, features: e.target.value })} />
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3">
                  <Label>نشطة (تظهر للمنظمين)</Label>
                  <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} aria-label="نشطة" />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3">
                  <Label>مميزة (تظهر في الأعلى)</Label>
                  <Switch checked={form.is_featured} onCheckedChange={(v) => setForm({ ...form, is_featured: v })} aria-label="مميزة" />
                </div>
              </div>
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
export default AdminFeaturedServices;
