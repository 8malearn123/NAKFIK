import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Loader2, MessageCircle, MessageSquare, RotateCcw, Send } from "lucide-react";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import Panel from "@/components/app/Panel";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { useTerms } from "@/hooks/useTerms";
import { supabase } from "@/integrations/supabase/client";
import { formatDateShort, formatNumber, formatTime } from "@/lib/format";
import { normalizePhone, whatsappUrl } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { explainFailure, fetchActiveMethod, messagesLabel, sendViaProvider, type SendMethod } from "./messaging";

interface LogRow {
  id: string;
  recipient_phone: string;
  recipient_name: string | null;
  type: string;
  channel: string;
  status: string;
  message: string | null;
  error_message: string | null;
  sent_at: string | null;
  created_at: string | null;
}

const PAGE = 50;

// رسالة يدوية: فتحنا المحادثة والإرسال الفعلي داخل واتساب، فلا وقت إرسال مؤكد لها
const isManual = (row: LogRow) => row.channel === "whatsapp" && row.status === "sent" && !row.sent_at;

const statusOf = (row: LogRow): { label: string; tone: StatusTone } => {
  if (row.status === "failed") return { label: "فشل الإرسال", tone: "danger" };
  if (isManual(row)) return { label: "فُتحت المحادثة", tone: "primary" };
  if (row.status === "sent") return { label: "تم الإرسال", tone: "success" };
  return { label: "قيد الانتظار", tone: "warning" };
};

const stamp = (value: string | null) => (value ? `${formatDateShort(value)}، ${formatTime(value)}` : "");

const ROW_GRID = "sm:grid sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-4";

