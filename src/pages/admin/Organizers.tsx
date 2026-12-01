import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import RowMenu, { RowMenuItem } from "@/components/admin/RowMenu";
import { EVENT_FORMS, INVITATION_FORMS, ORGANIZER_FORMS, countLabel, loadErrorText } from "@/components/admin/labels";
import { fetchActivePlanNames, planLabel, toggleOrganizationActive, useOrganizerLogin } from "@/components/admin/organizers";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge from "@/components/app/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatNumber } from "@/lib/format";
import { Building2, CirclePause, CirclePlay, FolderOpen, Loader2, LogIn, Plus, Search } from "lucide-react";

interface OrgRow {
  id: string;
  name: string;
  owner_id: string;
  subscription_plan: string;
  is_active: boolean;
  created_at: string | null;
}

const HINT = "افتح فعاليات أي منظم ودعواته، أو ادخل كالمنظم لمتابعة حسابه";

const countBy = (rows: { organization_id: string }[] | null) => {
  const counts: Record<string, number> = {};
  (rows ?? []).forEach((r) => {
    counts[r.organization_id] = (counts[r.organization_id] || 0) + 1;
  });
  return counts;
};

const Organizers = () => {
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [eventCounts, setEventCounts] = useState<Record<string, number>>({});
  const [invitationCounts, setInvitationCounts] = useState<Record<string, number>>({});
  // اسم باقة الاشتراك النشط لكل مالك مؤسسة
  const [planNames, setPlanNames] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const { loginAs, busyKey: loginBusy } = useOrganizerLogin();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [orgRes, eventRes, invitationRes, plans] = await Promise.all([
      supabase
        .from("organizations")
        .select("id, name, owner_id, subscription_plan, is_active, created_at")
        .order("created_at", { ascending: false }),
      supabase.from("events").select("organization_id"),
      supabase.from("private_invitations").select("organization_id"),
      fetchActivePlanNames(),
    ]);
    const error = orgRes.error || eventRes.error || invitationRes.error;
    if (error) {
      setLoadError(loadErrorText(error));
      setLoading(false);
      return;
    }
    setOrgs(orgRes.data ?? []);
    setEventCounts(countBy(eventRes.data));
    setInvitationCounts(countBy(invitationRes.data));
    setPlanNames(plans);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleActive = async (org: OrgRow) => {
    const next = await toggleOrganizationActive(org, () => setBusyId(org.id));
    setBusyId(null);
    if (next === null) return;
    setOrgs((prev) => prev.map((o) => (o.id === org.id ? { ...o, is_active: next } : o)));
  };

  const q = search.trim().toLowerCase();
  const filtered = q ? orgs.filter((o) => o.name.toLowerCase().includes(q)) : orgs;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="حسابات المنظمين"
          description={orgs.length ? `${countLabel(orgs.length, ORGANIZER_FORMS)}، ${HINT}` : HINT}
        />

        {loading ? (
          <OpsRowsSkeleton rows={4} />
        ) : loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState description={loadError} onRetry={load} />
          </div>
        ) : orgs.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Building2}
              title="لا يوجد منظمون مسجلون حتى الآن"
              description="ادعُ أول منظم، وستظهر مؤسسته هنا بعد تفعيل حسابه."
              action={<Button asChild size="sm" className="h-10 sm:h-9"><Link to="/admin/users/invite"><Plus className="h-4 w-4" /> دعوة حساب</Link></Button>}
            />
          </div>
        ) : (
          <>
            <div className="relative w-full sm:w-80">
              <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="بحث باسم المؤسسة..."
                aria-label="بحث باسم المؤسسة"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="ps-10"
              />
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState
                  icon={Search}
                  title="لا توجد مؤسسات مطابقة"
                  description="تأكد من كتابة الاسم، أو اعرض كل المنظمين."
                  action={<Button size="sm" variant="outline" className="h-10 sm:h-9" onClick={() => setSearch("")}>عرض كل المنظمين</Button>}
                />
              </div>
            ) : (
              <Panel flush>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">المؤسسة</TableHead>
                      <TableHead className="hidden sm:table-cell">الفعاليات</TableHead>
                      <TableHead className="hidden sm:table-cell">الدعوات الخاصة</TableHead>
                      <TableHead className="hidden md:table-cell">الباقة</TableHead>
                      <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                      <TableHead className="hidden 2xl:table-cell">تاريخ التسجيل</TableHead>
                      <TableHead className="w-14 pe-4 sm:pe-6 xl:w-auto"><span className="sr-only">إجراءات</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((o) => {
                      const events = eventCounts[o.id] || 0;
                      const invitations = invitationCounts[o.id] || 0;
                      const plan = planLabel(o.subscription_plan, planNames.get(o.owner_id));
                      const detailsPath = `/admin/organizers/${o.id}/events`;
                      const entering = loginBusy === o.id;
                      const status = <StatusBadge tone={o.is_active ? "success" : "danger"}>{o.is_active ? "نشط" : "موقوف"}</StatusBadge>;
                      return (
                        <TableRow key={o.id}>
                          <TableCell className="ps-6">
                            <div className="flex items-start gap-3 2xl:items-center">
                              <span className="hidden h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary xl:grid">
                                <Building2 className="h-[18px] w-[18px]" />
                              </span>
                              <div className="min-w-0">
                                <Link to={detailsPath} className="block font-semibold leading-[22px] hover:text-primary hover:underline">{o.name}</Link>
                                {/* الأعمدة المخفية على الشاشات الأضيق تُطوى هنا تحت الاسم */}
                                <div className="space-y-1 text-xs leading-[18px] text-muted-foreground 2xl:hidden">
                                  <p className="sm:hidden">
                                    {events ? countLabel(events, EVENT_FORMS) : "لا فعاليات"}، {invitations ? countLabel(invitations, INVITATION_FORMS) : "لا دعوات"}
                                  </p>
                                  <p className="md:hidden">الباقة: <bdi>{plan}</bdi></p>
                                  {o.created_at && <p>سُجّلت في {formatDate(o.created_at)}</p>}
                                  <div className="pt-0.5 sm:hidden">{status}</div>
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">{formatNumber(events)}</TableCell>
                          <TableCell className="hidden sm:table-cell">{formatNumber(invitations)}</TableCell>
                          <TableCell className="hidden whitespace-nowrap md:table-cell"><bdi>{plan}</bdi></TableCell>
                          <TableCell className="hidden sm:table-cell">{status}</TableCell>
                          <TableCell className="hidden whitespace-nowrap text-muted-foreground 2xl:table-cell">{o.created_at ? formatDate(o.created_at) : "—"}</TableCell>
                          <TableCell className="pe-4 sm:pe-6">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button size="sm" variant="outline" className="hidden xl:inline-flex" onClick={() => loginAs(o)} disabled={entering}>
                                {entering ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />} دخول كالمنظم
                              </Button>
                              <RowMenu label={`إجراءات ${o.name}`} busy={busyId === o.id || entering}>
                                <RowMenuItem asChild>
                                  <Link to={detailsPath}><FolderOpen className="h-4 w-4" /> الفعاليات والدعوات</Link>
                                </RowMenuItem>
                                <RowMenuItem className="xl:hidden" onClick={() => loginAs(o)}>
                                  <LogIn className="h-4 w-4" /> دخول كالمنظم
                                </RowMenuItem>
                                <DropdownMenuSeparator />
                                <RowMenuItem onClick={() => handleToggleActive(o)}>
                                  {o.is_active ? <><CirclePause className="h-4 w-4" /> إيقاف الحساب</> : <><CirclePlay className="h-4 w-4" /> تفعيل الحساب</>}
                                </RowMenuItem>
                              </RowMenu>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Panel>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default Organizers;
