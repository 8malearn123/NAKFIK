import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import AdminLayout from "@/components/admin/AdminLayout";
import { refreshAdminCounts } from "@/components/admin/adminCounts";
import { countLabel, loadErrorText, sinceLabel, type CountForms } from "@/components/admin/labels";
import { notifyOwner } from "@/components/admin/organizers";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  Calendar, CheckCircle, ChevronDown, ChevronUp, Clock, Eye, Loader2, MapPin, Tag, Ticket, Users, XCircle,
} from "lucide-react";

interface PendingEvent {
  id: string;
  title_ar: string;
  description_ar: string | null;
  start_date: string;
  venue_name: string | null;
  category: string;
  max_attendees: number | null;
  is_free: boolean;
  is_online: boolean;
  cover_image_url: string | null;
  created_at: string | null;
  organization: { name: string; owner_id: string } | null;
}

const categoryLabels: Record<string, string> = {
  conference: "مؤتمر", workshop: "ورشة عمل", seminar: "ندوة", meetup: "لقاء", other: "أخرى",
};

const PENDING_FORMS: CountForms = { one: "فعالية واحدة قيد المراجعة", two: "فعاليتان قيد المراجعة", few: "فعاليات قيد المراجعة", many: "فعالية قيد المراجعة" };

const metaIcon = "h-[15px] w-[15px] flex-none opacity-70";

