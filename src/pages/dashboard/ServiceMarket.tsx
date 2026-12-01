import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/contexts/AuthContext";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { useTerms } from "@/hooks/useTerms";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import Field, { INVALID } from "@/components/account/Field";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_FORM, DIALOG_HEAD } from "@/components/account/dialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Tabs, TabsContent, TabsList, TabsTrigger,
} from "@/components/ui/tabs";
import { toast } from "sonner";
import { z } from "zod";
import { Calendar, CalendarCheck, CheckCircle2, ClipboardList, Loader2, Plus, ShoppingBag } from "lucide-react";
import { describeError } from "@/lib/errors";
import { formatDate, formatNumber } from "@/lib/format";
import { isValidPhone, normalizePhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

type Service = Database["public"]["Tables"]["featured_services"]["Row"];
type Category = Pick<Database["public"]["Tables"]["service_provider_categories"]["Row"], "id" | "name_ar">;
type ServiceRequest = Database["public"]["Tables"]["service_requests"]["Row"];
type Booking = Database["public"]["Tables"]["service_bookings"]["Row"] & { featured_services?: { name: string } | null };

// رسائل التحقق كلها عربية وتظهر تحت الحقل المقصود؛ رسائل zod الافتراضية إنجليزية
const PHONE_ERROR = "رقم الجوال غير صحيح. مثال: 0501234567";
// تاريخ اليوم بتوقيت المستخدم، بصيغة حقل التاريخ
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const futureDate = z.string().refine((v) => !v || v >= today(), "اختر تاريخاً قادماً");

const bookingSchema = z.object({
  customer_name: z.string().trim().min(1, "اكتب الاسم").min(2, "الاسم قصير جداً").max(120, "الاسم طويل جداً"),
  customer_phone: z.string().trim().min(1, "اكتب رقم الجوال").refine((v) => !v || isValidPhone(v), PHONE_ERROR),
  customer_email: z.string().trim().max(160, "البريد طويل جداً").refine((v) => !v || z.string().email().safeParse(v).success, "البريد الإلكتروني غير صحيح"),
  event_date: futureDate,
  city: z.string().trim().max(80, "اسم المدينة طويل جداً"),
  attendees_count: z.string().trim().refine((v) => !v || (/^\d+$/.test(v) && Number(v) > 0), "اكتب عدداً صحيحاً أكبر من صفر"),
  notes: z.string().trim().max(1000, "التفاصيل طويلة جداً"),
});
type BookingForm = z.infer<typeof bookingSchema>;

// الفئة تُطلب ما دامت هناك فئات للاختيار منها
const makeRequestSchema = (needCategory: boolean) => z.object({
  category_id: needCategory ? z.string().min(1, "اختر فئة الخدمة") : z.string(),
  title: z.string().trim().min(3, "اكتب عنواناً من ثلاثة أحرف أو أكثر").max(120, "العنوان طويل جداً"),
  description: z.string().trim().min(10, "اشرح ما تحتاجه في عشرة أحرف أو أكثر").max(2000, "الوصف طويل جداً"),
  event_date: futureDate,
  city: z.string().trim().max(80, "اسم المدينة طويل جداً"),
  budget: z.string().trim().refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0), "اكتب مبلغاً صحيحاً"),
  contact_phone: z.string().trim().refine((v) => !v || isValidPhone(v), PHONE_ERROR),
});
type RequestForm = z.infer<ReturnType<typeof makeRequestSchema>>;

const EMPTY_BOOKING: BookingForm = { customer_name: "", customer_phone: "", customer_email: "", event_date: "", city: "", attendees_count: "", notes: "" };
const EMPTY_REQUEST: RequestForm = { category_id: "", title: "", description: "", event_date: "", city: "", budget: "", contact_phone: "" };

type Errors<T> = Partial<Record<keyof T, string>>;
const fieldErrors = <T,>(error: z.ZodError): Errors<T> => {
  const found: Errors<T> = {};
  error.issues.forEach((issue) => {
    const key = issue.path[0] as keyof T;
    if (key && !found[key]) found[key] = issue.message;
  });
  return found;
};

