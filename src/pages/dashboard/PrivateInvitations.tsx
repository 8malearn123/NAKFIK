import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import InvitationCard from "@/components/invitations/InvitationCard";
import InvitationsWelcome from "@/components/invitations/InvitationsWelcome";
import { useInvitations } from "@/components/invitations/useInvitations";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { supabase } from "@/integrations/supabase/client";
import { guestCount, isEnded, type Inv } from "@/lib/invitations";

type View = "all" | "upcoming" | "draft" | "ended";
const VIEWS: [View, string][] = [["all", "الكل"], ["upcoming", "قادمة"], ["draft", "موقوفة"], ["ended", "منتهية"]];

const inView = (inv: Inv, view: View) =>
  view === "all" ||
  (view === "ended" && isEnded(inv)) ||
  (view === "draft" && inv.status === "draft" && !isEnded(inv)) ||
  (view === "upcoming" && inv.status !== "draft" && !isEnded(inv));

/** قائمة مناسبات الحساب. كل بطاقة تفتح صفحة المناسبة، وزرها يقول الخطوة التالية */
const PrivateInvitations = () => {
  const { effectiveOrganization } = useEffectiveUser();
  const { items, statsOf, state, reload } = useInvitations(effectiveOrganization?.id);
  const [view, setView] = useState<View>("all");

  const remove = async (inv: Inv) => {
    const total = statsOf(inv.id).total;
    const ok = await confirmAction({
      title: `حذف «${inv.title}»؟`,
      description: total ? `يُحذف معها ${guestCount(total)} وتتعطل روابط دعواتهم. لا يمكن التراجع.` : "لا يمكن التراجع عن الحذف.",
      confirmLabel: "حذف المناسبة",
      destructive: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("private_invitations").delete().eq("id", inv.id);
    if (error) return toast.error("تعذّر حذف المناسبة");
    toast.success("حُذفت المناسبة");
    reload();
  };

  // القادم الأقرب أولاً، ثم المنتهي الأحدث أولاً
  const visible = items
    .filter((inv) => inView(inv, view))
    .sort((a, b) => {
      const ea = isEnded(a), eb = isEnded(b);
      if (ea !== eb) return ea ? 1 : -1;
      const diff = new Date(a.event_date).getTime() - new Date(b.event_date).getTime();
      return ea ? -diff : diff;
    });
  const count = (v: View) => items.filter((inv) => inView(inv, v)).length;
  const loading = state === "loading" && !!effectiveOrganization;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="الدعوات الخاصة"
          description="مناسباتك في مكان واحد: الدعوات والردود والحضور"
          actions={items.length > 0 ? <Button asChild><Link to="/dashboard/invitations/new"><Plus className="h-4 w-4" /> مناسبة جديدة</Link></Button> : undefined}
        />

        {state === "error" ? (
          <div className="rounded-2xl bg-card shadow-soft"><ErrorState onRetry={reload} /></div>
        ) : loading ? (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />)}
          </div>
        ) : items.length === 0 ? (
          <InvitationsWelcome />
        ) : (
          <>
            <Tabs value={view} onValueChange={(v) => setView(v as View)}>
              <TabsList className="max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {VIEWS.filter(([key]) => key !== "draft" || count("draft") > 0).map(([key, label]) => (
                  <TabsTrigger key={key} value={key} className="gap-1.5">
                    {label}
                    <span className="text-xs font-normal text-muted-foreground">{count(key)}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((inv) => <InvitationCard key={inv.id} inv={inv} stats={statsOf(inv.id)} onDelete={remove} />)}
              {visible.length === 0 && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">لا توجد مناسبات في هذا التصنيف</p>}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default PrivateInvitations;
