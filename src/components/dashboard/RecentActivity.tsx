import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  CalendarPlus,
  ChevronLeft,
  Pencil,
  Send,
  Ticket,
  UserCheck,
} from "lucide-react";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import Panel from "@/components/app/Panel";
import { useOrganizerOrg } from "@/components/events-admin/useOrganizerOrg";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatRelativeTime } from "@/lib/relativeTime";

// قسم "آخر الأنشطة": مبني من سجلات النظام الفعلية (قراءة فقط):
// إنشاء وتحديث الفعاليات، التسجيلات، الحضور، والدعوات الخاصة.
// كل نشاط يفتح الصفحة التي يُتابَع منها: الحضور للتسجيلات، وتفاصيل الفعالية لإنشائها وتحديثها.

type ActivityType = "create" | "update" | "ticket" | "checkin" | "invite";

interface ActivityItem {
  type: ActivityType;
  time: Date;
  desc: string;
  to: string;
}

const typeMeta: Record<ActivityType, { icon: typeof Activity; title: string }> = {
  create: { icon: CalendarPlus, title: "إنشاء فعالية جديدة" },
  update: { icon: Pencil, title: "تحديث فعالية" },
  ticket: { icon: Ticket, title: "تسجيل جديد" },
  checkin: { icon: UserCheck, title: "تسجيل حضور" },
  invite: { icon: Send, title: "دعوة خاصة" },
};

const RecentActivity = () => {
  const { organization, resolving } = useOrganizerOrg();
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const organizationId = organization?.id;

  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    setLoading(true);
    setFailed(false);
    const load = async () => {
      const [evtsRes, regsRes, invsRes] = await Promise.all([
        supabase
          .from("events")
          .select("id, title_ar, created_at, updated_at")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false })
          .limit(10),
        supabase
          .from("registrations")
          .select("event_id, created_at, checked_in_at, events!inner(title_ar, organization_id)")
          .eq("events.organization_id", organizationId)
          .order("created_at", { ascending: false })
          .limit(15),
        supabase
          .from("private_invitations" as any)
          .select("title, created_at")
          .eq("organization_id", organizationId)
          .order("created_at", { ascending: false })
          .limit(5),
      ]);
      if (!alive) return;

      // الفعاليات مصدر القسم الأساسي: تعذّر تحميلها خطأ يُعرض، لا قائمة فارغة
      if (evtsRes.error) {
        describeError(evtsRes.error);
        setFailed(true);
        setLoading(false);
        return;
      }

      const acts: ActivityItem[] = [];

      (evtsRes.data || []).forEach((e: any) => {
        const to = `/dashboard/events/${e.id}/edit`;
        if (e.created_at)
          acts.push({ type: "create", time: new Date(e.created_at), desc: e.title_ar, to });
        // نعتبره تحديثاً فقط إذا اختلف عن وقت الإنشاء بأكثر من دقيقة
        if (
          e.updated_at &&
          e.created_at &&
          new Date(e.updated_at).getTime() - new Date(e.created_at).getTime() > 60_000
        )
          acts.push({ type: "update", time: new Date(e.updated_at), desc: e.title_ar, to });
      });

      (regsRes.data || []).forEach((r: any) => {
        // تسجيلات فعاليات هذه المؤسسة فقط، حتى لو لم يطبّق المصدر الفلتر المضمَّن
        if (!r.event_id || (r.events?.organization_id && r.events.organization_id !== organizationId)) return;
        const title = r.events?.title_ar || "";
        const to = `/dashboard/events/${r.event_id}/attendance`;
        if (r.created_at)
          acts.push({ type: "ticket", time: new Date(r.created_at), desc: title, to });
        if (r.checked_in_at)
          acts.push({ type: "checkin", time: new Date(r.checked_in_at), desc: title, to });
      });

      (invsRes.data || []).forEach((inv: any) => {
        if (inv.created_at)
          acts.push({ type: "invite", time: new Date(inv.created_at), desc: inv.title || "", to: "/dashboard/invitations" });
      });

      acts.sort((a, b) => b.time.getTime() - a.time.getTime());
      setItems(acts.slice(0, 8));
      setLoading(false);
    };
    load();
    return () => { alive = false; };
  }, [organizationId, reloadKey]);

  const now = new Date();
  // حساب بلا مؤسسة ليس له أنشطة: لا ننتظر تحميلاً لن يبدأ
  const waiting = resolving || (!!organization && loading);

  return (
    <Panel title="آخر الأنشطة">
      {waiting ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/60" />)}
        </div>
      ) : failed ? (
        <ErrorState title="تعذّر تحميل آخر الأنشطة" onRetry={() => setReloadKey((k) => k + 1)} />
      ) : items.length > 0 ? (
        <ul className="divide-y divide-border">
          {items.map((item, i) => {
            const meta = typeMeta[item.type];
            return (
              <li key={i} className="py-1 first:pt-0 last:pb-0">
                {/* الصف نفسه في «الفعاليات القادمة»: كله رابط، وسهم في آخره */}
                <Link
                  to={item.to}
                  className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
                    <meta.icon className="h-[17px] w-[17px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold leading-[22px]">{meta.title}</span>
                    <span className="block truncate text-xs leading-[18px] text-muted-foreground">{item.desc}</span>
                  </span>
                  <span className="flex-none text-xs leading-[18px] text-muted-foreground">{formatRelativeTime(item.time, now)}</span>
                  <ChevronLeft className="h-4 w-4 flex-none text-muted-foreground transition-transform group-hover:-translate-x-0.5" />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={Activity}
          title="لا توجد أنشطة بعد"
          action={<Button asChild size="sm" className="h-10 sm:h-9"><Link to="/dashboard/events/create">إنشاء فعالية</Link></Button>}
        />
      )}
    </Panel>
  );
};

export default RecentActivity;
