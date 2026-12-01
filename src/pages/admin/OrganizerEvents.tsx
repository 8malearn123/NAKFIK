import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import FilterTabs from "@/components/admin/FilterTabs";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import RowMenu, { RowMenuItem } from "@/components/admin/RowMenu";
import { EVENT_FORMS, INVITATION_FORMS, INVITATION_STATUS, countLabel, eventStatus, invitationBucket, loadErrorText } from "@/components/admin/labels";
import { fetchActivePlanNames, planLabel, toggleOrganizationActive, useOrganizerLogin } from "@/components/admin/organizers";
import { useQueryTab } from "@/components/admin/useQueryTab";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge from "@/components/app/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatNumber } from "@/lib/format";
import { ArrowRight, Building2, Calendar, CirclePause, CirclePlay, Eye, Loader2, LogIn, Mail, Plus } from "lucide-react";

interface OrgInfo {
  id: string;
  name: string;
  owner_id: string;
  is_active: boolean;
  subscription_plan: string;
}

interface EventRow {
  id: string;
  title_ar: string;
  status: string;
  start_date: string;
  venue_name: string | null;
  is_online: boolean;
  current_attendees_count: number;
  max_attendees: number | null;
}

interface InvitationRow {
  id: string;
  title: string;
  event_date: string;
  status: string;
}

const TABS = ["events", "invitations"] as const;

const BackLink = () => (
  <Link to="/admin/organizers" className="inline-flex min-h-10 items-center gap-1.5 text-[13px] font-semibold leading-5 text-primary hover:underline sm:min-h-0">
    <ArrowRight className="h-4 w-4" /> عودة للمنظمين
  </Link>
);