// تمييز العدد بصيغته الصحيحة: 3 حاضرين، 40 حاضراً، 100 حاضر
const attendeesLabel = (n: number) => {
  if (n === 1) return "حاضر واحد";
  if (n === 2) return "حاضران";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "حاضرين" : tail >= 11 ? "حاضراً" : "حاضر"}`;
};

const PendingEvents = () => {
  const [events, setEvents] = useState<PendingEvent[]>([]);
  // اسم صاحب الحساب لكل مؤسسة، يُعرض بجانب اسمها
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  // القرار الجاري حفظه، حتى يظهر الانشغال على زره هو لا على غيره
  const [busy, setBusy] = useState<{ id: string; action: "approve" | "reject" } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    // الأقدم أولاً: من انتظر أطول يُراجَع قبل غيره
    const { data, error } = await supabase
      .from("events")
      .select("id, title_ar, description_ar, start_date, venue_name, category, max_attendees, is_free, is_online, cover_image_url, created_at, organization:organizations(name, owner_id)")
      .eq("status", "pending_review")
      .order("created_at", { ascending: true });
    if (error) {
      setLoadError(loadErrorText(error));
      setLoading(false);
      return;
    }

    const rows = ((data ?? []) as unknown as (Omit<PendingEvent, "organization"> & { organization: PendingEvent["organization"] | PendingEvent["organization"][] })[]).map((e) => ({
      ...e,
      organization: Array.isArray(e.organization) ? e.organization[0] ?? null : e.organization,
    }));
    setEvents(rows);
    setLoading(false);

    // اسم المنظم معلومة مكمّلة: فشل قراءتها لا يعطل المراجعة
    const ownerIds = [...new Set(rows.map((e) => e.organization?.owner_id).filter((id): id is string => !!id))];
    if (ownerIds.length === 0) return;
    const { data: profiles } = await supabase.from("profiles").select("id, full_name, email").in("id", ownerIds);
    setOwners(Object.fromEntries((profiles ?? []).map((p) => [p.id, p.full_name?.trim() || p.email || ""])));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // يُنهي انشغال هذه الفعالية فقط، فقد يكون قرار على فعالية أخرى ما زال يُحفظ
  const clearBusy = (id: string) => setBusy((current) => (current?.id === id ? null : current));

  const removeFromQueue = (id: string) => {
    setEvents((prev) => prev.filter((e) => e.id !== id));
    clearBusy(id);
    refreshAdminCounts();
  };

  const handleApprove = async (event: PendingEvent) => {
    setBusy({ id: event.id, action: "approve" });
    const { error } = await supabase.from("events").update({ status: "published" }).eq("id", event.id);
    if (error) {
      toast.error(describeError(error, "تعذّرت الموافقة على الفعالية. حاول مرة أخرى"));
      clearBusy(event.id);
      return;
    }
    // الإشعار لا يوقف القرار: إن لم يُسجَّل تبقى الموافقة سارية ولا ندّعي وصوله
    const notified = await notifyOwner(event.organization?.owner_id, {
      title: "تمت الموافقة على فعاليتك",
      body: `وافقت إدارة المنصة على فعالية «${event.title_ar}» ونُشرت للجمهور.`,
      link: "/dashboard/events",
    });
    removeFromQueue(event.id);
    toast.success(notified ? "نُشرت الفعالية وأُشعر المنظم" : "نُشرت الفعالية");
  };

  const handleReject = async (event: PendingEvent) => {
    const reason = rejectReason.trim();
    if (!reason) return;
    setBusy({ id: event.id, action: "reject" });
    const { error } = await supabase.from("events").update({ status: "rejected", rejection_reason: reason }).eq("id", event.id);
    if (error) {
      toast.error(describeError(error, "تعذّر رفض الفعالية. حاول مرة أخرى"));
      clearBusy(event.id);
      return;
    }
    const notified = await notifyOwner(event.organization?.owner_id, {
      title: "لم تُقبل فعاليتك",
      body: `لم تُقبل فعالية «${event.title_ar}». السبب: ${reason.replace(/[.،؛\s]+$/u, "")}. يمكنك تعديلها وإرسالها للمراجعة من جديد.`,
      link: "/dashboard/events",
    });
    removeFromQueue(event.id);
    setRejectingId(null);
    setRejectReason("");
    toast.success(notified ? "رُفضت الفعالية وأُرسل السبب للمنظم" : "رُفضت الفعالية وحُفظ السبب معها");
  };

  const toggleReject = (id: string) => {
    setRejectReason("");
    setRejectingId((current) => (current === id ? null : id));
  };

  const description = loading || loadError || events.length === 0
    ? undefined
    : `${countLabel(events.length, PENDING_FORMS)}${events.length > 1 ? "، الأقدم أولاً" : ""}`;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader title="مراجعة الفعاليات" description={description} />

        {loading ? (
          <div className="grid gap-6">
            {[1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-card shadow-soft" />)}
          </div>
        ) : loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState description={loadError} onRetry={load} />
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={CheckCircle}
              title="لا توجد فعاليات قيد المراجعة"
              description="راجعت كل ما وصل. تظهر الفعاليات الجديدة هنا عندما يرسلها المنظمون."
              action={<Button asChild size="sm" variant="outline" className="h-10 sm:h-9"><Link to="/admin/events">عرض جميع الفعاليات</Link></Button>}
            />
          </div>
        ) : (
          <div className="grid gap-6">
            <AnimatePresence>
              {events.map((event) => {
                const saving = busy?.id === event.id ? busy.action : null;
                const expanded = expandedId === event.id;
                const rejecting = rejectingId === event.id;
                const owner = event.organization ? owners[event.organization.owner_id] : "";
                return (
                  <motion.article key={event.id} layout="position" exit={{ opacity: 0, x: -100 }} className="min-w-0 rounded-2xl bg-card p-5 shadow-soft sm:p-6">
                    <div className="flex items-start gap-4">
                      {event.cover_image_url && (
                        <img src={event.cover_image_url} alt="" className="hidden h-24 w-36 flex-none rounded-xl object-cover sm:block" />
                      )}
                      <span className={cn("grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary", event.cover_image_url && "sm:hidden")}>
                        <Calendar className="h-[18px] w-[18px]" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-bold leading-6">{event.title_ar}</h3>
                        <p className="text-[13px] leading-5 text-muted-foreground">
                          {event.organization?.name || "مؤسسة غير معروفة"}
                          {owner && <>، المنظم <bdi>{owner}</bdi></>}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[13px] leading-5 text-muted-foreground">
                          <span className="flex items-center gap-1.5"><Calendar className={metaIcon} />{formatDate(event.start_date)}</span>
                          <span className="flex items-center gap-1.5"><MapPin className={metaIcon} />{event.is_online ? "أونلاين" : (event.venue_name || "غير محدد")}</span>
                          <span className="flex items-center gap-1.5"><Users className={metaIcon} />{event.max_attendees ? attendeesLabel(event.max_attendees) : "بلا حد أقصى"}</span>
                          <span className="flex items-center gap-1.5"><Tag className={metaIcon} />{categoryLabels[event.category] || event.category}</span>
                          <span className="flex items-center gap-1.5"><Ticket className={metaIcon} />{event.is_free ? "دخول مجاني" : "بتذاكر مدفوعة"}</span>
                          {event.created_at && <span className="flex items-center gap-1.5"><Clock className={metaIcon} />أُنشئت {sinceLabel(event.created_at)}</span>}
                        </div>
                      </div>
                    </div>

                    <AnimatePresence>
                      {expanded && event.description_ar && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <div id={`description-${event.id}`} className="mt-4 rounded-xl bg-muted/50 p-4">
                            <h4 className="mb-1 text-sm font-semibold">الوصف</h4>
                            <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{event.description_ar}</p>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <AnimatePresence>
                      {rejecting && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                          <div className="mt-4 space-y-3 rounded-xl bg-muted/50 p-4">
                            <div className="space-y-2">
                              <Label htmlFor={`reject-${event.id}`}>سبب الرفض</Label>
                              <Textarea
                                id={`reject-${event.id}`}
                                placeholder="مثال: الوصف لا يذكر برنامج الفعالية"
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                rows={3}
                                disabled={!!saving}
                                aria-describedby={`reject-hint-${event.id}`}
                              />
                              <p id={`reject-hint-${event.id}`} className="text-xs leading-[18px] text-muted-foreground">
                                يُحفظ السبب مع الفعالية، ونرسله للمنظم إشعاراً داخل المنصة فقط.
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button variant="destructive" size="sm" className="h-10 sm:h-9" onClick={() => handleReject(event)} disabled={!!saving || !rejectReason.trim()}>
                                {saving === "reject" && <Loader2 className="h-4 w-4 animate-spin" />}
                                تأكيد الرفض
                              </Button>
                              <Button variant="ghost" size="sm" className="h-10 sm:h-9" onClick={() => toggleReject(event.id)} disabled={!!saving}>
                                إلغاء
                              </Button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <Button variant="soft" size="sm" className="h-10 sm:h-9" onClick={() => handleApprove(event)} disabled={!!saving}>
                        {saving === "approve" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />} موافقة ونشر
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-10 text-destructive hover:text-destructive sm:h-9"
                        onClick={() => toggleReject(event.id)}
                        disabled={!!saving}
                        aria-expanded={rejecting}
                      >
                        <XCircle className="h-4 w-4" /> رفض
                      </Button>
                      <Button asChild variant="ghost" size="sm" className="h-10 sm:h-9">
                        <Link to={`/events/${event.id}`} target="_blank" rel="noopener noreferrer" title="تفتح صفحة الفعالية في تبويب جديد">
                          <Eye className="h-4 w-4" /> معاينة
                        </Link>
                      </Button>
                      {event.description_ar && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="ms-auto h-10 text-muted-foreground sm:h-9"
                          onClick={() => setExpandedId(expanded ? null : event.id)}
                          aria-expanded={expanded}
                          aria-controls={`description-${event.id}`}
                        >
                          {expanded ? <><ChevronUp className="h-4 w-4" /> إخفاء الوصف</> : <><ChevronDown className="h-4 w-4" /> عرض الوصف</>}
                        </Button>
                      )}
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default PendingEvents;
