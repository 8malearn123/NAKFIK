import { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, CalendarX2 } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import EventPageHeader, { type EventTab } from "@/components/dashboard/EventPageHeader";
import { Button } from "@/components/ui/button";
import type { EventPageState, EventRow } from "@/hooks/useEventPage";

interface EventPageShellProps {
  /** ناتج useEventPage */
  page: EventPageState;
  eventId: string | undefined;
  active: EventTab;
  title: string;
  description?: React.ReactNode;
  /** أزرار الصفحة: تظهر بعد اكتمال التحميل فقط، فلا يُضاف شيء لفعالية غير موجودة */
  actions?: React.ReactNode;
  /** تحميل بيانات الصفحة نفسها */
  loading?: boolean;
  /** تعذّر تحميل بيانات الصفحة */
  error?: boolean;
  onRetry?: () => void;
  skeleton?: React.ReactNode;
  /** في الصفحة تعديلات لم تُحفظ: نسأل قبل مغادرتها */
  unsavedChanges?: boolean;
  children: (event: EventRow) => React.ReactNode;
}

/**
 * الهيكل المشترك لصفحات الفعالية الواحدة: الترويس بتبويباته، ثم حالة واحدة واضحة:
 * الفعالية غير موجودة، تعذّر التحميل، جارٍ التحميل، أو محتوى الصفحة.
 */
const EventPageShell = ({
  page, eventId, active, title, description, actions, loading = false, error = false, onRetry, skeleton, unsavedChanges = false, children,
}: EventPageShellProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  // من دخل من لوحة الأدمن يرجع إليها
  const from = (location.state as { from?: string } | null)?.from;

  // إغلاق التبويب أو تحديث الصفحة وفيها تعديلات لم تُحفظ
  useEffect(() => {
    if (!unsavedChanges) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsavedChanges]);

  // روابط التنقل داخل الصفحة (التبويبات، الرجوع، القائمة الجانبية) تسأل أولاً إن وُجدت تعديلات
  const guardLinks = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!unsavedChanges || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
    if (!link || link.target === "_blank" || link.origin !== window.location.origin) return;
    const to = `${link.pathname}${link.search}${link.hash}`;
    if (to === `${location.pathname}${location.search}${location.hash}`) return;
    // الرابط نفسه يرى الإلغاء فلا ينتقل، وننتقل نحن بعد التأكيد
    e.preventDefault();
    confirmAction({
      title: "مغادرة الصفحة دون حفظ؟",
      description: "لديك تعديلات لم تُحفظ، وستفقدها إن غادرت الآن.",
      confirmLabel: "مغادرة دون حفظ",
      cancelLabel: "البقاء في الصفحة",
      destructive: true,
    }).then((leave) => {
      if (leave) navigate(to, { state: location.state });
    });
  };

  const missing = page.notFound || !eventId;
  const failed = !missing && (page.error || error);
  const pending = !missing && !failed && (page.loading || loading || !page.event);
  const backTo = from || "/dashboard/events";
  const retry = () => {
    if (page.error) page.reload();
    onRetry?.();
  };

  // الغلاف نفسه في كل الحالات حتى لا يُعاد تركيب القائمة الجانبية عند تبدّل الحالة
  return (
    <div className="contents" onClickCapture={guardLinks}>
      <DashboardLayout>
        <div className="space-y-6">
          {missing || !eventId ? (
            <>
              <PageHeader
                title={title}
                eyebrow={
                  <Link to={backTo} className="inline-flex items-center gap-1.5 text-[13px] font-semibold leading-5 text-muted-foreground transition-colors hover:text-foreground">
                    <ArrowRight className="h-4 w-4" /> {from ? "رجوع" : "جميع الفعاليات"}
                  </Link>
                }
              />
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState
                  icon={CalendarX2}
                  title="الفعالية غير موجودة"
                  description="قد يكون الرابط غير صحيح، أو حُذفت الفعالية، أو أنها تتبع حساباً آخر."
                  action={<Button asChild><Link to={backTo}>{from ? "رجوع" : "العودة إلى فعالياتي"}</Link></Button>}
                />
              </div>
            </>
          ) : (
            <>
              <EventPageHeader
                eventId={eventId}
                active={active}
                title={title}
                description={description}
                actions={!failed && !pending ? actions : undefined}
                // قيم فارغة أثناء التحميل تمنع الترويس من جلب الفعالية مرة ثانية بنفسه
                event={page.event ?? { title_ar: null, status: null, type: active === "guests" ? "private" : null }}
              />
              {failed ? (
                <div className="rounded-2xl bg-card shadow-soft">
                  <ErrorState onRetry={retry} />
                </div>
              ) : pending || !page.event ? (
                skeleton ?? <div className="h-80 animate-pulse rounded-2xl bg-card shadow-soft" />
              ) : (
                children(page.event)
              )}
            </>
          )}
        </div>
      </DashboardLayout>
    </div>
  );
};

export default EventPageShell;
