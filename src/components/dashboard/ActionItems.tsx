import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FileEdit,
  Flame,
  Hourglass,
} from "lucide-react";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import Panel from "@/components/app/Panel";
import { useOrganizerOrg } from "@/components/events-admin/useOrganizerOrg";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { actionItemLink, deriveActionItems, type ActionItem, type ActionSourceEvent, type ActionType } from "@/lib/actionItems";
import { describeError } from "@/lib/errors";

// قسم "الإجراءات المطلوبة": مستنتج من بيانات فعاليات المنظّم الفعلية.
// وجهة كل إجراء في actionItemLink حتى يفتح الصفحة التي يُنجز فيها.

const typeMeta: Record<
  ActionType,
  { icon: typeof ClipboardList; color: string; title: string; desc: (i: ActionItem) => string; cta: (i: ActionItem) => string }
> = {
  pendingReview: {
    icon: Hourglass,
    color: "bg-[#FDF3E3] text-[#9A5F12]",
    title: "فعالية بانتظار المراجعة",
    desc: (i) => `«${i.eventTitle}» قيد مراجعة فريق نكفيك`,
    cta: () => "متابعة المراجعة",
  },
  draft: {
    icon: FileEdit,
    color: "bg-[#F1EFF4] text-[#5F5968]",
    title: "مسودة لم تُنشر",
    desc: (i) => `«${i.eventTitle}» ما زالت مسودة. أكملها وأرسلها للمراجعة`,
    cta: () => "إكمال الفعالية",
  },
  startingSoon: {
    icon: Clock3,
    color: "bg-secondary text-primary",
    title: "فعالية اقترب موعدها",
    desc: (i) =>
      i.eventType === "private"
        ? `«${i.eventTitle}» تبدأ ${i.detail}. جهّز قائمة المدعوين ونقاط الدخول`
        : `«${i.eventTitle}» تبدأ ${i.detail}. راجع المسجلين وجهّز نقاط الدخول`,
    cta: (i) => (i.eventType === "private" ? "تجهيز المدعوين" : "متابعة الحضور"),
  },
  almostFull: {
    icon: Flame,
    color: "bg-[#FDF3E3] text-[#9A5F12]",
    title: "المقاعد توشك على الامتلاء",
    desc: (i) => `«${i.eventTitle}» وصلت إلى ${i.detail} من سعتها`,
    cta: () => "مراجعة السعة",
  },
  soldOut: {
    icon: AlertTriangle,
    color: "bg-[#FBECEA] text-[#B42F24]",
    title: "نفدت التذاكر",
    desc: (i) => `«${i.eventTitle}» اكتملت مقاعدها. تستطيع زيادة السعة`,
    cta: () => "زيادة المقاعد",
  },
};

const ActionItems = () => {
  const { organization, resolving } = useOrganizerOrg();
  const [items, setItems] = useState<ActionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const organizationId = organization?.id;

  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    setLoading(true);
    setFailed(false);
    supabase
      .from("events")
      .select("id, title_ar, status, type, start_date, max_attendees, current_attendees_count")
      .eq("organization_id", organizationId)
      .order("start_date", { ascending: true })
      .limit(30)
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) {
          // فشل التحميل لا يُعرض على أنه «لا توجد إجراءات»
          describeError(error);
          setFailed(true);
        } else {
          setItems(deriveActionItems((data || []) as ActionSourceEvent[]));
        }
        setLoading(false);
      });
    return () => { alive = false; };
  }, [organizationId, reloadKey]);

  // حساب بلا مؤسسة ليس له فعاليات: لا ننتظر تحميلاً لن يبدأ
  const waiting = resolving || (!!organization && loading);

  return (
    <Panel
      title="الإجراءات المطلوبة"
      actions={
        !waiting && !failed && items.length > 0 ? (
          <span className="grid h-6 min-w-[24px] flex-none place-items-center rounded-full bg-[#FDF3E3] px-1.5 text-xs font-semibold text-[#9A5F12]">{items.length}</span>
        ) : undefined
      }
    >
      {waiting ? (
        <div className="space-y-3">
          {[1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/60" />)}
        </div>
      ) : failed ? (
        <ErrorState title="تعذّر تحميل الإجراءات المطلوبة" onRetry={() => setReloadKey((k) => k + 1)} />
      ) : items.length > 0 ? (
        <div className="divide-y divide-border">
          {items.map((item, i) => {
            const meta = typeMeta[item.type];
            return (
              <div key={`${item.type}-${item.eventId}-${i}`} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <span className={`grid h-9 w-9 flex-none place-items-center rounded-[10px] ${meta.color}`}>
                  <meta.icon className="h-[17px] w-[17px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold leading-[22px]">{meta.title}</p>
                  <p className="text-xs leading-[18px] text-muted-foreground sm:truncate">{meta.desc(item)}</p>
                </div>
                <Button asChild variant="outline" size="sm" className="h-10 flex-none sm:h-9">
                  <Link to={actionItemLink(item)}>{meta.cta(item)}</Link>
                </Button>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={CheckCircle2}
          title="لا توجد إجراءات مطلوبة حالياً"
          description="كل شيء تحت السيطرة"
          action={<Button asChild variant="outline" size="sm" className="h-10 sm:h-9"><Link to="/dashboard/events">عرض الفعاليات</Link></Button>}
        />
      )}
    </Panel>
  );
};

export default ActionItems;