const NotificationsLog = ({ onCompose }: { onCompose?: () => void }) => {
  const { effectiveUserId } = useEffectiveUser();
  const terms = useTerms();
  const [rows, setRows] = useState<LogRow[]>([]);
  // العدد الكلي في السجل، إن أعاده الخادم
  const [total, setTotal] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [limit, setLimit] = useState(PAGE);
  const [loadingMore, setLoadingMore] = useState(false);
  const [method, setMethod] = useState<SendMethod>("deeplink");
  const [openId, setOpenId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const request = useRef(0);

  const load = useCallback(async (size: number, more = false) => {
    // قبل معرفة الحساب يبقى الهيكل ظاهراً، فلا يُقال «لا توجد رسائل» ونحن لم نسأل بعد
    if (!effectiveUserId) return;
    const id = ++request.current;
    if (more) setLoadingMore(true);
    else setState("loading");
    const { data, error, count } = await supabase
      .from("notifications")
      .select("*", { count: "exact" })
      .eq("user_id", effectiveUserId)
      .order("created_at", { ascending: false })
      .limit(size);
    if (id !== request.current) return;
    setLoadingMore(false);
    if (error) {
      if (more) toast.error("تعذّر تحميل المزيد. حاول مرة أخرى");
      else setState("error");
      return;
    }
    setRows((data ?? []) as LogRow[]);
    setTotal(count ?? null);
    setLimit(size);
    setState("ready");
  }, [effectiveUserId]);

  useEffect(() => { load(PAGE); }, [load]);

  useEffect(() => {
    if (!effectiveUserId) return;
    let alive = true;
    fetchActiveMethod(effectiveUserId)
      .then((active) => { if (alive) setMethod(active); })
      .catch(() => { /* تبقى الطريقة اليدوية */ });
    return () => { alive = false; };
  }, [effectiveUserId]);

  const typeLabel = (type: string) =>
    type === "event_reminder" ? `تذكير ب${terms.theEvent}` : type === "registration_confirmation" ? (terms.privateOnly ? "تأكيد حضور" : "تأكيد تسجيل") : "رسالة مخصصة";

  const patchRow = (id: string, patch: Partial<LogRow>) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  // إعادة الإرسال اليدوية: المستخدم فتح المحادثة من جديد، فتنتقل الرسالة من «فشل» إلى «فُتحت المحادثة»
  const markReopened = (row: LogRow) => {
    if (row.status !== "failed") return;
    patchRow(row.id, { status: "sent", sent_at: null, error_message: null });
    supabase.from("notifications").update({ status: "sent", sent_at: null, error_message: null }).eq("id", row.id).then(() => {});
  };

  const resend = async (row: LogRow) => {
    const phone = normalizePhone(row.recipient_phone);
    if (!phone || !row.message) return;
    setRetryingId(row.id);
    const result = await sendViaProvider(phone, row.message, row.recipient_name);
    const patch = result.ok
      ? { status: "sent" as const, sent_at: new Date().toISOString(), error_message: null }
      : { error_message: result.reason };
    // النتيجة تظهر في الصفحة حتى لو تعذّر حفظها في السجل
    patchRow(row.id, patch);
    await supabase.from("notifications").update(patch).eq("id", row.id);
    setRetryingId(null);
    if (result.ok) toast.success("أُرسلت الرسالة");
    else toast.error(explainFailure(result.reason));
  };

  if (state === "loading") {
    return <div className="h-80 animate-pulse rounded-2xl bg-card shadow-soft" />;
  }

  if (state === "error") {
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <ErrorState title="تعذّر تحميل السجل" onRetry={() => load(limit)} />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <EmptyState
          icon={MessageSquare}
          title="لا توجد رسائل في السجل بعد"
          description="تظهر هنا كل رسالة ترسلها من تبويب إرسال إشعار، مع حالتها"
          action={onCompose && <Button onClick={onCompose}><Send className="w-4 h-4" /> إرسال إشعار</Button>}
        />
      </div>
    );
  }

  // الخادم يعيد آخر الرسائل فقط: العدد الظاهر ليس إجمالي السجل ما لم يكن أقل من حد الصفحة
  const hasMore = total != null ? total > rows.length : rows.length >= limit;
  const countLabel = hasMore
    ? total != null
      ? `آخر ${formatNumber(rows.length)} من ${messagesLabel(total)}`
      : `آخر ${formatNumber(rows.length)}`
    : messagesLabel(rows.length);

  return (
    <Panel flush title="سجل الإشعارات" description={countLabel}>
      <div className="hidden h-11 items-center gap-3 border-t border-border bg-[hsl(264_18%_98%)] px-6 text-xs font-medium text-muted-foreground sm:flex">
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-4">
          <span>المستلم</span>
          <span>النوع</span>
          <span>التاريخ</span>
        </div>
        <span className="w-[7.5rem] flex-none">الحالة</span>
        <span className="w-4 flex-none" />
      </div>

      <ul className="divide-y divide-border border-t border-border">
        {rows.map((row) => {
          const status = statusOf(row);
          const open = openId === row.id;
          const failed = row.status === "failed";
          const manualRow = isManual(row);
          const validPhone = normalizePhone(row.recipient_phone);
          const chatUrl = row.channel === "whatsapp" && row.message ? whatsappUrl(row.recipient_phone, row.message) : null;
          const retrying = retryingId === row.id;

          return (
            <li key={row.id}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`log-${row.id}`}
                onClick={() => setOpenId(open ? null : row.id)}
                className="flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6"
              >
                <span className={cn("block min-w-0 flex-1", ROW_GRID)}>
                  <span className="block min-w-0">
                    <span className="block truncate text-sm font-semibold leading-[22px]">
                      {row.recipient_name || <bdi dir="ltr">{row.recipient_phone}</bdi>}
                    </span>
                    {row.recipient_name && (
                      <span className="block truncate text-xs leading-[18px] text-muted-foreground"><bdi dir="ltr">{row.recipient_phone}</bdi></span>
                    )}
                  </span>
                  <span className="hidden truncate text-sm sm:block">{typeLabel(row.type)}</span>
                  <span className="block truncate text-xs leading-[18px] text-muted-foreground sm:text-sm sm:text-foreground">{stamp(row.created_at)}</span>
                </span>
                <span className="flex-none sm:w-[7.5rem]"><StatusBadge tone={status.tone}>{status.label}</StatusBadge></span>
                <ChevronDown className={cn("h-4 w-4 flex-none text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
              </button>

              {open && (
                <div id={`log-${row.id}`} className="px-4 pb-4 sm:px-6">
                  <div className="space-y-3 rounded-xl bg-muted/50 p-4">
                    {failed && (
                      <p className="rounded-lg bg-[#FBECEA] px-3 py-2 text-[13px] leading-5 text-[#B42F24]">
                        <span className="font-semibold">سبب الفشل: </span>{explainFailure(row.error_message)}
                      </p>
                    )}
                    {manualRow && (
                      <p className="text-[13px] leading-5 text-muted-foreground">
                        فتحنا المحادثة والرسالة مكتوبة. يكتمل الإرسال بضغطك زر الإرسال داخل واتساب، ولا يصلنا تأكيد بذلك.
                      </p>
                    )}

                    <dl className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
                      <div className="space-y-3">
                        <div>
                          <dt className="text-xs leading-[18px] text-muted-foreground">المستلم</dt>
                          <dd className="text-sm font-medium leading-[22px]">
                            {row.recipient_name && <span className="block">{row.recipient_name}</span>}
                            <bdi dir="ltr">{row.recipient_phone}</bdi>
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs leading-[18px] text-muted-foreground">النوع</dt>
                          <dd className="text-sm font-medium leading-[22px]">{typeLabel(row.type)}</dd>
                        </div>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-xs leading-[18px] text-muted-foreground">نص الرسالة</dt>
                        <dd className="whitespace-pre-wrap break-words text-sm leading-6">
                          {row.message || <span className="text-muted-foreground">لم يُحفظ نص هذه الرسالة.</span>}
                        </dd>
                      </div>
                    </dl>

                    {failed && row.channel === "whatsapp" && (
                      !row.message ? (
                        <p className="text-xs leading-[18px] text-muted-foreground">لا يمكن إعادة الإرسال من هنا لأن نص الرسالة غير محفوظ.</p>
                      ) : !validPhone ? (
                        <p className="text-xs leading-[18px] text-muted-foreground">رقم الجوال غير صالح. صحّحه في قائمة ال{terms.attendees} ثم أرسل من جديد.</p>
                      ) : method === "deeplink" ? (
                        <Button asChild>
                          {/* تحديث الصف بعد انتهاء الضغطة، حتى يفتح المتصفح الرابط قبل أن يتبدل الزر */}
                          <a href={chatUrl ?? "#"} target="_blank" rel="noreferrer" onClick={() => window.setTimeout(() => markReopened(row), 0)}>
                            <MessageCircle className="h-4 w-4" /> إعادة الإرسال من واتساب
                          </a>
                        </Button>
                      ) : (
                        <Button onClick={() => resend(row)} disabled={retrying}>
                          {retrying ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                          {retrying ? "جارٍ الإرسال" : "إعادة الإرسال"}
                        </Button>
                      )
                    )}
                    {manualRow && chatUrl && (
                      <Button asChild variant="outline" className="bg-card">
                        <a href={chatUrl} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> افتح المحادثة من جديد</a>
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {hasMore && (
        <div className="border-t border-border p-3 text-center">
          <Button variant="ghost" onClick={() => load(limit + PAGE, true)} disabled={loadingMore}>
            {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
            عرض رسائل أقدم
          </Button>
        </div>
      )}
    </Panel>
  );
};

export default NotificationsLog;
