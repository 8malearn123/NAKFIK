import { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import RowMenu, { RowMenuItem } from "@/components/admin/RowMenu";
import { countLabel, loadErrorText, type CountForms } from "@/components/admin/labels";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { describeError } from "@/lib/errors";
import { toast } from "sonner";
import { Info, Loader2, Pencil, Plus, Trash2, Users } from "lucide-react";

const PERMISSIONS: { key: string; label: string; desc: string }[] = [
  { key: "events.review", label: "مراجعة الفعاليات", desc: "اعتماد ورفض الفعاليات الجديدة" },
  { key: "events.manage", label: "إدارة جميع الفعاليات", desc: "تعديل وحذف فعاليات أي منظم" },
  { key: "users.manage", label: "إدارة المستخدمين", desc: "عرض وتعديل وحذف الحسابات" },
  { key: "users.invite", label: "دعوة مستخدمين", desc: "إرسال دعوات لحسابات جديدة" },
  { key: "organizers.manage", label: "إدارة المنظمين", desc: "تفعيل وإيقاف حسابات المنظمين" },
  { key: "subscriptions.manage", label: "إدارة الاشتراكات", desc: "تعديل الباقات وتفعيل الاشتراكات" },
  { key: "finance.view", label: "الاطلاع على المالية", desc: "عرض الإيرادات والعمولات" },
  { key: "finance.manage", label: "إدارة المالية", desc: "تنفيذ التسويات وإدارة المدفوعات" },
  { key: "analytics.view", label: "تحليلات المنصة", desc: "عرض الإحصائيات والتقارير" },
  { key: "announcements.manage", label: "إدارة الإعلانات", desc: "نشر الإعلانات والتنبيهات" },
  { key: "team.manage", label: "إدارة الفريق", desc: "إضافة وحذف أعضاء الإدارة" },
];

const PRESETS: Record<string, { label: string; perms: string[] }> = {
  full: { label: "مدير عام (كل الصلاحيات)", perms: PERMISSIONS.map((p) => p.key) },
  ops: { label: "تشغيل ودعم", perms: ["events.review", "events.manage", "users.manage", "organizers.manage"] },
  finance: { label: "محاسب", perms: ["finance.view", "finance.manage", "subscriptions.manage", "analytics.view"] },
  reviewer: { label: "مراجع فعاليات", perms: ["events.review"] },
};
const CUSTOM = "custom";

// القالب المطابق للصلاحيات المحددة حالياً، أو «مخصص» إن عُدّلت يدوياً
const presetOf = (perms: string[]) =>
  Object.keys(PRESETS).find((k) => PRESETS[k].perms.length === perms.length && PRESETS[k].perms.every((p) => perms.includes(p))) ?? CUSTOM;

const PERMISSION_FORMS: CountForms = { one: "صلاحية واحدة", two: "صلاحيتان", few: "صلاحيات", many: "صلاحية" };
// عدد الصلاحيات المعروضة في الجدول قبل اختصار الباقي
const VISIBLE_PERMISSIONS = 3;

type Member = Tables<"admin_team_members">;

interface MemberForm {
  fullName: string;
  email: string;
  phone: string;
  permissions: string[];
}

const EMPTY_FORM: MemberForm = { fullName: "", email: "", phone: "", permissions: PRESETS.ops.perms };

const permissionLabel = (key: string) => PERMISSIONS.find((p) => p.key === key)?.label || key;

const AdminTeam = () => {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  // العضو الجاري تعديله، أو null عند إضافة عضو جديد
  const [editing, setEditing] = useState<Member | null>(null);
  const [form, setForm] = useState<MemberForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase.from("admin_team_members").select("*").order("created_at", { ascending: false });
    if (error) {
      setLoadError(loadErrorText(error));
      setLoading(false);
      return;
    }
    setMembers(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (member: Member) => {
    setEditing(member);
    setForm({ fullName: member.full_name, email: member.email ?? "", phone: member.phone ?? "", permissions: member.permissions ?? [] });
    setDialogOpen(true);
  };

  const togglePerm = (key: string) =>
    setForm((f) => ({ ...f, permissions: f.permissions.includes(key) ? f.permissions.filter((x) => x !== key) : [...f.permissions, key] }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const fullName = form.fullName.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();
    if (!fullName) { toast.error("أدخل اسم العضو"); return; }
    // وسيلة تواصل واحدة على الأقل، حتى يمكن ربط العضو بحسابه لاحقاً
    if (!email && !phone) { toast.error("أدخل البريد الإلكتروني أو رقم الجوال"); return; }
    if (phone && !/^\+9665\d{8}$/.test(phone)) { toast.error("اكتب رقم الجوال بصيغة +9665XXXXXXXX"); return; }
    if (email && !/^\S+@\S+\.\S+$/.test(email)) { toast.error("البريد الإلكتروني غير صحيح"); return; }
    if (form.permissions.length === 0) { toast.error("اختر صلاحية واحدة على الأقل"); return; }

    const values = { full_name: fullName, email: email || null, phone: phone || null, permissions: form.permissions };
    setSaving(true);
    if (editing) {
      const { data, error } = await supabase.from("admin_team_members").update(values).eq("id", editing.id).select().maybeSingle();
      setSaving(false);
      if (error) { toast.error(describeError(error, "تعذّر حفظ التعديلات. حاول مرة أخرى")); return; }
      setMembers((prev) => prev.map((m) => (m.id === editing.id ? data ?? { ...m, ...values } : m)));
      toast.success(`حُفظت بيانات «${fullName}»`);
    } else {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase.from("admin_team_members").insert({ ...values, invited_by: user?.id ?? null }).select().maybeSingle();
      setSaving(false);
      if (error) { toast.error(describeError(error, "تعذّرت إضافة العضو. حاول مرة أخرى")); return; }
      if (data) setMembers((prev) => [data, ...prev]);
      else load();
      toast.success(`أُضيف «${fullName}» إلى سجل الفريق`);
    }
    setDialogOpen(false);
  };

  const remove = async (member: Member) => {
    const ok = await confirmAction({
      title: `حذف «${member.full_name}» من الفريق؟`,
      description: "يُحذف العضو وصلاحياته المسجلة من هذا السجل. لا يمكن التراجع عن الحذف.",
      confirmLabel: "حذف العضو",
      destructive: true,
    });
    if (!ok) return;
    setDeletingId(member.id);
    const { error } = await supabase.from("admin_team_members").delete().eq("id", member.id);
    setDeletingId(null);
    if (error) { toast.error(describeError(error, "تعذّر حذف العضو. حاول مرة أخرى")); return; }
    setMembers((prev) => prev.filter((m) => m.id !== member.id));
    toast.success(`حُذف «${member.full_name}» من الفريق`);
  };

  const preset = presetOf(form.permissions);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="فريق إدارة النظام"
          description="سجل أعضاء فريق الإدارة والصلاحيات المقررة لكل عضو"
          actions={<Button onClick={openAdd}><Plus className="h-4 w-4" /> إضافة عضو</Button>}
        />

        {/* الصفحة تحفظ السجل فقط: لا دعوة تُرسل ولا صلاحية تُطبَّق، فنقولها صريحة */}
        <div className="flex items-start gap-3 rounded-2xl bg-[#FDF3E3] p-4 text-sm leading-6 text-[#9A5F12]">
          <Info className="mt-0.5 h-5 w-5 flex-none" />
          <div className="min-w-0">
            <p className="font-semibold">هذه الصفحة سجل للأعضاء فقط</p>
            <p>إضافة العضو هنا لا ترسل له دعوة ولا تمنحه دخولاً للوحة الإدارة. ربط العضو بحسابه وتطبيق صلاحياته غير مفعّلين بعد.</p>
          </div>
        </div>

        {loading ? (
          <OpsRowsSkeleton rows={3} />
        ) : loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState description={loadError} onRetry={load} />
          </div>
        ) : members.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Users}
              title="لا يوجد أعضاء في السجل بعد"
              description="سجّل أعضاء فريقك والصلاحيات المقررة لكل منهم."
              action={<Button variant="soft" size="sm" className="h-10 sm:h-9" onClick={openAdd}><Plus className="h-4 w-4" /> إضافة عضو</Button>}
            />
          </div>
        ) : (
          <Panel title="أعضاء الفريق" flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-6">العضو</TableHead>
                  <TableHead className="hidden sm:table-cell">رقم الجوال</TableHead>
                  <TableHead className="hidden md:table-cell">الصلاحيات</TableHead>
                  <TableHead className="w-14 pe-4 sm:pe-6"><span className="sr-only">إجراءات</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => {
                  const perms = m.permissions ?? [];
                  const all = perms.length >= PERMISSIONS.length;
                  const shown = all ? [] : perms.slice(0, VISIBLE_PERMISSIONS);
                  const hidden = all ? 0 : perms.length - shown.length;
                  return (
                    <TableRow key={m.id}>
                      <TableCell className="ps-6">
                        <div className="flex items-start gap-3">
                          <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-secondary text-sm font-bold text-primary">
                            {(m.full_name || "؟").trim().charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <p className="font-semibold leading-[22px]">{m.full_name}</p>
                              {/* لا عضو مربوط بحساب ما دام الربط غير مفعّل، فالشارة تقول الواقع لا «دعوة معلّقة» */}
                              {!m.user_id && <StatusBadge tone="neutral">غير مربوط بحساب</StatusBadge>}
                            </div>
                            {m.email && <p className="text-xs leading-[18px] text-muted-foreground"><bdi dir="ltr">{m.email}</bdi></p>}
                            {/* الأعمدة المخفية على الشاشات الأضيق تُطوى تحت الاسم */}
                            <div className="mt-0.5 space-y-0.5 text-xs leading-[18px] text-muted-foreground md:hidden">
                              {m.phone && <p className="sm:hidden"><bdi dir="ltr">{m.phone}</bdi></p>}
                              <p>{all ? "كل الصلاحيات" : perms.length ? countLabel(perms.length, PERMISSION_FORMS) : "بلا صلاحيات"}</p>
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                        {m.phone ? <bdi dir="ltr">{m.phone}</bdi> : "—"}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {perms.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5" title={perms.map(permissionLabel).join("، ")}>
                            {all && <span className="inline-flex h-6 items-center whitespace-nowrap rounded-full bg-secondary px-2.5 text-xs font-semibold text-primary">كل الصلاحيات</span>}
                            {shown.map((pk) => (
                              <span key={pk} className="inline-flex h-6 items-center whitespace-nowrap rounded-full bg-muted px-2.5 text-xs text-muted-foreground">
                                {permissionLabel(pk)}
                              </span>
                            ))}
                            {hidden > 0 && (
                              <span className="inline-flex h-6 items-center whitespace-nowrap rounded-full bg-muted px-2.5 text-xs text-muted-foreground">
                                <bdi dir="ltr">+{hidden}</bdi>
                              </span>
                            )}
                          </div>
                        ) : "—"}
                      </TableCell>
                      <TableCell className="pe-4 text-end sm:pe-6">
                        <RowMenu label={`إجراءات ${m.full_name}`} busy={deletingId === m.id}>
                          <RowMenuItem onClick={() => openEdit(m)}><Pencil className="h-4 w-4" /> تعديل</RowMenuItem>
                          <DropdownMenuSeparator />
                          <RowMenuItem destructive onClick={() => remove(m)}><Trash2 className="h-4 w-4" /> حذف</RowMenuItem>
                        </RowMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Panel>
        )}

        <Dialog open={dialogOpen} onOpenChange={(open) => !saving && setDialogOpen(open)}>
          <DialogContent dir="rtl" className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-2xl">
            <DialogHeader className="pe-6 text-start">
              <DialogTitle>{editing ? "تعديل بيانات العضو" : "عضو إدارة جديد"}</DialogTitle>
              <DialogDescription>يُحفظ العضو في السجل فقط، دون إرسال دعوة أو منح دخول.</DialogDescription>
            </DialogHeader>

            <form id="member-form" className="space-y-4" onSubmit={handleSave} noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="member-name">الاسم الكامل *</Label>
                  <Input id="member-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="مثال: سارة محمد" disabled={saving} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="member-preset">قالب الصلاحيات</Label>
                  <Select value={preset} onValueChange={(v) => v !== CUSTOM && setForm({ ...form, permissions: PRESETS[v].perms })} disabled={saving}>
                    <SelectTrigger id="member-preset"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(PRESETS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
                      {preset === CUSTOM && <SelectItem value={CUSTOM}>مخصص</SelectItem>}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="member-email">البريد الإلكتروني</Label>
                  <Input id="member-email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="email@example.com" dir="ltr" type="email" disabled={saving} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="member-phone">رقم الجوال</Label>
                  <Input id="member-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+9665XXXXXXXX" dir="ltr" type="tel" disabled={saving} />
                </div>
                <p className="text-xs leading-[18px] text-muted-foreground sm:col-span-2">أدخل البريد الإلكتروني أو رقم الجوال، أحدهما على الأقل.</p>
              </div>

              <fieldset className="space-y-2" disabled={saving}>
                <legend className="mb-2 text-sm font-medium leading-none">الصلاحيات التفصيلية</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PERMISSIONS.map((p) => {
                    const selected = form.permissions.includes(p.key);
                    return (
                      <label
                        key={p.key}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl p-3 transition-colors ${selected ? "bg-secondary" : "bg-muted/50 hover:bg-muted"}`}
                      >
                        <Checkbox checked={selected} onCheckedChange={() => togglePerm(p.key)} className="mt-0.5" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold leading-[22px]">{p.label}</span>
                          <span className="block text-xs leading-[18px] text-muted-foreground">{p.desc}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </form>

            <DialogFooter className="flex-col sm:flex-row">
              <Button type="submit" form="member-form" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {saving ? "جارٍ الحفظ..." : editing ? "حفظ التعديلات" : "إضافة العضو"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>إلغاء</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
};

export default AdminTeam;
