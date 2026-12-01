import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, ScanLine } from "lucide-react";
import PageHeader from "@/components/app/PageHeader";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export type EventTab = "edit" | "guests" | "attendance" | "days" | "checkpoints" | "staff" | "featured-cards" | "heatmap";

export interface EventSummary {
  id: string;
  title_ar: string | null;
  status: string | null;
  type: string | null;
}

interface EventPageHeaderProps {
  eventId: string;
  // الصفحة الفرعية المعروضة الآن
  active: EventTab;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  // إن كانت الصفحة حمّلت الفعالية مسبقاً تمررها، وإلا يحمّلها الترويس بنفسه
  event?: Partial<EventSummary> | null;
}

const STATUS: Record<string, { label: string; tone: StatusTone }> = {
  draft: { label: "مسودة", tone: "neutral" },
  pending_review: { label: "قيد المراجعة", tone: "warning" },
  approved: { label: "معتمدة", tone: "success" },
  published: { label: "منشورة", tone: "success" },
  rejected: { label: "مرفوضة", tone: "danger" },
  completed: { label: "منتهية", tone: "neutral" },
  cancelled: { label: "ملغاة", tone: "danger" },
};

const TABS: { key: EventTab; label: string; privateOnly?: boolean }[] = [
  { key: "edit", label: "التفاصيل" },
  { key: "guests", label: "المدعوون", privateOnly: true },
  { key: "attendance", label: "الحضور" },
  { key: "days", label: "الأيام" },
  { key: "checkpoints", label: "البوابات" },
  { key: "staff", label: "الفريق" },
  { key: "featured-cards", label: "البطاقات الخاصة" },
  { key: "heatmap", label: "الخارطة الحرارية" },
];

/**
 * ترويس موحد لكل صفحات الفعالية الواحدة: اسمها وحالتها، وتبويبات تنقل بين صفحاتها
 * (التفاصيل، الحضور، البوابات…) دون الرجوع إلى القائمة في كل مرة.
 */
const EventPageHeader = ({ eventId, active, title, description, actions, event }: EventPageHeaderProps) => {
  const location = useLocation();
  const [loaded, setLoaded] = useState<Partial<EventSummary> | null>(null);

  useEffect(() => {
    if (event?.title_ar !== undefined && event?.status !== undefined) return;
    let alive = true;
    supabase
      .from("events")
      .select("id, title_ar, status, type")
      .eq("id", eventId)
      .maybeSingle()
      .then(({ data }) => alive && setLoaded((data as EventSummary) ?? null));
    return () => { alive = false; };
  }, [eventId, event?.title_ar, event?.status]);

  const info = { ...(loaded ?? {}), ...(event ?? {}) };
  const status = info.status ? STATUS[info.status] : null;
  // من دخل من لوحة الأدمن يرجع إليها
  const from = (location.state as { from?: string } | null)?.from;
  const base = `/dashboard/events/${eventId}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            {actions}
            <Button variant="outline" asChild>
              <Link to={`/dashboard/check-in?event=${eventId}`}><ScanLine className="h-4 w-4" /> تسجيل الحضور</Link>
            </Button>
          </>
        }
        eyebrow={
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] leading-5">
            <Link to={from || "/dashboard/events"} state={from ? { from } : undefined} className="relative after:absolute after:-inset-x-2 after:-inset-y-3 after:content-[''] inline-flex items-center gap-1.5 rounded-md font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ArrowRight className="h-4 w-4" /> {from ? "رجوع" : "جميع الفعاليات"}
            </Link>
            {info.title_ar && (
              <>
                <span className="text-muted-foreground/50">/</span>
                <span className="max-w-[18rem] truncate font-semibold text-foreground">{info.title_ar}</span>
              </>
            )}
            {status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
          </div>
        }
      />
      <nav aria-label="صفحات الفعالية" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0 [&::-webkit-scrollbar]:hidden">
        {TABS.filter((t) => !t.privateOnly || info.type === "private" || t.key === active).map((t) => (
          <Link
            key={t.key}
            to={`${base}/${t.key}`}
            state={from ? { from } : undefined}
            aria-current={t.key === active ? "page" : undefined}
            className={cn(
              "inline-flex h-9 flex-none items-center rounded-lg px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              t.key === active ? "bg-card font-semibold text-primary shadow-soft" : "text-[#4D4656] hover:bg-card/70",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
};

export default EventPageHeader;
