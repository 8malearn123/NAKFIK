import { useCallback, useEffect, useState } from "react";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import AccountNote from "@/components/account/AccountNote";
import TeamMemberDialog from "@/components/account/TeamMemberDialog";
import { findAccountId, teamPermissions, teamRoleLabel, type AccountLink, type TeamMember } from "@/components/account/teamRoles";
import { useSettled } from "@/components/account/useSettled";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { useTerms } from "@/hooks/useTerms";
import { describeError } from "@/lib/errors";
import { toast } from "sonner";
import { Link2, MoreHorizontal, Pencil, Plus, Trash2, Users } from "lucide-react";

// رسالة ما بعد الحفظ تقول صراحة هل رُبط العضو بحساب في نكفيك أم لا
const LINK_NOTE: Record<AccountLink, string> = {
  linked: "ورُبط بحسابه في نكفيك",
  "no-account": "ولا يوجد حساب في نكفيك بهذا البريد بعد",
  unchecked: "وتعذّر التحقق من حسابه الآن",
  "not-needed": "",
};

const Team = () => {
  const { user } = useAuth();
  // عند «الدخول كالمنظم» يُعرض فريق المنظم نفسه لا فريق الأدمن
  const { effectiveOrganization, loading: orgLoading } = useEffectiveUser();
  const settled = useSettled();
  const { privateOnly, theEvents, yourEvents } = useTerms();
  const orgId = effectiveOrganization?.id ?? null;

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [dialog, setDialog] = useState<{ open: boolean; member: TeamMember | null }>({ open: false, member: null });
  const [checkingId, setCheckingId] = useState<string | null>(null);

  const loadMembers = useCallback(async () => {
    if (!orgId) return;
    setState("loading");
    const { data, error } = await supabase
      .from("team_members")
      .select("*")
      .eq("organization_id", orgId)
      .order("joined_at", { ascending: false });
    if (error) {
      describeError(error);
      setState("error");
      return;
    }
    setMembers((data ?? []) as TeamMember[]);
    setState("ready");
  }, [orgId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const permissions = teamPermissions(privateOnly);
  const permissionLabels = (m: TeamMember) =>
    permissions.filter((p) => (m.permissions || []).includes(p.key)).map((p) => p.label);

  const onSaved = (saved: TeamMember, info: { added: boolean; link: AccountLink }) => {
    setMembers((prev) => (info.added ? [saved, ...prev] : prev.map((m) => (m.id === saved.id ? saved : m))));
    const note = LINK_NOTE[info.link];
    const base = info.added ? "أُضيف العضو إلى فريقك" : "حُفظت بيانات العضو";
    toast.success(note ? `${base}، ${note}` : base);
  };

  // بعد أن ينشئ العضو حسابه في نكفيك يربطه صاحب الفريق من هنا دون إعادة إدخال بياناته
  const linkAccount = async (m: TeamMember) => {
    if (!m.email || checkingId) return;
    setCheckingId(m.id);
    const account = await findAccountId(m.email);
    if (account.failed) {
      toast.error("تعذّر التحقق الآن. حاول مرة أخرى");
    } else if (!account.id) {
      toast.info("لا يوجد حساب في نكفيك بهذا البريد بعد. اطلب من العضو إنشاء حساب بالبريد نفسه");
    } else if (members.some((x) => x.id !== m.id && x.user_id === account.id)) {
      toast.error("صاحب هذا البريد مضاف في فريقك من قبل");
    } else {
      const { error } = await supabase.from("team_members").update({ user_id: account.id, invite_status: "accepted" }).eq("id", m.id);
      if (error) toast.error(describeError(error, "تعذّر ربط العضو بحسابه. حاول مرة أخرى"));
      else {
        setMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, user_id: account.id, invite_status: "accepted" } : x)));
        toast.success("رُبط العضو بحسابه في نكفيك");
      }
    }
    setCheckingId(null);
  };

  const removeMember = async (m: TeamMember) => {
    const ok = await confirmAction({
      title: m.full_name ? `حذف «${m.full_name}» من الفريق؟` : "حذف العضو من الفريق؟",
      description: m.user_id && !privateOnly
        ? "يُزال من قائمة فريقك. إن كان معيَّناً على بوابة فتعيينه يبقى حتى تغيّره إدارة نكفيك."
        : "يُزال من قائمة فريقك، ويمكنك إضافته من جديد لاحقاً.",
      confirmLabel: "حذف العضو",
      destructive: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("team_members").delete().eq("id", m.id);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف العضو. حاول مرة أخرى"));
      return;
    }
    setMembers((prev) => prev.filter((x) => x.id !== m.id));
    toast.success("حُذف العضو من الفريق");
  };

  const openAdd = () => setDialog({ open: true, member: null });
  const addButton = (
    <Button onClick={openAdd}>
      <Plus className="h-4 w-4" /> إضافة عضو
    </Button>
  );

  const avatar = (m: TeamMember) => (
    <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-secondary text-sm font-bold text-primary">
      {(m.full_name || m.email || "؟").trim().charAt(0).toUpperCase()}
    </span>
  );

  // الربط بحساب يخص تعيين البوابات في الفعاليات العامة، فلا يظهر لحساب الدعوات الخاصة
  const accountBadge = (m: TeamMember) =>
    privateOnly ? null : m.user_id ? <StatusBadge tone="success">مرتبط بحساب</StatusBadge> : <StatusBadge>بلا حساب</StatusBadge>;

  const chips = (m: TeamMember) => {
    const labels = permissionLabels(m);
    if (labels.length === 0) return <span className="text-xs text-muted-foreground">بلا صلاحيات محددة</span>;
    return (
      <div className="flex flex-wrap gap-1">
        {labels.map((label) => (
          <span key={label} className="whitespace-nowrap rounded-md bg-muted px-2 py-0.5 text-xs leading-[18px] text-muted-foreground">{label}</span>
        ))}
      </div>
    );
  };

  const rowMenu = (m: TeamMember) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="flex-none text-muted-foreground" aria-label={`إجراءات ${m.full_name || "العضو"}`}>
          <MoreHorizontal className="h-[18px] w-[18px]" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem className="min-h-10" onClick={() => setDialog({ open: true, member: m })}>
          <Pencil className="h-4 w-4" /> تعديل
        </DropdownMenuItem>
        {!privateOnly && !m.user_id && m.email && (
          <DropdownMenuItem className="min-h-10" disabled={checkingId === m.id} onClick={() => linkAccount(m)}>
            <Link2 className="h-4 w-4" /> ربط بحسابه في نكفيك
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-10 text-destructive focus:text-destructive" onClick={() => removeMember(m)}>
          <Trash2 className="h-4 w-4" /> حذف
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const body = () => {
    if (!orgId) {
      if (orgLoading || !settled) return <div className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />;
      // حساب بلا جهة مرتبطة: نقولها صراحة بدل هيكل تحميل لا ينتهي
      return (
        <div className="rounded-2xl bg-card shadow-soft">
          <EmptyState icon={Users} title="لم نجد حساباً منظِّماً مرتبطاً بك" description="تواصل مع الدعم لإكمال إعداد حسابك" />
        </div>
      );
    }
    if (state === "loading") return <div className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />;
    if (state === "error") {
      return (
        <div className="rounded-2xl bg-card shadow-soft">
          <ErrorState title="تعذّر تحميل أعضاء الفريق" onRetry={loadMembers} />
        </div>
      );
    }
    if (members.length === 0) {
      return (
        <div className="rounded-2xl bg-card shadow-soft">
          <EmptyState
            icon={Users}
            title="لا يوجد أعضاء في الفريق"
            description={`أضف من يساعدك في ${yourEvents} وحدّد دور كل واحد منهم`}
            action={<Button variant="soft" onClick={openAdd}><Plus className="h-4 w-4" /> إضافة عضو</Button>}
          />
        </div>
      );
    }
    return (
      <Panel title="أعضاء الفريق" flush>
        {/* الجوال: بطاقات متتالية والإجراءات في أول الصف، فلا يحتاج الوصول إليها تمريراً أفقياً */}
        <ul className="divide-y divide-border border-t border-border md:hidden">
          {members.map((m) => (
            <li key={m.id} className="flex items-start gap-3 px-6 py-4">
              {avatar(m)}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div>
                  <p className="font-semibold leading-[22px]">{m.full_name || "بدون اسم"}</p>
                  <p className="text-xs leading-[18px] text-muted-foreground">{teamRoleLabel(m.role, privateOnly)}</p>
                </div>
                <div className="text-xs leading-[18px] text-muted-foreground">
                  {m.phone && <p><bdi dir="ltr">{m.phone}</bdi></p>}
                  {m.email && <p className="truncate"><bdi dir="ltr">{m.email}</bdi></p>}
                </div>
                {accountBadge(m)}
                {chips(m)}
              </div>
              {rowMenu(m)}
            </li>
          ))}
        </ul>

        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-6">العضو</TableHead>
                <TableHead>رقم الجوال</TableHead>
                <TableHead>الدور</TableHead>
                <TableHead>الصلاحيات</TableHead>
                <TableHead className="pe-6"><span className="sr-only">إجراءات</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="ps-6">
                    <div className="flex items-center gap-3">
                      {avatar(m)}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="whitespace-nowrap font-semibold leading-[22px]">{m.full_name || "بدون اسم"}</p>
                          {accountBadge(m)}
                        </div>
                        {m.email && <p className="text-xs leading-[18px] text-muted-foreground"><bdi dir="ltr">{m.email}</bdi></p>}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{m.phone ? <bdi dir="ltr">{m.phone}</bdi> : "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">{teamRoleLabel(m.role, privateOnly)}</TableCell>
                  <TableCell className="max-w-[320px]">{chips(m)}</TableCell>
                  <TableCell className="pe-6 text-end">{rowMenu(m)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="إدارة الفريق"
          description={`من يساعدك في ${yourEvents} وما دور كل واحد منهم`}
          actions={orgId && state === "ready" && members.length > 0 ? addButton : undefined}
        />

        {orgId && (
          <AccountNote className="rounded-2xl bg-card p-4 shadow-soft">
            {privateOnly
              ? "إضافة العضو تحفظ بياناته في قائمتك فقط. لا تُرسل له دعوة، ولا يدخل بها إلى حسابك."
              : `لا تُرسل دعوة للعضو عند إضافته. إن كان له حساب في نكفيك بالبريد نفسه رُبط به وأمكن تعيينه على بوابات الدخول في ${theEvents}، وإلا بقي اسماً في قائمتك فقط.`}
          </AccountNote>
        )}

        {body()}
      </div>

      {orgId && (
        <TeamMemberDialog
          open={dialog.open}
          member={dialog.member}
          organizationId={orgId}
          invitedBy={user?.id ?? null}
          members={members}
          privateOnly={privateOnly}
          onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
          onSaved={onSaved}
        />
      )}
    </DashboardLayout>
  );
};

export default Team;