// حالة الطلب كما يفهمها صاحبه
const requestLabels: Record<string, { label: string; tone: StatusTone }> = {
  new: { label: "بانتظار المراجعة", tone: "warning" },
  in_review: { label: "قيد المراجعة", tone: "primary" },
  assigned: { label: "تم الإحالة", tone: "success" },
  closed: { label: "مغلق", tone: "neutral" },
  cancelled: { label: "ملغي", tone: "neutral" },
};
const bookingLabels: Record<string, { label: string; tone: StatusTone }> = {
  new: { label: "بانتظار المراجعة", tone: "warning" },
  contacted: { label: "تم التواصل معك", tone: "primary" },
  confirmed: { label: "مؤكد", tone: "success" },
  completed: { label: "مكتمل", tone: "neutral" },
  cancelled: { label: "ملغي", tone: "neutral" },
};

const ServiceMarket = () => {
  const { profile } = useAuth();
  // عند «الدخول كالمنظم» تُعرض حجوزات المنظم وطلباته وتُرسل باسمه
  const { effectiveUserId, effectiveProfile, isImpersonating } = useEffectiveUser();
  const { privateOnly, theEvent } = useTerms();
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [providerNames, setProviderNames] = useState<Record<string, string>>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  // تعذّر تحميل قائمة منهما يظهر في تبويبها، ولا يُعرض على أنه «لا يوجد شيء»
  const [failed, setFailed] = useState({ bookings: false, requests: false });
  const [tab, setTab] = useState("services");

  const [bookingOpen, setBookingOpen] = useState(false);
  const [activeService, setActiveService] = useState<Service | null>(null);
  const [bookingForm, setBookingForm] = useState<BookingForm>(EMPTY_BOOKING);
  const [bookingErrors, setBookingErrors] = useState<Errors<BookingForm>>({});
  const [submittingBooking, setSubmittingBooking] = useState(false);

  const [requestOpen, setRequestOpen] = useState(false);
  const [requestForm, setRequestForm] = useState<RequestForm>(EMPTY_REQUEST);
  const [requestErrors, setRequestErrors] = useState<Errors<RequestForm>>({});
  const [submittingRequest, setSubmittingRequest] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!effectiveUserId) return;
    if (!quiet) setState("loading");
    const [svc, cats, reqs, books] = await Promise.all([
      supabase.from("featured_services").select("*").eq("is_active", true)
        .order("is_featured", { ascending: false }).order("display_order"),
      supabase.from("service_provider_categories").select("id,name_ar").eq("is_active", true).order("display_order"),
      supabase.from("service_requests").select("*").eq("organizer_id", effectiveUserId).order("created_at", { ascending: false }),
      supabase.from("service_bookings").select("*, featured_services(name)").eq("customer_id", effectiveUserId).order("created_at", { ascending: false }),
    ]);
    const catalogError = svc.error || cats.error;
    if (catalogError) {
      describeError(catalogError);
      // تحديث صامت بعد إرسال ناجح لا يستبدل الصفحة بشاشة خطأ
      if (!quiet) setState("error");
      return;
    }
    if (reqs.error) describeError(reqs.error);
    if (books.error) describeError(books.error);
    const requestRows = reqs.error ? [] : ((reqs.data ?? []) as ServiceRequest[]);
    setServices((svc.data ?? []) as Service[]);
    setCategories((cats.data ?? []) as Category[]);
    setRequests(requestRows);
    setBookings(books.error ? [] : ((books.data ?? []) as Booking[]));
    setFailed({ bookings: !!books.error, requests: !!reqs.error });
    setState("ready");

    // اسم مزوّد الخدمة الذي أُحيل إليه الطلب، حتى لا تبقى «تم الإحالة» بلا اسم
    const providerIds = [...new Set(requestRows.map((r) => r.assigned_provider_id).filter(Boolean))] as string[];
    if (providerIds.length > 0) {
      const { data: providers } = await supabase.from("service_providers").select("id, business_name").in("id", providerIds);
      setProviderNames(Object.fromEntries((providers ?? []).map((p) => [p.id, p.business_name])));
    }
  }, [effectiveUserId]);

  useEffect(() => {
    load();
  }, [load]);

  const openBooking = (service: Service) => {
    setActiveService(service);
    setBookingOpen(true);
    setBookingErrors({});
    setBookingForm({
      ...EMPTY_BOOKING,
      customer_name: effectiveProfile?.full_name || "",
      // الجوال من ملف صاحب الجلسة؛ عند الدخول كمنظم لا يُملأ بجوال الأدمن
      customer_phone: isImpersonating ? "" : profile?.phone || "",
      customer_email: effectiveProfile?.email || "",
    });
  };

  const openRequest = () => {
    setRequestErrors({});
    setRequestOpen(true);
  };

  const focusFirst = (prefix: string, keys: string[], found: Record<string, string | undefined>) => {
    const first = keys.find((k) => found[k]);
    if (first) document.getElementById(`${prefix}-${first}`)?.focus();
  };

  const submitBooking = async () => {
    if (!activeService || !effectiveUserId || submittingBooking) return;
    const parsed = bookingSchema.safeParse(bookingForm);
    if (!parsed.success) {
      const found = fieldErrors<BookingForm>(parsed.error);
      setBookingErrors(found);
      focusFirst("booking", Object.keys(EMPTY_BOOKING), found);
      return;
    }
    setBookingErrors({});
    setSubmittingBooking(true);
    const { error } = await supabase.from("service_bookings").insert({
      service_id: activeService.id,
      customer_id: effectiveUserId,
      customer_name: parsed.data.customer_name,
      customer_phone: normalizePhone(parsed.data.customer_phone) ?? parsed.data.customer_phone,
      customer_email: parsed.data.customer_email || null,
      event_date: parsed.data.event_date || null,
      city: parsed.data.city || null,
      attendees_count: parsed.data.attendees_count ? Number(parsed.data.attendees_count) : null,
      notes: parsed.data.notes || null,
      status: "new",
    });
    setSubmittingBooking(false);
    if (error) {
      toast.error(describeError(error, "تعذّر إرسال طلب الحجز. حاول مرة أخرى"));
      return;
    }
    toast.success("وصلنا طلب الحجز. تتابع حالته من «حجوزاتي»");
    setBookingOpen(false);
    setTab("bookings");
    load(true);
  };

  const submitRequest = async () => {
    if (!effectiveUserId || submittingRequest) return;
    const parsed = makeRequestSchema(categories.length > 0).safeParse(requestForm);
    if (!parsed.success) {
      const found = fieldErrors<RequestForm>(parsed.error);
      setRequestErrors(found);
      focusFirst("request", Object.keys(EMPTY_REQUEST), found);
      return;
    }
    setRequestErrors({});
    setSubmittingRequest(true);
    const { error } = await supabase.from("service_requests").insert({
      organizer_id: effectiveUserId,
      title: parsed.data.title,
      description: parsed.data.description,
      category_id: parsed.data.category_id || null,
      event_date: parsed.data.event_date || null,
      city: parsed.data.city || null,
      budget: parsed.data.budget ? Number(parsed.data.budget) : null,
      contact_phone: parsed.data.contact_phone ? normalizePhone(parsed.data.contact_phone) : null,
      status: "new",
    });
    setSubmittingRequest(false);
    if (error) {
      toast.error(describeError(error, "تعذّر إرسال الطلب. حاول مرة أخرى"));
      return;
    }
    toast.success("أُرسل طلبك إلى فريق نكفيك. تتابع حالته من «طلبات مخصصة»");
    setRequestOpen(false);
    setRequestForm(EMPTY_REQUEST);
    setTab("custom");
    load(true);
  };

  const setBooking = (key: keyof BookingForm, value: string) => {
    setBookingForm((f) => ({ ...f, [key]: value }));
    setBookingErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };
  const setRequest = (key: keyof RequestForm, value: string) => {
    setRequestForm((f) => ({ ...f, [key]: value }));
    setRequestErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const eventDateLabel = `تاريخ ${theEvent}`;
  const newRequest = <Button onClick={openRequest}><Plus className="w-4 h-4" /> طلب خدمة جديدة</Button>;
  const loading = state === "loading";
  const count = (n: number, hidden = false) => !loading && !hidden && <span className="text-xs font-normal text-muted-foreground">{formatNumber(n)}</span>;

  // ملاحظة فريق نكفيك على الحجز أو الطلب
  const adminNote = (note: string | null) =>
    note ? (
      <p className="mt-2 rounded-lg bg-muted/60 px-3 py-2 text-[13px] leading-5">
        <span className="font-semibold">ملاحظة من فريق نكفيك: </span>
        <span className="whitespace-pre-line text-muted-foreground">{note}</span>
      </p>
    ) : null;

  const meta = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join("، ");

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="سوق الخدمات"
          description="احجز خدمات نكفيك مباشرة، أو أرسل طلب خدمة مخصص"
          actions={newRequest}
        />

        {state === "error" ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState title="تعذّر تحميل سوق الخدمات" onRetry={() => load()} />
          </div>
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            {/* الشريط يمرر داخل مكانه على الجوال حتى لا تتمدد الصفحة أفقياً */}
            <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <TabsTrigger value="services" className="gap-1.5 px-3 sm:px-4">خدمات نكفيك {count(services.length)}</TabsTrigger>
              <TabsTrigger value="bookings" className="gap-1.5 px-3 sm:px-4">حجوزاتي {count(bookings.length, failed.bookings)}</TabsTrigger>
              <TabsTrigger value="custom" className="gap-1.5 px-3 sm:px-4">طلبات مخصصة {count(requests.length, failed.requests)}</TabsTrigger>
            </TabsList>

            <TabsContent value="services" className="mt-6">
              {loading ? (
                <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                  {[1, 2, 3].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />)}
                </div>
              ) : services.length === 0 ? (
                <div className="rounded-2xl bg-card shadow-soft">
                  <EmptyState icon={ShoppingBag} title="لا توجد خدمات معروضة حالياً" description="أرسل طلب خدمة مخصص ونبحث لك عمّن ينفّذه" action={newRequest} />
                </div>
              ) : (
                <div dir="rtl" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                  {services.map((s) => (
                    <article key={s.id} className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-soft">
                      <div className="relative flex h-[76px] items-center justify-between bg-secondary px-5">
                        {s.image_url && <img src={s.image_url} alt="" className="absolute inset-0 h-full w-full object-cover" />}
                        <span className="relative grid h-10 w-10 place-items-center rounded-xl bg-white/85 text-primary">
                          <ShoppingBag className="h-5 w-5" />
                        </span>
                        {s.is_featured && <StatusBadge tone="primary" className="relative bg-white">مميزة</StatusBadge>}
                      </div>
                      <div className="flex flex-1 flex-col gap-3 px-5 pb-5 pt-4">
                        <div>
                          <h3 className="truncate text-base font-bold leading-6">{s.name}</h3>
                          {s.category && <p className="text-xs leading-[18px] text-muted-foreground">{s.category}</p>}
                        </div>
                        {s.description && <p className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">{s.description}</p>}
                        {Array.isArray(s.features) && s.features.length > 0 && (
                          <ul className="space-y-1 text-[13px] leading-5 text-muted-foreground">
                            {(s.features as string[]).slice(0, 3).map((f, i) => (
                              <li key={i} className="flex items-center gap-2">
                                <CheckCircle2 className="h-[15px] w-[15px] flex-none text-primary" />
                                <span className="truncate">{f}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="mt-auto flex items-center justify-between gap-3 pt-1">
                          {s.starting_price ? (
                            <div className="min-w-0">
                              {/* وحدة السعر عبارة وصفية مثل «يبدأ من»، والعملة تظهر مع المبلغ */}
                              <p className="text-xs leading-[18px] text-muted-foreground">{s.price_unit && s.price_unit !== "ر.س" ? s.price_unit : "يبدأ من"}</p>
                              <p className="text-base font-bold leading-6">{formatNumber(s.starting_price)} <span className="text-xs font-semibold text-muted-foreground">ر.س</span></p>
                            </div>
                          ) : <span />}
                          <Button variant="soft" className="flex-none" onClick={() => openBooking(s)}>
                            <Calendar className="w-4 h-4" /> احجز الآن
                          </Button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </TabsContent>

            {/* حجوزات المنظم نفسه: كانت تختفي بعد الإرسال بلا أي أثر */}
            <TabsContent value="bookings" className="mt-6">
              {loading ? (
                <div className="h-56 animate-pulse rounded-2xl bg-card shadow-soft" />
              ) : (
                <Panel title="حجوزاتي" description="طلبات حجز خدمات نكفيك التي أرسلتها وحالة كل منها">
                  {failed.bookings ? (
                    <ErrorState title="تعذّر تحميل حجوزاتك" onRetry={() => load()} />
                  ) : bookings.length === 0 ? (
                    <EmptyState
                      icon={CalendarCheck}
                      title="لا توجد حجوزات بعد"
                      description="احجز خدمة من خدمات نكفيك وتظهر هنا مع حالتها"
                      action={<Button variant="soft" onClick={() => setTab("services")}>تصفّح الخدمات</Button>}
                    />
                  ) : (
                    <div className="divide-y divide-border">
                      {bookings.map((b) => {
                        const status = bookingLabels[b.status];
                        return (
                          <div key={b.id} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
                            <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary"><CalendarCheck className="h-[17px] w-[17px]" /></span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                                <p className="min-w-0 text-sm font-semibold leading-[22px]">{b.featured_services?.name || "خدمة من نكفيك"}</p>
                                {status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
                              </div>
                              <p className="text-xs leading-[18px] text-muted-foreground">
                                {meta([
                                  b.event_date && `${eventDateLabel}: ${formatDate(b.event_date)}`,
                                  b.city,
                                  b.attendees_count && `${privateOnly ? "عدد المدعوين" : "عدد الحضور"}: ${formatNumber(b.attendees_count)}`,
                                  `أُرسل في ${formatDate(b.created_at)}`,
                                ])}
                              </p>
                              {b.notes && <p className="mt-1.5 whitespace-pre-line text-[13px] leading-5 text-muted-foreground">{b.notes}</p>}
                              {adminNote(b.admin_notes)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Panel>
              )}
            </TabsContent>

            <TabsContent value="custom" className="mt-6">
              {loading ? (
                <div className="h-56 animate-pulse rounded-2xl bg-card shadow-soft" />
              ) : (
                <Panel title="طلباتي المخصصة" description="خدمة لم تجدها في القائمة؟ اطلبها ونبحث لك عمّن ينفّذها">
                  {failed.requests ? (
                    <ErrorState title="تعذّر تحميل طلباتك" onRetry={() => load()} />
                  ) : requests.length === 0 ? (
                    <EmptyState icon={ClipboardList} title="لا توجد طلبات بعد" action={newRequest} />
                  ) : (
                    <div className="divide-y divide-border">
                      {requests.map((r) => {
                        const status = requestLabels[r.status];
                        const provider = r.assigned_provider_id ? providerNames[r.assigned_provider_id] : null;
                        const category = categories.find((c) => c.id === r.category_id)?.name_ar;
                        return (
                          <div key={r.id} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
                            <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary"><ClipboardList className="h-[17px] w-[17px]" /></span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                                <p className="min-w-0 text-sm font-semibold leading-[22px]">{r.title}</p>
                                {status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
                              </div>
                              <p className="text-xs leading-[18px] text-muted-foreground">
                                {meta([category, r.city, r.event_date && formatDate(r.event_date), r.budget && `الميزانية: ${formatNumber(r.budget)} ر.س`])}
                              </p>
                              <p className="mt-1.5 whitespace-pre-line text-[13px] leading-5 text-muted-foreground">{r.description}</p>
                              {r.status === "assigned" && (
                                <p className="mt-2 text-[13px] font-semibold leading-5">
                                  {provider ? `أُحيل طلبك إلى «${provider}»` : "أُحيل طلبك إلى مزوّد خدمة، ولم يُسجَّل اسمه هنا بعد"}
                                </p>
                              )}
                              {adminNote(r.admin_notes)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Panel>
              )}
            </TabsContent>
          </Tabs>
        )}

        {/* Booking Dialog */}
        <Dialog open={bookingOpen} onOpenChange={(open) => !submittingBooking && setBookingOpen(open)}>
          <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-lg`}>
            <DialogHeader className={DIALOG_HEAD}>
              <DialogTitle>حجز «{activeService?.name}»</DialogTitle>
              <DialogDescription>يراجع فريق نكفيك طلبك ويتواصل معك لتأكيد الموعد والسعر.</DialogDescription>
            </DialogHeader>
            <form
              noValidate
              className={DIALOG_FORM}
              onSubmit={(e) => {
                e.preventDefault();
                submitBooking();
              }}
            >
              <div className={DIALOG_BODY}>
                <Field label="الاسم" htmlFor="booking-customer_name" required error={bookingErrors.customer_name}>
                  <Input id="booking-customer_name" value={bookingForm.customer_name} onChange={(e) => setBooking("customer_name", e.target.value)} aria-invalid={!!bookingErrors.customer_name} className={cn(bookingErrors.customer_name && INVALID)} />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="رقم الجوال" htmlFor="booking-customer_phone" required error={bookingErrors.customer_phone}>
                    <Input id="booking-customer_phone" dir="ltr" inputMode="tel" placeholder="05XXXXXXXX" value={bookingForm.customer_phone} onChange={(e) => setBooking("customer_phone", e.target.value)} aria-invalid={!!bookingErrors.customer_phone} className={cn("text-end", bookingErrors.customer_phone && INVALID)} />
                  </Field>
                  <Field label="البريد الإلكتروني (اختياري)" htmlFor="booking-customer_email" error={bookingErrors.customer_email}>
                    <Input id="booking-customer_email" dir="ltr" type="email" inputMode="email" value={bookingForm.customer_email} onChange={(e) => setBooking("customer_email", e.target.value)} aria-invalid={!!bookingErrors.customer_email} className={cn("text-end", bookingErrors.customer_email && INVALID)} />
                  </Field>
                  <Field label={eventDateLabel} htmlFor="booking-event_date" error={bookingErrors.event_date}>
                    <Input id="booking-event_date" type="date" min={today()} value={bookingForm.event_date} onChange={(e) => setBooking("event_date", e.target.value)} aria-invalid={!!bookingErrors.event_date} className={cn(bookingErrors.event_date && INVALID)} />
                  </Field>
                  <Field label="المدينة" htmlFor="booking-city" error={bookingErrors.city}>
                    <Input id="booking-city" value={bookingForm.city} onChange={(e) => setBooking("city", e.target.value)} aria-invalid={!!bookingErrors.city} className={cn(bookingErrors.city && INVALID)} />
                  </Field>
                  <Field label={privateOnly ? "عدد المدعوين المتوقع" : "عدد الحضور المتوقع"} htmlFor="booking-attendees_count" error={bookingErrors.attendees_count} className="sm:col-span-2">
                    <Input id="booking-attendees_count" type="number" min={1} inputMode="numeric" value={bookingForm.attendees_count} onChange={(e) => setBooking("attendees_count", e.target.value)} aria-invalid={!!bookingErrors.attendees_count} className={cn(bookingErrors.attendees_count && INVALID)} />
                  </Field>
                </div>
                <Field label="تفاصيل إضافية" htmlFor="booking-notes" error={bookingErrors.notes}>
                  <Textarea id="booking-notes" rows={3} value={bookingForm.notes} onChange={(e) => setBooking("notes", e.target.value)} aria-invalid={!!bookingErrors.notes} className={cn(bookingErrors.notes && INVALID)} />
                </Field>
              </div>
              <DialogFooter className={DIALOG_FOOT}>
                <Button type="submit" className="flex-1 sm:flex-none" disabled={submittingBooking}>
                  {submittingBooking && <Loader2 className="h-4 w-4 animate-spin" />}
                  {submittingBooking ? "جارٍ الإرسال..." : "إرسال طلب الحجز"}
                </Button>
                <Button type="button" variant="outline" disabled={submittingBooking} onClick={() => setBookingOpen(false)}>إلغاء</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Custom Request Dialog */}
        <Dialog open={requestOpen} onOpenChange={(open) => !submittingRequest && setRequestOpen(open)}>
          <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-lg`}>
            <DialogHeader className={DIALOG_HEAD}>
              <DialogTitle>طلب خدمة مخصص</DialogTitle>
              <DialogDescription>اشرح ما تحتاجه، ويراجع فريق نكفيك طلبك ويحيله إلى مزوّد مناسب.</DialogDescription>
            </DialogHeader>
            <form
              noValidate
              className={DIALOG_FORM}
              onSubmit={(e) => {
                e.preventDefault();
                submitRequest();
              }}
            >
              <div className={DIALOG_BODY}>
                {categories.length > 0 && (
                  <Field label="الفئة" htmlFor="request-category_id" required error={requestErrors.category_id}>
                    <Select value={requestForm.category_id} onValueChange={(v) => setRequest("category_id", v)}>
                      <SelectTrigger id="request-category_id" aria-invalid={!!requestErrors.category_id} className={cn(requestErrors.category_id && INVALID)}><SelectValue placeholder="اختر الفئة" /></SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name_ar}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                <Field label="عنوان الطلب" htmlFor="request-title" required error={requestErrors.title}>
                  <Input id="request-title" value={requestForm.title} onChange={(e) => setRequest("title", e.target.value)} placeholder="مثال: تصوير حفل زفاف" aria-invalid={!!requestErrors.title} className={cn(requestErrors.title && INVALID)} />
                </Field>
                <Field label="الوصف" htmlFor="request-description" required error={requestErrors.description}>
                  <Textarea id="request-description" rows={4} value={requestForm.description} onChange={(e) => setRequest("description", e.target.value)} aria-invalid={!!requestErrors.description} className={cn(requestErrors.description && INVALID)} />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={eventDateLabel} htmlFor="request-event_date" error={requestErrors.event_date}>
                    <Input id="request-event_date" type="date" min={today()} value={requestForm.event_date} onChange={(e) => setRequest("event_date", e.target.value)} aria-invalid={!!requestErrors.event_date} className={cn(requestErrors.event_date && INVALID)} />
                  </Field>
                  <Field label="المدينة" htmlFor="request-city" error={requestErrors.city}>
                    <Input id="request-city" value={requestForm.city} onChange={(e) => setRequest("city", e.target.value)} aria-invalid={!!requestErrors.city} className={cn(requestErrors.city && INVALID)} />
                  </Field>
                  <Field label="الميزانية (ر.س)" htmlFor="request-budget" error={requestErrors.budget}>
                    <Input id="request-budget" type="number" min={0} inputMode="decimal" value={requestForm.budget} onChange={(e) => setRequest("budget", e.target.value)} aria-invalid={!!requestErrors.budget} className={cn(requestErrors.budget && INVALID)} />
                  </Field>
                  <Field label="جوال التواصل" htmlFor="request-contact_phone" error={requestErrors.contact_phone}>
                    <Input id="request-contact_phone" dir="ltr" inputMode="tel" placeholder="05XXXXXXXX" value={requestForm.contact_phone} onChange={(e) => setRequest("contact_phone", e.target.value)} aria-invalid={!!requestErrors.contact_phone} className={cn("text-end", requestErrors.contact_phone && INVALID)} />
                  </Field>
                </div>
              </div>
              <DialogFooter className={DIALOG_FOOT}>
                <Button type="submit" className="flex-1 sm:flex-none" disabled={submittingRequest}>
                  {submittingRequest && <Loader2 className="h-4 w-4 animate-spin" />}
                  {submittingRequest ? "جارٍ الإرسال..." : "إرسال الطلب"}
                </Button>
                <Button type="button" variant="outline" disabled={submittingRequest} onClick={() => setRequestOpen(false)}>إلغاء</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
};
export default ServiceMarket;
