import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import AdminLayout from "@/components/admin/AdminLayout";
import FilterTabs, { type FilterTab } from "@/components/admin/FilterTabs";
import OpsDetailSheet, { OpsFact, OpsFacts, OpsSheetSection } from "@/components/admin/OpsDetailSheet";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import RowMenu, { RowMenuItem } from "@/components/admin/RowMenu";
import { INVITATION_STATUS, invitationBucket, loadErrorText, type InvitationBucket } from "@/components/admin/labels";
import { useOrganizerLogin } from "@/components/admin/organizers";
import { useQueryTab } from "@/components/admin/useQueryTab";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import RsvpBar from "@/components/app/RsvpBar";
import StatusBadge from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeError } from "@/lib/errors";
import { formatDate, formatNumber, formatTime, guestsObject, percent } from "@/lib/format";
import { Eye, Loader2, LogIn, Mail, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";

interface GuestLite {
  id: string;
  rsvp_status: string;
  checked_in_at: string | null;
}

interface InvitationRow {
  id: string;
  title: string;
  event_date: string;
  status: string;
  organization_id: string;
  host_name: string | null;
  venue_name: string | null;
  venue_address: string | null;
  private_invitation_guests: GuestLite[] | null;
}

interface OrgLite {
  id: string;
  name: string;
  owner_id: string;
}

const STATUS_TABS = ["all", "active", "draft", "ended", "cancelled"] as const;
type StatusTab = (typeof STATUS_TABS)[number];
const BUCKETS: InvitationBucket[] = ["active", "draft", "ended", "cancelled"];

const UNKNOWN_ORG = "مؤسسة غير معروفة";

const statsOf = (guests: GuestLite[]) => {
  const confirmed = guests.filter((g) => g.rsvp_status === "confirmed").length;
  const declined = guests.filter((g) => g.rsvp_status === "declined").length;
  return {
    total: guests.length,
    confirmed,
    declined,
    waiting: guests.length - confirmed - declined,
    attended: guests.filter((g) => g.checked_in_at).length,
  };
};

const AdminPrivateInvitations = () => {
  const [items, setItems] = useState<InvitationRow[]>([]);
  const [orgs, setOrgs] = useState<Map<string, OrgLite>>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useQueryTab<StatusTab>("status", STATUS_TABS, "all");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // الدعوة المعروضة في لوحة التفاصيل. تبقى محفوظة بعد الإغلاق حتى لا تفرغ اللوحة وهي تنزلق
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { loginAs, busyKey: loginBusy } = useOrganizerLogin();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    // المؤسسات تُقرأ في استعلام مستقل وتُربط هنا: لا علاقة معرّفة في قاعدة البيانات بين الدعوة ومؤسستها
    const [invitationRes, orgRes] = await Promise.all([
      supabase
        .from("private_invitations")
        .select("id, title, event_date, status, organization_id, host_name, venue_name, venue_address, private_invitation_guests(id, rsvp_status, checked_in_at)")
        .order("created_at", { ascending: false }),
      supabase.from("organizations").select("id, name, owner_id"),
    ]);
    const error = invitationRes.error || orgRes.error;
    if (error) {
      setLoadError(loadErrorText(error));
      setLoading(false);
      return;
    }
    setItems((invitationRes.data ?? []) as unknown as InvitationRow[]);
    setOrgs(new Map((orgRes.data ?? []).map((o) => [o.id, o])));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(
    () =>
      items.map((inv) => ({
        inv,
        org: orgs.get(inv.organization_id) ?? null,
        bucket: invitationBucket(inv),
        stats: statsOf(inv.private_invitation_guests ?? []),
      })),
    [items, orgs],
  );
  type Row = (typeof rows)[number];

  const tabs: FilterTab<StatusTab>[] = [
    { key: "all", label: "الكل", count: rows.length },
    ...BUCKETS.map((key) => ({ key, label: INVITATION_STATUS[key].label, count: rows.filter((r) => r.bucket === key).length })),
  ];

  const q = search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (status !== "all" && r.bucket !== status) return false;
    return !q || r.inv.title.toLowerCase().includes(q) || (r.org?.name || "").toLowerCase().includes(q);
  });
  const filtersActive = q !== "" || status !== "all";
  const resetFilters = () => {
    setSearch("");
    setStatus("all");
  };

  const openDetails = (row: Row) => {
    setDetailsId(row.inv.id);
    setDetailsOpen(true);
  };

  // يفتح صفحة الدعوة نفسها في لوحة المنظم
  const enterAsOrganizer = (row: Row) => loginAs(row.org, { to: `/dashboard/invitations/${row.inv.id}`, busyKey: row.inv.id });

  const remove = async (row: Row) => {
    const { inv, stats } = row;
    const ok = await confirmAction({
      title: `حذف دعوة «${inv.title}»؟`,
      description: stats.total > 0
        ? `تضم هذه الدعوة ${guestsObject(stats.total)}، وحذفها يحذف بيانات المدعوين وردودهم ويعطّل روابط الدعوة. لا يمكن التراجع عن الحذف.`
        : "لا مدعوين في هذه الدعوة. تُحذف نهائياً ولا يمكن التراجع عن الحذف.",
      confirmLabel: "حذف الدعوة",
      destructive: true,
    });
    if (!ok) return;
    setDeletingId(inv.id);
    const { error } = await supabase.from("private_invitations").delete().eq("id", inv.id);
    setDeletingId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف الدعوة. حاول مرة أخرى"));
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== inv.id));
    toast.success(`حُذفت دعوة «${inv.title}»`);
  };

  const details = rows.find((r) => r.inv.id === detailsId) ?? null;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader title="الدعوات الخاصة" description="كل الدعوات الخاصة التي أنشأها المنظمون على المنصة" />

        {loading ? (
          <OpsRowsSkeleton />
        ) : loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState description={loadError} onRetry={load} />
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState icon={Mail} title="لا توجد دعوات خاصة بعد" description="تظهر هنا دعوات المنظمين عند إنشائها." />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2.5">
              <FilterTabs label="حالة الدعوة" tabs={tabs} value={status} onChange={setStatus} />
              <div className="relative w-full sm:ms-auto sm:w-72">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="بحث باسم الدعوة أو المنظم..."
                  aria-label="بحث في الدعوات"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="ps-10"
                />
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState
                  icon={Search}
                  title="لا توجد دعوات مطابقة"
                  description="جرّب تبويباً آخر أو غيّر نص البحث."
                  action={filtersActive ? <Button size="sm" variant="outline" className="h-10 sm:h-9" onClick={resetFilters}>عرض كل الدعوات</Button> : undefined}
                />
              </div>
            ) : (
              <Panel flush>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">الدعوة</TableHead>
                      <TableHead className="hidden lg:table-cell">المنظم</TableHead>
                      <TableHead className="hidden sm:table-cell">الموعد</TableHead>
                      <TableHead className="hidden xl:table-cell">مؤكدون</TableHead>
                      <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                      <TableHead className="w-14 pe-4 sm:pe-6"><span className="sr-only">إجراءات</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((row) => {
                      const { inv, org, stats } = row;
                      const badge = INVITATION_STATUS[row.bucket];
                      const orgPath = org ? `/admin/organizers/${org.id}/events?tab=invitations` : null;
                      const confirmedLine = stats.total === 0 ? "لا مدعوين بعد" : `مؤكدون ${formatNumber(stats.confirmed)} من ${formatNumber(stats.total)}`;
                      return (
                        <TableRow key={inv.id}>
                          <TableCell className="ps-6">
                            <button
                              type="button"
                              onClick={() => openDetails(row)}
                              className="min-w-[9rem] rounded-sm text-start font-semibold leading-[22px] hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {inv.title}
                            </button>
                            {/* الأعمدة المخفية على الشاشات الأضيق تُطوى تحت العنوان ليبقى زر الإجراءات ظاهراً */}
                            <div className="mt-0.5 space-y-1 text-xs leading-[18px] text-muted-foreground xl:hidden">
                              <p className="lg:hidden">{org?.name || UNKNOWN_ORG}</p>
                              <p>
                                <span className="sm:hidden">{formatDate(inv.event_date)}، </span>
                                {confirmedLine}
                              </p>
                              <StatusBadge tone={badge.tone} className="sm:hidden">{badge.label}</StatusBadge>
                            </div>
                          </TableCell>
                          <TableCell className="hidden lg:table-cell">
                            {org && orgPath ? (
                              <Link to={orgPath} className="hover:text-primary hover:underline">{org.name}</Link>
                            ) : (
                              <span className="text-muted-foreground">{UNKNOWN_ORG}</span>
                            )}
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDate(inv.event_date)}</TableCell>
                          <TableCell className="hidden xl:table-cell">
                            {stats.total === 0 ? (
                              <span className="whitespace-nowrap text-xs text-muted-foreground">لا مدعوين بعد</span>
                            ) : (
                              <div className="flex w-40 flex-col gap-1.5">
                                <span className="text-xs leading-[18px] text-muted-foreground">
                                  <b className="text-sm font-bold text-foreground">{formatNumber(stats.confirmed)}</b> من {formatNumber(stats.total)}
                                </span>
                                <div className="h-1.5 overflow-hidden rounded-full bg-[#EFEDF2]">
                                  <div className="h-full rounded-full bg-primary" style={{ width: `${percent(stats.confirmed, stats.total)}%` }} />
                                </div>
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                          </TableCell>
                          <TableCell className="pe-4 text-end sm:pe-6">
                            <RowMenu label={`إجراءات ${inv.title}`} busy={deletingId === inv.id || loginBusy === inv.id}>
                              <RowMenuItem onClick={() => openDetails(row)}><Eye className="h-4 w-4" /> عرض التفاصيل</RowMenuItem>
                              <RowMenuItem disabled={!org} onClick={() => enterAsOrganizer(row)}><LogIn className="h-4 w-4" /> دخول كالمنظم</RowMenuItem>
                              <DropdownMenuSeparator />
                              <RowMenuItem destructive onClick={() => remove(row)}><Trash2 className="h-4 w-4" /> حذف</RowMenuItem>
                            </RowMenu>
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

        {details && (
          <OpsDetailSheet
            open={detailsOpen}
            onOpenChange={setDetailsOpen}
            title={details.inv.title}
            badge={<StatusBadge tone={INVITATION_STATUS[details.bucket].tone}>{INVITATION_STATUS[details.bucket].label}</StatusBadge>}
            description={details.org?.name || UNKNOWN_ORG}
            footer={
              <Button onClick={() => enterAsOrganizer(details)} disabled={!details.org || loginBusy === details.inv.id}>
                {loginBusy === details.inv.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />} دخول كالمنظم
              </Button>
            }
          >
            <OpsSheetSection title="الردود">
              {details.stats.total === 0 ? (
                <p className="rounded-xl bg-muted/50 px-4 py-3 text-[13px] leading-5 text-muted-foreground">لم يُضف مدعوون إلى هذه الدعوة بعد.</p>
              ) : (
                <>
                  <RsvpBar confirmed={details.stats.confirmed} declined={details.stats.declined} total={details.stats.total} />
                  <OpsFacts>
                    <OpsFact label="المدعوون">{formatNumber(details.stats.total)}</OpsFact>
                    <OpsFact label="مؤكدون">{formatNumber(details.stats.confirmed)}</OpsFact>
                    <OpsFact label="معتذرون">{formatNumber(details.stats.declined)}</OpsFact>
                    <OpsFact label="بانتظار الرد">{formatNumber(details.stats.waiting)}</OpsFact>
                    <OpsFact label="حضروا">{formatNumber(details.stats.attended)}</OpsFact>
                  </OpsFacts>
                </>
              )}
            </OpsSheetSection>
            <OpsSheetSection title="الموعد والمكان">
              <OpsFacts>
                <OpsFact label="الموعد">{formatDate(details.inv.event_date)}، {formatTime(details.inv.event_date)}</OpsFact>
                <OpsFact label="المكان">{[details.inv.venue_name, details.inv.venue_address].filter(Boolean).join("، ") || "لم يُحدد"}</OpsFact>
                {details.inv.host_name && <OpsFact label="الداعي">{details.inv.host_name}</OpsFact>}
              </OpsFacts>
            </OpsSheetSection>
          </OpsDetailSheet>
        )}
      </div>
    </AdminLayout>
  );
};

export default AdminPrivateInvitations;