const OrganizerEvents = () => {
  const { id } = useParams();
  const { loginAs, busyKey: loginBusy } = useOrganizerLogin();
  const [tab, setTab] = useQueryTab("tab", TABS, "events");
  const [org, setOrg] = useState<OrgInfo | null>(null);
  const [planName, setPlanName] = useState<string | null>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [toggling, setToggling] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setState("loading");
    setPlanName(null);
    const [orgRes, eventRes, invitationRes] = await Promise.all([
      supabase
        .from("organizations")
        .select("id, name, owner_id, is_active, subscription_plan")
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("events")
        .select("id, title_ar, status, start_date, venue_name, is_online, current_attendees_count, max_attendees")
        .eq("organization_id", id)
        .order("created_at", { ascending: false }),
      supabase
        .from("private_invitations")
        .select("id, title, event_date, status")
        .eq("organization_id", id)
        .order("event_date", { ascending: false }),
    ]);
    // معرّف غير صالح في الرابط يعامل كمنظم غير موجود لا كعطل في التحميل
    if (orgRes.error?.code === "22P02" || (!orgRes.error && !orgRes.data)) {
      setState("missing");
      return;
    }
    const error = orgRes.error || eventRes.error || invitationRes.error;
    if (error || !orgRes.data) {
      setLoadError(loadErrorText(error));
      setState("error");
      return;
    }
    setOrg(orgRes.data);
    setEvents(eventRes.data ?? []);
    setInvitations(invitationRes.data ?? []);
    setState("ready");
    // اسم الباقة معلومة مكمّلة: غيابه يعرض الحقل القديم
    const plans = await fetchActivePlanNames([orgRes.data.owner_id]);
    setPlanName(plans.get(orgRes.data.owner_id) ?? null);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleActive = async () => {
    if (!org) return;
    const next = await toggleOrganizationActive(org, () => setToggling(true));
    setToggling(false);
    if (next === null) return;
    setOrg((prev) => (prev ? { ...prev, is_active: next } : prev));
  };

  if (state === "loading") {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <div className="h-14 w-72 max-w-full animate-pulse rounded-2xl bg-card shadow-soft" />
          <OpsRowsSkeleton rows={4} />
        </div>
      </AdminLayout>
    );
  }

  if (state !== "ready" || !org) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <PageHeader title="حسابات المنظمين" eyebrow={<BackLink />} />
          <div className="rounded-2xl bg-card shadow-soft">
            {state === "error" ? (
              <ErrorState description={loadError} onRetry={load} />
            ) : (
              <EmptyState
                icon={Building2}
                title="المنظم غير موجود"
                description="قد يكون الرابط قديماً أو حُذف الحساب."
                action={<Button asChild variant="outline" size="sm" className="h-10 sm:h-9"><Link to="/admin/organizers">عودة لقائمة المنظمين</Link></Button>}
              />
            )}
          </div>
        </div>
      </AdminLayout>
    );
  }

  const entering = loginBusy === org.id;
  // إنشاء الفعالية يبقى باسم هذا المنظم: الصفحة تتخطى اختيار المنظم
  const createEventPath = `/admin/events/create?org=${org.id}`;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          eyebrow={<BackLink />}
          title={org.name}
          description={
            <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <StatusBadge tone={org.is_active ? "success" : "danger"}>{org.is_active ? "نشط" : "موقوف"}</StatusBadge>
              <span>
                الباقة: <bdi>{planLabel(org.subscription_plan, planName)}</bdi>، {events.length ? countLabel(events.length, EVENT_FORMS) : "لا فعاليات"}، {invitations.length ? countLabel(invitations.length, INVITATION_FORMS) : "لا دعوات"}
              </span>
            </span>
          }
          actions={
            <>
              <Button onClick={() => loginAs(org)} disabled={entering}>
                {entering ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />} دخول كالمنظم
              </Button>
              <RowMenu label={`إجراءات أخرى على حساب ${org.name}`} busy={toggling} outlined>
                {org.is_active && (
                  <RowMenuItem asChild>
                    <Link to={createEventPath}><Plus className="h-4 w-4" /> إنشاء فعالية له</Link>
                  </RowMenuItem>
                )}
                <RowMenuItem onClick={handleToggleActive}>
                  {org.is_active ? <><CirclePause className="h-4 w-4" /> إيقاف الحساب</> : <><CirclePlay className="h-4 w-4" /> تفعيل الحساب</>}
                </RowMenuItem>
              </RowMenu>
            </>
          }
        />

        <FilterTabs
          label="محتوى حساب المنظم"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "events", label: "الفعاليات", count: events.length },
            { key: "invitations", label: "الدعوات الخاصة", count: invitations.length },
          ]}
        />

        {tab === "events" ? (
          events.length === 0 ? (
            <div className="rounded-2xl bg-card shadow-soft">
              <EmptyState
                icon={Calendar}
                title="لا توجد فعاليات لهذا المنظم"
                description={org.is_active ? undefined : "الحساب موقوف. فعّله أولاً لتنشئ فعالية له."}
                action={org.is_active ? (
                  <Button asChild variant="outline" size="sm" className="h-10 sm:h-9"><Link to={createEventPath}><Plus className="h-4 w-4" /> إنشاء فعالية له</Link></Button>
                ) : undefined}
              />
            </div>
          ) : (
            <Panel flush>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="ps-6">الفعالية</TableHead>
                    <TableHead className="hidden sm:table-cell">الموعد</TableHead>
                    <TableHead className="hidden xl:table-cell">المكان</TableHead>
                    <TableHead className="hidden xl:table-cell">الحضور</TableHead>
                    <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                    <TableHead className="w-14 pe-4 sm:pe-6 xl:w-auto"><span className="sr-only">إجراءات</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {events.map((e) => {
                    const badge = eventStatus(e.status);
                    const place = e.is_online ? "أونلاين" : (e.venue_name || "غير محدد");
                    const attendance = `${formatNumber(e.current_attendees_count)}${e.max_attendees ? ` من ${formatNumber(e.max_attendees)}` : "، بلا حد أقصى"}`;
                    return (
                      <TableRow key={e.id}>
                        <TableCell className="ps-6">
                          <p className="min-w-[9rem] font-semibold leading-[22px]">{e.title_ar}</p>
                          {/* الأعمدة المخفية على الشاشات الأضيق تُطوى تحت العنوان */}
                          <div className="mt-1 space-y-1 text-xs leading-[18px] text-muted-foreground xl:hidden">
                            <p>
                              <span className="sm:hidden">{formatDate(e.start_date)}، </span>
                              {place}
                            </p>
                            <p>الحضور: {attendance}</p>
                            <StatusBadge tone={badge.tone} className="sm:hidden">{badge.label}</StatusBadge>
                          </div>
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDate(e.start_date)}</TableCell>
                        <TableCell className="hidden xl:table-cell">{place}</TableCell>
                        <TableCell className="hidden whitespace-nowrap xl:table-cell">{attendance}</TableCell>
                        <TableCell className="hidden sm:table-cell"><StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></TableCell>
                        <TableCell className="pe-4 text-end sm:pe-6">
                          <Button asChild size="sm" variant="outline" className="h-10 w-10 px-0 xl:h-9 xl:w-auto xl:px-3">
                            <Link to={`/events/${e.id}`} target="_blank" rel="noopener noreferrer" aria-label={`عرض صفحة ${e.title_ar}`} title="تفتح صفحة الفعالية في تبويب جديد">
                              <Eye className="h-4 w-4" /> <span className="hidden xl:inline">عرض</span>
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Panel>
          )
        ) : invitations.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Mail}
              title="لا توجد دعوات خاصة لهذا المنظم"
              description="الدعوات ينشئها المنظم من لوحته. ادخل كالمنظم لتنشئ دعوة باسمه."
              action={
                <Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={() => loginAs(org, { to: "/dashboard/invitations" })} disabled={entering}>
                  {entering ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />} دخول كالمنظم
                </Button>
              }
            />
          </div>
        ) : (
          <Panel flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-6">الدعوة</TableHead>
                  <TableHead className="hidden sm:table-cell">الموعد</TableHead>
                  <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                  <TableHead className="w-14 pe-4 sm:pe-6 xl:w-auto"><span className="sr-only">إجراءات</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((inv) => {
                  const badge = INVITATION_STATUS[invitationBucket(inv)];
                  const opening = loginBusy === inv.id;
                  return (
                    <TableRow key={inv.id}>
                      <TableCell className="ps-6">
                        <p className="min-w-[9rem] font-semibold leading-[22px]">{inv.title}</p>
                        <div className="mt-1 space-y-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                          <p>{formatDate(inv.event_date)}</p>
                          <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                        </div>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDate(inv.event_date)}</TableCell>
                      <TableCell className="hidden sm:table-cell"><StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></TableCell>
                      <TableCell className="pe-4 text-end sm:pe-6">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-10 w-10 px-0 xl:h-9 xl:w-auto xl:px-3"
                          onClick={() => loginAs(org, { to: `/dashboard/invitations/${inv.id}`, busyKey: inv.id })}
                          disabled={opening}
                          aria-label={`دخول كالمنظم لفتح ${inv.title}`}
                          title="يفتح هذه الدعوة من حساب المنظم"
                        >
                          {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                          <span className="hidden xl:inline">دخول كالمنظم</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Panel>
        )}
      </div>
    </AdminLayout>
  );
};

export default OrganizerEvents;
