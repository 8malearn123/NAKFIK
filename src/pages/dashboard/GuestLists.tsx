import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CalendarPlus, Loader2, MoreHorizontal, Pencil, Plus, Search, Trash2, UserPlus, Users, X } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import AddGuestsDialog from "@/components/invitations/AddGuestsDialog";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_HEAD, HINT, ICON_TILE, choiceCls } from "@/components/invitations/ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { supabase } from "@/integrations/supabase/client";
import { daysLeftLabel, formatWeekday } from "@/lib/format";
import { guestCount, isEnded } from "@/lib/invitations";
import { toLatinDigits } from "@/lib/phone";

interface List {
  id: string;
  name: string;
  description: string | null;
  count: number;
}

interface Contact {
  id: string;
  list_id: string;
  guest_name: string;
  guest_phone: string | null;
  guest_email: string | null;
}

interface Occasion {
  id: string;
  title: string;
  event_date: string;
  status: string;
}

/** قوائم محفوظة للمجموعات التي تتكرر دعوتها: تُكتب مرة وتُضاف لأي مناسبة بضغطة */
const GuestLists = () => {
  const { user } = useAuth();
  const { effectiveOrganization } = useEffectiveUser();
  const orgId = effectiveOrganization?.id ?? null;

  const [lists, setLists] = useState<List[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<List | null>(null);
  const [form, setForm] = useState({ name: "", description: "" });
  const [saving, setSaving] = useState(false);

  const [active, setActive] = useState<List | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);

  // إضافة القائمة إلى مناسبة
  const [useList, setUseList] = useState<List | null>(null);
  const [occasions, setOccasions] = useState<Occasion[] | null>(null);
  const [occasionId, setOccasionId] = useState("");
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    if (!orgId) return;
    const { data, error } = await supabase
      .from("guest_lists")
      .select("id, name, description, guest_list_contacts(count)")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false });
    if (error) return setState("error");
    setLists(((data as any[]) || []).map((l) => ({ id: l.id, name: l.name, description: l.description, count: l.guest_list_contacts?.[0]?.count || 0 })));
    setState("ready");
  }, [orgId]);

  useEffect(() => { load(); }, [load]);

  const loadContacts = async (listId: string) => {
    const { data } = await supabase.from("guest_list_contacts").select("*").eq("list_id", listId).order("created_at", { ascending: false });
    setContacts((data || []) as Contact[]);
    setContactsLoading(false);
  };

  const openList = (l: List) => {
    setActive(l);
    setSearch("");
    setContacts([]);
    setContactsLoading(true);
    loadContacts(l.id);
  };

  const openForm = (l: List | null) => {
    setEditing(l);
    setForm({ name: l?.name ?? "", description: l?.description ?? "" });
    setFormOpen(true);
  };

  const saveList = async () => {
    if (!orgId || !user) return;
    if (!form.name.trim()) return toast.error("اكتب اسم القائمة");
    setSaving(true);
    const body = { name: form.name.trim(), description: form.description.trim() || null };
    if (editing) {
      const { error } = await supabase.from("guest_lists").update(body).eq("id", editing.id);
      setSaving(false);
      if (error) return toast.error("تعذّر حفظ القائمة");
      toast.success("حُفظت القائمة");
      setFormOpen(false);
      load();
      return;
    }
    const { data, error } = await supabase.from("guest_lists").insert({ ...body, organization_id: orgId, created_by: user.id }).select("id, name, description").single();
    setSaving(false);
    if (error || !data) return toast.error("تعذّر إنشاء القائمة");
    setFormOpen(false);
    await load();
    // القائمة الجديدة تُفتح مباشرة على إضافة الأسماء
    openList({ id: (data as any).id, name: (data as any).name, description: (data as any).description, count: 0 });
    setAddOpen(true);
  };

  const removeList = async (l: List) => {
    const ok = await confirmAction({
      title: `حذف قائمة «${l.name}»؟`,
      description: l.count ? `يُحذف معها ${guestCount(l.count)}. المدعوون الذين أُضيفوا منها لمناسباتك لا يتأثرون.` : undefined,
      confirmLabel: "حذف القائمة",
      destructive: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("guest_lists").delete().eq("id", l.id);
    if (error) return toast.error("تعذّر حذف القائمة");
    toast.success("حُذفت القائمة");
    load();
  };

  const removeContact = async (c: Contact) => {
    if (!(await confirmAction({ title: `حذف ${c.guest_name} من القائمة؟`, confirmLabel: "حذف", destructive: true }))) return;
    const { error } = await supabase.from("guest_list_contacts").delete().eq("id", c.id);
    if (error) return toast.error("تعذّر الحذف");
    if (active) loadContacts(active.id);
    load();
  };

  const openUse = async (l: List) => {
    setUseList(l);
    setOccasionId("");
    setOccasions(null);
    if (!orgId) return;
    const { data } = await supabase.from("private_invitations").select("id, title, event_date, status").eq("organization_id", orgId).order("event_date", { ascending: true });
    setOccasions(((data || []) as Occasion[]).filter((o) => !isEnded(o)));
  };

  const addToOccasion = async () => {
    if (!useList || !occasionId) return;
    setImporting(true);
    const { data, error } = await supabase.rpc("import_list_to_invitation", { _list_id: useList.id, _invitation_id: occasionId });
    setImporting(false);
    if (error) return toast.error("تعذّرت إضافة القائمة. حاول مرة أخرى");
    const added = Number(data) || 0;
    const title = occasions?.find((o) => o.id === occasionId)?.title;
    if (added) toast.success(`أُضيف ${guestCount(added)} إلى «${title}»`);
    else toast.info("كل من في القائمة موجودون مسبقاً في هذه المناسبة");
    setUseList(null);
  };

  const filtered = contacts.filter((c) => {
    const q = toLatinDigits(search).trim().toLowerCase();
    if (!q) return true;
    const digits = q.replace(/\D/g, "").replace(/^0/, "");
    return c.guest_name.toLowerCase().includes(q) || (digits.length >= 3 && (c.guest_phone || "").replace(/\D/g, "").includes(digits));
  });

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="قوائم المدعوين"
          description="احفظ المجموعات التي تدعوها دائماً، مثل العائلة والأصدقاء والزملاء، وأضفها لأي مناسبة بضغطة."
          actions={lists.length > 0 ? <Button onClick={() => openForm(null)}><Plus className="h-4 w-4" /> قائمة جديدة</Button> : undefined}
        />

        {state === "error" ? (
          <div className="rounded-2xl bg-card shadow-soft"><ErrorState onRetry={load} /></div>
        ) : state === "loading" && orgId ? (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-card shadow-soft" />)}
          </div>
        ) : lists.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Users}
              title="لا توجد قوائم محفوظة"
              description="القوائم اختيارية. تنفعك إذا كنت تدعو المجموعة نفسها لأكثر من مناسبة، فلا تكتب أسماءهم كل مرة"
              action={<Button onClick={() => openForm(null)}><Plus className="h-4 w-4" /> أنشئ أول قائمة</Button>}
            />
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {lists.map((l) => (
              <article key={l.id} className="relative flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft transition-shadow hover:shadow-soft-lg">
                <div className="flex items-start gap-3">
                  <span className={ICON_TILE}><Users className="h-[17px] w-[17px]" /></span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-base font-bold leading-6">
                      <button type="button" onClick={() => openList(l)} className="rounded-sm text-start after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
                        {l.name}
                      </button>
                    </h3>
                    <p className="truncate text-[13px] leading-5 text-muted-foreground">{l.description || guestCount(l.count)}</p>
                  </div>
                </div>
                {l.description && <p className="text-sm text-muted-foreground">{guestCount(l.count)}</p>}
                <div className="relative z-10 mt-auto flex items-center gap-2">
                  <Button size="sm" variant="soft" className="flex-1" onClick={() => openUse(l)} disabled={l.count === 0} title={l.count === 0 ? "أضف أسماء للقائمة أولاً" : undefined}>
                    <CalendarPlus className="h-[15px] w-[15px]" /> إضافة إلى مناسبة
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="outline" className="h-9 w-9 flex-none" aria-label={`إجراءات ${l.name}`}><MoreHorizontal className="h-[18px] w-[18px]" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onClick={() => openList(l)}><Users className="h-4 w-4" /> عرض الأسماء</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => openForm(l)}><Pencil className="h-4 w-4" /> تعديل الاسم</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => removeList(l)}><Trash2 className="h-4 w-4" /> حذف</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* اسم القائمة */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent dir="rtl" className="w-[calc(100%-1.5rem)] max-w-md rounded-2xl outline-none">
          <DialogHeader className="pe-6 text-start">
            <DialogTitle>{editing ? "تعديل القائمة" : "قائمة جديدة"}</DialogTitle>
            {!editing && <DialogDescription>سمِّ القائمة، ثم أضف أسماءها في الخطوة التالية.</DialogDescription>}
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); saveList(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="list-name">اسم القائمة</Label>
              <Input id="list-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: العائلة" autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="list-desc" className="flex items-center gap-1.5">وصف <span className="text-xs font-normal text-muted-foreground">اختياري</span></Label>
              <Textarea id="list-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
            </div>
            <DialogFooter className="flex-row gap-2 sm:justify-start">
              <Button type="submit" className="flex-1 sm:flex-none" disabled={saving}>{saving && <Loader2 className="h-4 w-4 animate-spin" />} {editing ? "حفظ" : "متابعة"}</Button>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>إلغاء</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* أسماء القائمة */}
      <Dialog open={!!active} onOpenChange={(o) => !o && setActive(null)}>
        <DialogContent dir="rtl" className={`${DIALOG_CLS} h-[min(720px,90dvh)] max-w-2xl`}>
          <DialogHeader className={DIALOG_HEAD}>
            <DialogTitle>{active?.name}</DialogTitle>
            <DialogDescription>{contactsLoading ? "جارٍ التحميل" : guestCount(contacts.length)}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-2.5 px-6 pb-4">
            <div className="relative min-w-[11rem] flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="px-9" placeholder="ابحث بالاسم أو الجوال" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="ابحث في القائمة" />
              {search && (
                <button type="button" onClick={() => setSearch("")} aria-label="مسح البحث" className="absolute end-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <Button onClick={() => setAddOpen(true)}><UserPlus className="h-4 w-4" /> إضافة أسماء</Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-border">
            {contactsLoading ? (
              <div className="space-y-2.5 p-6">{[1, 2, 3].map((i) => <div key={i} className="h-11 animate-pulse rounded-xl bg-muted/60" />)}</div>
            ) : contacts.length === 0 ? (
              <EmptyState
                icon={Users}
                title="القائمة فارغة"
                description="اكتب الأسماء والأرقام، أو الصق قائمتك، أو ارفع ملف إكسل"
                action={<Button variant="soft" size="sm" onClick={() => setAddOpen(true)}><UserPlus className="h-4 w-4" /> إضافة أسماء</Button>}
              />
            ) : filtered.length === 0 ? (
              <p className="px-6 py-12 text-center text-sm text-muted-foreground">لا يوجد اسم يطابق بحثك</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="ps-6">الاسم</TableHead>
                    <TableHead className="hidden sm:table-cell">الجوال</TableHead>
                    <TableHead className="w-14 pe-6"><span className="sr-only">حذف</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="ps-6">
                        <p className="font-semibold leading-[22px]">{c.guest_name}</p>
                        {c.guest_phone && <p className="text-xs leading-[18px] text-muted-foreground sm:hidden"><bdi dir="ltr">{c.guest_phone}</bdi></p>}
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground sm:table-cell">{c.guest_phone ? <bdi dir="ltr">{c.guest_phone}</bdi> : "بلا رقم"}</TableCell>
                      <TableCell className="pe-6">
                        <Button size="icon" variant="ghost" className="h-9 w-9 text-muted-foreground hover:text-destructive" aria-label={`حذف ${c.guest_name}`} onClick={() => removeContact(c)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {active && (
        <AddGuestsDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          listId={active.id}
          organizationId={orgId}
          existing={contacts}
          onAdded={() => { loadContacts(active.id); load(); }}
        />
      )}

      {/* إضافة القائمة إلى مناسبة */}
      <Dialog open={!!useList} onOpenChange={(o) => !o && setUseList(null)}>
        <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-lg`}>
          <DialogHeader className={DIALOG_HEAD}>
            <DialogTitle>إضافة «{useList?.name}» إلى مناسبة</DialogTitle>
            <DialogDescription>يُضاف كل من في القائمة إلى مدعوي المناسبة التي تختارها. من سبقت إضافته لا يتكرر.</DialogDescription>
          </DialogHeader>
          <div className={`${DIALOG_BODY} !space-y-2.5`}>
            {occasions === null ? (
              <div className="space-y-2.5">{[1, 2].map((i) => <div key={i} className="h-[60px] animate-pulse rounded-xl bg-muted/60" />)}</div>
            ) : occasions.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <p className="text-sm text-muted-foreground">لا توجد مناسبة قادمة تضيف القائمة إليها.</p>
                <Button asChild variant="soft" size="sm" className="mt-4"><Link to="/dashboard/invitations/new"><Plus className="h-4 w-4" /> مناسبة جديدة</Link></Button>
              </div>
            ) : (
              occasions.map((o) => (
                <button key={o.id} type="button" aria-pressed={occasionId === o.id} onClick={() => setOccasionId(o.id)} className={`${choiceCls(occasionId === o.id)} flex w-full items-center gap-3 rounded-xl p-3 text-start`}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">{o.title}</span>
                    <span className={`block ${HINT} font-normal`}>{formatWeekday(o.event_date)}، {daysLeftLabel(o.event_date)}</span>
                  </span>
                </button>
              ))
            )}
          </div>
          <DialogFooter className={DIALOG_FOOT}>
            <Button className="flex-1 sm:flex-none" onClick={addToOccasion} disabled={!occasionId || importing}>
              {importing && <Loader2 className="h-4 w-4 animate-spin" />} إضافة إلى المناسبة
            </Button>
            <Button variant="outline" onClick={() => setUseList(null)}>إلغاء</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
};

export default GuestLists;
