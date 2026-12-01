import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import {
  Bell, Calendar, CalendarPlus, ChevronDown, ChevronUp, ExternalLink, IdCard as IdCardIcon, Loader2, Mail, MapPin,
  MoreHorizontal, Navigation, Phone, RefreshCw, Ticket, Trash2, UserSquare2, WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AddToWalletButton from "@/components/AddToWalletButton";
import EventFeaturedCardsView from "@/components/EventFeaturedCardsView";
import MyTicketConnectQR from "@/components/MyTicketConnectQR";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import StatusBadge from "@/components/app/StatusBadge";
import AttendeeNav from "@/components/attendee/AttendeeNav";
import { eventEndsAt, hasEventEnded, hasEventStarted } from "@/components/attendee/eventTime";
import { REGISTRATION_STATUS_TONE, isEntryValid, registrationStatusKey } from "@/components/attendee/registrationStatus";
import { readTicketsCache, writeTicketsCache } from "@/components/attendee/ticketsCache";
import { useAuth } from "@/contexts/AuthContext";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { downloadIcs } from "@/lib/calendar";
import { describeError } from "@/lib/errors";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";
import { cn } from "@/lib/utils";

interface RegistrationRow {
  id: string;
  qr_code: string;
  status: string;
  registered_at: string;
  checked_in_at: string | null;
  event: {
    id: string;
    title_ar: string;
    start_date: string;
    end_date: string | null;
    venue_name: string | null;
    venue_address: string | null;
    venue_map_url: string | null;
    cover_image_url: string | null;
    is_online: boolean;
  };
  ticket: {
    name_ar: string;
    price: number;
  } | null;
}

type Joined<T> = T | T[] | null;
type RawRow = Omit<RegistrationRow, "event" | "ticket"> & {
  event: Joined<RegistrationRow["event"]>;
  ticket: Joined<NonNullable<RegistrationRow["ticket"]>>;
};

const firstOf = <T,>(value: Joined<T>): T | null => (Array.isArray(value) ? (value[0] ?? null) : value);

// الصف يصلح للعرض إن حمل رمز الدخول وموعد الفعالية (النسخة المحفوظة قد تكون من إصدار أقدم)
const isUsableRow = (r: RegistrationRow | null | undefined): r is RegistrationRow =>
  !!r && typeof r.id === "string" && typeof r.qr_code === "string" && !!r.event && typeof r.event.start_date === "string";

// النسخة المحفوظة في الجهاز. نسخة بلا تذاكر لا تُعرض: فشل التحميل معها يظهر كفشل، لا كقائمة فارغة
const cachedTickets = (userId: string | undefined) => {
  const cache = userId ? readTicketsCache<RegistrationRow>(userId) : null;
  const rows = cache ? cache.rows.filter(isUsableRow) : [];
  return { rows, savedAt: cache && rows.length > 0 ? cache.savedAt : null };
};

const FALLBACK_COVER = "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=400&h=200&fit=crop";
// قبل الموعد بثلاث ساعات وحتى نهاية الفعالية تُفتح التذكرة على رمز الدخول مباشرة
const AT_THE_DOOR_MS = 3 * 60 * 60 * 1000;
const LOAD_TIMEOUT_MS = 15_000;
const SLOW_AFTER_MS = 1_500;
// أزرار التذكرة: 40px على الجوال
const ACTION = "h-10 sm:h-9";

const TicketCard = ({ reg, onCancelled, embedded }: { reg: RegistrationRow; onCancelled: (id: string) => void; embedded: boolean }) => {
  const { profile } = useAuth();
  const { t, lang } = useLanguage();
  const now = new Date();
  const ended = hasEventEnded(reg.event, now);
  const started = hasEventStarted(reg.event, now);
  const cancelled = reg.status === "cancelled";
  const statusKey = registrationStatusKey(reg);
  // رمز الدخول يبقى حتى نهاية الفعالية لا حتى بدايتها، والتسجيل الملغى أو غير المؤكد لا رمز له
  const showQr = isEntryValid(reg) && !ended;
  // الإلغاء كما كان: قبل بداية الفعالية وقبل تسجيل الحضور
  const canCancel = !cancelled && !started && !reg.checked_in_at;
  const eventHref = PUBLIC_EVENTS_ENABLED ? `/events/${reg.event.id}` : null;
  const mapUrl = !reg.event.is_online && /^https?:\/\//i.test(reg.event.venue_map_url ?? "") ? reg.event.venue_map_url : null;
  const venue = reg.event.is_online ? t("pgTickets.online") : (reg.event.venue_name || t("pgTickets.notSpecified"));
  const when = ended ? formatDate(reg.event.start_date, true, lang) : formatDateTime(reg.event.start_date, lang);

  const [expanded, setExpanded] = useState(() => showQr && now.getTime() >= new Date(reg.event.start_date).getTime() - AT_THE_DOOR_MS);
  const [cancelling, setCancelling] = useState(false);

  const cancelTicket = async () => {
    const isPaid = (reg.ticket?.price || 0) > 0;
    const confirmed = await confirmAction({
      title: t("pgTickets.cancelTitle").replace("{event}", reg.event.title_ar),
      description: isPaid ? `${t("pgTickets.cancelConfirm")} ${t("pgTickets.cancelPaidNote")}` : t("pgTickets.cancelConfirm"),
      confirmLabel: t("pgTickets.cancelTicket"),
      cancelLabel: t("pgTickets.keepTicket"),
      destructive: true,
    });
    if (!confirmed) return;
    setCancelling(true);
    const { error } = await supabase.from("registrations").delete().eq("id", reg.id);
    setCancelling(false);
    if (error) {
      toast.error(describeError(error, t("pgTickets.cancelError")));
      return;
    }
    toast.success(t("pgTickets.cancelSuccess"));
    onCancelled(reg.id);
  };

  const addToCalendar = () =>
    downloadIcs({
      title: reg.event.title_ar,
      location: reg.event.is_online ? t("pgTickets.online") : [reg.event.venue_name, reg.event.venue_address].filter(Boolean).join("، "),
      start: new Date(reg.event.start_date),
      end: eventEndsAt(reg.event),
    });

  // الخطوات التالية لمن سيحضر: التقويم والاتجاهات
  const nextSteps = !ended && !cancelled && (
    <>
      <Button size="sm" variant="outline" className={ACTION} onClick={addToCalendar}>
        <CalendarPlus /> {t("pgTickets.addToCalendar")}
      </Button>
      {mapUrl && (
        <Button size="sm" variant="outline" className={ACTION} asChild>
          <a href={mapUrl} target="_blank" rel="noopener noreferrer">
            <Navigation /> {t("pgTickets.directions")}
          </a>
        </Button>
      )}
    </>
  );

  const eventPageButton = eventHref && (
    <Button size="sm" variant="outline" className={ACTION} asChild>
      <Link to={eventHref}>
        <ExternalLink /> {t("pgTickets.eventPage")}
      </Link>
    </Button>
  );

  const moreMenu = (openCard: (() => void) | null) => {
    if (!eventHref && !openCard && !canCancel) return null;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="outline" className="ms-auto h-10 w-10 flex-none sm:h-9 sm:w-9" disabled={cancelling} aria-label={t("pgTickets.more")}>
            {cancelling ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {eventHref && (
            <DropdownMenuItem asChild className="min-h-10">
              <Link to={eventHref}><ExternalLink className="h-4 w-4" /> {t("pgTickets.eventPage")}</Link>
            </DropdownMenuItem>
          )}
          {openCard && (
            <DropdownMenuItem className="min-h-10" onClick={openCard} title={t("pgTickets.myCardTooltip")}>
              <UserSquare2 className="h-4 w-4" /> {t("pgTickets.myCard")}
            </DropdownMenuItem>
          )}
          {canCancel && (
            <>
              {(eventHref || openCard) && <DropdownMenuSeparator />}
              <DropdownMenuItem className="min-h-10 text-destructive focus:text-destructive" onClick={cancelTicket}>
                <Trash2 className="h-4 w-4" /> {t("pgTickets.cancelTicket")}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const cover = (
    <img
      src={reg.event.cover_image_url || FALLBACK_COVER}
      alt=""
      className={cn("absolute inset-0 h-full w-full object-cover", (cancelled || ended) && "opacity-70 grayscale")}
    />
  );

  return (
    <article className={`overflow-hidden ${embedded ? "rounded-xl bg-muted/50" : "rounded-2xl bg-card shadow-soft"}`}>
      <div className="flex flex-col sm:flex-row">
        <div className="relative h-36 flex-none sm:h-auto sm:w-44">
          {/* الصورة تفتح صفحة الفعالية مثل العنوان، والعنوان هو الرابط المقروء */}
          {eventHref ? <Link to={eventHref} tabIndex={-1} aria-hidden className="absolute inset-0">{cover}</Link> : cover}
          {ended ? (
            <StatusBadge tone="neutral" className="pointer-events-none absolute start-3 top-3 bg-white">{t("pgTickets.ended")}</StatusBadge>
          ) : started && showQr ? (
            <StatusBadge tone="success" className="pointer-events-none absolute start-3 top-3 bg-white">{t("pgTickets.liveNow")}</StatusBadge>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              {statusKey && <StatusBadge tone={REGISTRATION_STATUS_TONE[statusKey]}>{t(`pgTickets.status.${statusKey}`)}</StatusBadge>}
              <h3 className={cn("line-clamp-2 text-base font-bold leading-6", statusKey && "mt-2")}>
                {eventHref ? (
                  <Link to={eventHref} className="hover:text-primary focus-visible:text-primary focus-visible:underline focus-visible:outline-none">{reg.event.title_ar}</Link>
                ) : reg.event.title_ar}
              </h3>
              <div className="mt-2 space-y-1 text-[13px] leading-5 text-muted-foreground">
                <p className="flex items-center gap-2"><Calendar className="h-[15px] w-[15px] flex-none opacity-70" /> {when}</p>
                <p className="flex items-center gap-2"><MapPin className="h-[15px] w-[15px] flex-none opacity-70" /> <span className="truncate">{venue}</span></p>
                {reg.ticket && (
                  <p className="flex items-center gap-2">
                    <Ticket className="h-[15px] w-[15px] flex-none opacity-70" />
                    <span className="truncate">{reg.ticket.name_ar}{lang === "ar" ? "، " : ", "}{reg.ticket.price === 0 ? t("pgTickets.free") : `${formatNumber(reg.ticket.price)} ${t("pgTickets.currency")}`}</span>
                  </p>
                )}
              </div>
            </div>
            {showQr && (
              <div className="hidden flex-none rounded-xl bg-muted/50 p-2 sm:block">
                <QRCodeSVG value={reg.qr_code} size={72} bgColor="transparent" fgColor="#492C5A" level="M" />
              </div>
            )}
          </div>

          {!ended && !showQr && (
            <p className="text-[13px] leading-5 text-muted-foreground">
              {t(cancelled ? "pgTickets.cancelledNote" : "pgTickets.pendingNote")}
            </p>
          )}

          {showQr ? (
            <MyTicketConnectQR>
              {(openCard) => (
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="soft" className={ACTION} onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
                    {expanded ? <ChevronUp /> : <ChevronDown />}
                    {expanded ? t("pgTickets.hideDetails") : t("pgTickets.viewTicket")}
                  </Button>
                  {nextSteps}
                  <AddToWalletButton registrationId={reg.id} />
                  {moreMenu(openCard)}
                </div>
              )}
            </MyTicketConnectQR>
          ) : ended || cancelled ? (
            // انتهت أو أُلغيت: لا يبقى إلا الرجوع لصفحة الفعالية
            eventPageButton && <div>{eventPageButton}</div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {nextSteps}
              {moreMenu(null)}
            </div>
          )}
        </div>
      </div>
      {expanded && showQr && (
        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} className="border-t border-border p-5">
          <div className={`mx-auto max-w-sm rounded-xl p-5 ${embedded ? "bg-card" : "bg-muted/50"}`}>
            <div className="mb-3 flex items-center gap-3 border-b border-border pb-3">
              <div className="grid h-12 w-12 flex-none place-items-center overflow-hidden rounded-full bg-secondary text-lg font-bold text-primary">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
                ) : profile?.full_name?.[0] || t("pgTickets.avatarFallback")}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold leading-[22px]">{profile?.full_name || "—"}</p>
                {profile?.job_title && <p className="truncate text-xs leading-[18px] text-muted-foreground">{profile.job_title}</p>}
                {profile?.company && <p className="truncate text-xs font-semibold leading-[18px] text-primary">{profile.company}</p>}
              </div>
            </div>
            <div className="mb-3 flex items-center justify-center rounded-xl bg-white p-3">
              <QRCodeSVG value={reg.qr_code} size={160} bgColor="#FFFFFF" fgColor="#492C5A" level="H" />
            </div>
            <p className="mb-2 text-center text-xs font-bold leading-[18px]">{reg.event.title_ar}</p>
            <div className="space-y-1 text-xs leading-[18px] text-muted-foreground">
              {profile?.phone && <div className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5 flex-none opacity-70" /><bdi dir="ltr">{profile.phone}</bdi></div>}
              {profile?.email && <div className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 flex-none opacity-70" /><bdi dir="ltr" className="truncate">{profile.email}</bdi></div>}
              <div className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 flex-none opacity-70" /><span>{when}</span></div>
              {reg.event.venue_name && <div className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 flex-none opacity-70" /><span className="truncate">{reg.event.venue_name}</span></div>}
            </div>
            <p className="mt-3 border-t border-border pt-3 text-center text-xs leading-[18px] text-muted-foreground" dir="ltr"><span className="break-all">{reg.qr_code}</span></p>
          </div>
          <p className="mt-3 text-center text-xs text-muted-foreground">{t("pgTickets.showCardAtEntry")}</p>
          <EventFeaturedCardsView eventId={reg.event.id} />
        </motion.div>
      )}
    </article>
  );
};

const MyTickets = ({ embedded = false }: { embedded?: boolean }) => {
  const { effectiveUserId } = useEffectiveUser();
  const { t, lang } = useLanguage();
  // عند «الدخول كحساب» من لوحة الأدمن تُعرض بيانات صاحب الحساب نفسه لا بيانات الأدمن
  const userId = effectiveUserId ?? undefined;
  // النسخة المحفوظة تظهر من أول رسم، ثم يحل محلها التحميل الجديد عند وصوله
  const [registrations, setRegistrations] = useState<RegistrationRow[]>(() => cachedTickets(userId).rows);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  // وقت النسخة المحفوظة ما دامت هي المعروضة (قبل نجاح أول تحميل)
  const [savedAt, setSavedAt] = useState<string | null>(() => cachedTickets(userId).savedAt);
  const [slow, setSlow] = useState(false);
  const requestRef = useRef(0);

  // keepNote: عند إعادة المحاولة يبقى تنبيه النسخة المحفوظة ظاهراً بدل أن يختفي ثم يعود
  const load = useCallback(async (keepNote = false) => {
    if (!userId) return;
    const request = ++requestRef.current;
    setStatus("loading");
    setSlow(keepNote);
    // شبكة القاعات تعلّق الطلب بدل أن تفشله، فنضع له حداً
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), LOAD_TIMEOUT_MS);
    const slowTimer = window.setTimeout(() => request === requestRef.current && setSlow(true), SLOW_AFTER_MS);
    const { data, error } = await supabase
      .from("registrations")
      .select(`
        id, qr_code, status, registered_at, checked_in_at,
        event:events!inner(id, title_ar, start_date, end_date, venue_name, venue_address, venue_map_url, cover_image_url, is_online),
        ticket:tickets(name_ar, price)
      `)
      .eq("attendee_id", userId)
      .order("registered_at", { ascending: false })
      .abortSignal(controller.signal);
    window.clearTimeout(timeout);
    window.clearTimeout(slowTimer);
    if (request !== requestRef.current) return;

    if (error) {
      setStatus("error");
      return;
    }
    const rows = ((data ?? []) as unknown as RawRow[])
      .map((r) => ({ ...r, event: firstOf(r.event), ticket: firstOf(r.ticket) }) as RegistrationRow)
      .filter(isUsableRow);
    setRegistrations(rows);
    setSavedAt(null);
    writeTicketsCache(userId, rows);
    setStatus("ready");
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const cached = cachedTickets(userId);
    setRegistrations(cached.rows);
    setSavedAt(cached.savedAt);
    load();
  }, [userId, load]);

  const handleCancelled = (id: string) => {
    const rows = registrations.filter((r) => r.id !== id);
    setRegistrations(rows);
    // حتى لا تعود التذكرة الملغاة من النسخة المحفوظة
    if (userId) writeTicketsCache(userId, rows);
  };

  const now = new Date();
  const startOf = (r: RegistrationRow) => new Date(r.event.start_date).getTime();
  const isPast = (r: RegistrationRow) => r.status === "cancelled" || hasEventEnded(r.event, now);
  // الأقرب موعداً أولاً، فتذكرة اليوم في أعلى القائمة
  const upcoming = registrations.filter((r) => !isPast(r)).sort((a, b) => startOf(a) - startOf(b));
  const past = registrations.filter(isPast).sort((a, b) => startOf(b) - startOf(a));

  const actions = (
    <>
      <Button asChild variant="outline">
        <Link to="/my/cards"><IdCardIcon className="h-4 w-4" /> {t("navbar.myCards")}</Link>
      </Button>
      <Button asChild variant="outline">
        <Link to="/my/notifications"><Bell className="h-4 w-4" /> {t("pgTickets.notifications")}</Link>
      </Button>
    </>
  );

  const showingSavedCopy = savedAt !== null;
  const emptyBox = "rounded-2xl border bg-card shadow-soft";

  const content = (
    <div className="space-y-6">
      {embedded ? (
        // داخل نافذة الملف الشخصي لا يوجد شريط الحساب، فتبقى الاختصارات هنا
        <div className="flex flex-wrap items-center justify-end gap-2.5">{actions}</div>
      ) : (
        <>
          <AttendeeNav />
          <PageHeader title={t("pgTickets.pageTitle")} description={t("pgTickets.pageSubtitle")} />
        </>
      )}

      {showingSavedCopy && (status === "error" || slow) && (
        <div role="status" className="flex items-start gap-3 rounded-xl bg-[#FDF3E3] px-4 py-3 text-[13px] leading-5 text-[#9A5F12]">
          <WifiOff className="mt-0.5 h-4 w-4 flex-none" />
          <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
            <p className="min-w-0 flex-1">
              <span className="font-bold">{t("pgTickets.savedCopy")}</span>{lang === "ar" ? "، " : ", "}{formatDateTime(savedAt, lang)}.{" "}
              {status === "error" ? t("pgTickets.savedCopyFailed") : t("pgTickets.savedCopyUpdating")}
            </p>
            {status === "error" && (
              <Button size="sm" variant="outline" className={cn(ACTION, "mt-2 flex-none sm:mt-0")} onClick={() => load(true)}>
                <RefreshCw /> {t("common.retry")}
              </Button>
            )}
          </div>
        </div>
      )}

      {status === "loading" && !showingSavedCopy ? (
        <div className="space-y-6">
          {[1, 2].map(i => <div key={i} className="h-44 animate-pulse rounded-2xl bg-card shadow-soft" />)}
        </div>
      ) : status === "error" && !showingSavedCopy ? (
        <div className={emptyBox}>
          <ErrorState title={t("common.loadErrorTitle")} description={t("common.loadErrorDesc")} onRetry={() => load()} />
        </div>
      ) : (
        <Tabs defaultValue="upcoming">
          <TabsList>
            <TabsTrigger value="upcoming" className="gap-1.5">
              {t("pgTickets.upcoming")}
              <span className="text-xs font-normal text-muted-foreground">{formatNumber(upcoming.length)}</span>
            </TabsTrigger>
            <TabsTrigger value="past" className="gap-1.5">
              {t("pgTickets.past")}
              <span className="text-xs font-normal text-muted-foreground">{formatNumber(past.length)}</span>
            </TabsTrigger>
          </TabsList>
          <TabsContent value="upcoming" className="mt-6 space-y-6">
            {upcoming.length > 0 ? (
              upcoming.map(reg => <TicketCard key={reg.id} reg={reg} onCancelled={handleCancelled} embedded={embedded} />)
            ) : (
              <div className={emptyBox}>
                <EmptyState
                  icon={Ticket}
                  title={t("pgTickets.noUpcoming")}
                  // بلا فعاليات عامة لا يوجد ما يتصفحه: التذاكر تصل من المنظم أو هديةً
                  description={t(PUBLIC_EVENTS_ENABLED ? "pgTickets.noUpcomingHint" : "pgTickets.noUpcomingHintPrivate")}
                  action={PUBLIC_EVENTS_ENABLED ? (
                    <Button asChild>
                      <Link to="/events">{t("pgTickets.browseEvents")}</Link>
                    </Button>
                  ) : undefined}
                />
              </div>
            )}
          </TabsContent>
          <TabsContent value="past" className="mt-6 space-y-6">
            {past.length > 0 ? (
              past.map(reg => <TicketCard key={reg.id} reg={reg} onCancelled={handleCancelled} embedded={embedded} />)
            ) : (
              <div className={emptyBox}>
                <EmptyState icon={Ticket} title={t("pgTickets.noPast")} />
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );

  // داخل نافذة منبثقة (من صفحة الملف الشخصي) بدون شريط التنقل والتذييل
  if (embedded) return <div className="font-cairo">{content}</div>;

  return (
    <div className="flex min-h-screen flex-col bg-background font-cairo">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-24">{content}</main>
      <Footer />
    </div>
  );
};

export default MyTickets;
