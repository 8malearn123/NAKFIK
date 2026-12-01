import { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import { OPS_FILTER_LIST, OPS_FILTER_TAB, OPS_MENU_ITEM, OPS_MENU_ITEM_DANGER, opsLoadError, useOpsQueryParam } from "@/components/admin/OpsPageHelpers";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { describeError } from "@/lib/errors";
import { formatDate, formatNumber, formatTime } from "@/lib/format";
import { toast } from "sonner";
import {
  Megaphone,
  Plus,
  Edit2,
  Trash2,
  Send,
  Archive,
  AlertTriangle,
  Info,
  AlertCircle,
  Users,
  Calendar,
  Eye,
  FileText,
  Loader2,
  MoreHorizontal,
} from "lucide-react";

type AnnouncementType = "info" | "warning" | "urgent";
type AnnouncementStatus = "draft" | "published" | "archived";
type Audience = "all" | "organizers" | "attendees";
type Filter = "all" | AnnouncementStatus;

interface Announcement {
  id: string;
  title: string;
  content: string;
  type: AnnouncementType;
  status: AnnouncementStatus;
  target_audience: Audience;
  starts_at: string | null;
  expires_at: string | null;
  created_by: string;
  created_at: string;
}

const defaultForm: {
  title: string;
  content: string;
  type: AnnouncementType;
  target_audience: Audience;
  starts_at: string;
  expires_at: string;
} = {
  title: "",
  content: "",
  type: "info",
  target_audience: "all",
  starts_at: "",
  expires_at: "",
};

const FILTER_KEYS: readonly Filter[] = ["all", "draft", "published", "archived"];
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "الكل" },
  { key: "draft", label: "مسودات" },
  { key: "published", label: "منشورة" },
  { key: "archived", label: "مؤرشفة" },
];

// حقل datetime-local يعمل بالتوقيت المحلي للمتصفح، والخادم يحفظ توقيتاً عالمياً.
// التحويل الصريح في الاتجاهين يمنع انزياح الموعد بفارق المنطقة الزمنية عند كل حفظ.
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const toIso = (local: string) => {
  if (!local) return null;
  const d = new Date(local);
  return isNaN(d.getTime()) ? null : d.toISOString();
};

const dateTime = (value: string) => `${formatDate(value)}، ${formatTime(value)}`;

// متى يظهر الإعلان المنشور فعلاً: شريط لوحة المنظمين يعرض ما وُجّه للجميع أو للمنظمين داخل مدته
const visibilityNote = (a: Pick<Announcement, "target_audience" | "starts_at" | "expires_at">, now: number) => {
  if (a.target_audience === "attendees") return "لا يُعرض للحضور حالياً";
  if (a.expires_at && new Date(a.expires_at).getTime() <= now) return `انتهى عرضه في ${dateTime(a.expires_at)}`;
  if (a.starts_at && new Date(a.starts_at).getTime() > now) return `يبدأ عرضه في ${dateTime(a.starts_at)}`;
  return a.expires_at ? `يُعرض للمنظمين حتى ${dateTime(a.expires_at)}` : "يُعرض للمنظمين الآن";
};

const typeIcon = (t: string) => (t === "urgent" ? AlertCircle : t === "warning" ? AlertTriangle : Info);
const typeTone = (t: string): StatusTone => (t === "urgent" ? "danger" : t === "warning" ? "warning" : "neutral");
const typeLabel = (t: string) => (t === "urgent" ? "عاجل" : t === "warning" ? "تنبيه" : "معلومة");
const statusLabel = (s: string) => (s === "published" ? "منشور" : s === "archived" ? "مؤرشف" : "مسودة");
const statusTone = (s: string): StatusTone => (s === "published" ? "success" : "neutral");
const audienceLabel = (a: string) => (a === "organizers" ? "المنظمون" : a === "attendees" ? "الحضور" : "الجميع");

const Announcements = () => {
  const { user } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(defaultForm);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  // التبويب في الرابط: ?status=published
  const [filter, setFilter] = useOpsQueryParam<Filter>("status", FILTER_KEYS, "all");

  // silent: تحديث بعد حفظ ناجح، لا يخفي القائمة المعروضة
  const fetchAnnouncements = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    const { data, error } = await supabase
      .from("announcements")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      const message = opsLoadError(error);
      if (silent) toast.error("تعذّر تحديث قائمة الإعلانات");
      else setLoadError(message);
    } else {
      setAnnouncements((data ?? []) as Announcement[]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  const openCreate = () => {
    setEditingId(null);
    setForm(defaultForm);
    setDialogOpen(true);
  };

  const openEdit = (a: Announcement) => {
    setEditingId(a.id);
    setForm({
      title: a.title,
      content: a.content,
      type: a.type,
      target_audience: a.target_audience,
      starts_at: toLocalInput(a.starts_at),
      expires_at: toLocalInput(a.expires_at),
    });
    setDialogOpen(true);
  };

  // عند فشل الحفظ تبقى النافذة مفتوحة بما كُتب فيها
  const handleSave = async () => {
    if (saving) return;
    const title = form.title.trim();
    const content = form.content.trim();
    if (!title || !content) {
      toast.error("اكتب عنوان الإعلان ونصه أولاً");
      return;
    }
    const startsAt = toIso(form.starts_at);
    const expiresAt = toIso(form.expires_at);
    if (startsAt && expiresAt && new Date(expiresAt).getTime() <= new Date(startsAt).getTime()) {
      toast.error("وقت الانتهاء يجب أن يكون بعد وقت البدء");
      return;
    }

    setSaving(true);
    const payload = {
      title,
      content,
      type: form.type,
      target_audience: form.target_audience,
      starts_at: startsAt ?? new Date().toISOString(),
      expires_at: expiresAt,
    };
    const { error } = editingId
      ? await supabase.from("announcements").update(payload).eq("id", editingId)
      : await supabase.from("announcements").insert({ ...payload, created_by: user?.id, status: "draft" });
    setSaving(false);
    if (error) {
      toast.error(describeError(error, editingId ? "تعذّر حفظ تعديلات الإعلان" : "تعذّر إنشاء الإعلان"));
      return;
    }

    if (editingId) {
      toast.success("حُفظت تعديلات الإعلان");
    } else {
      toast.success("حُفظ الإعلان في المسودات", { description: "انشره ليظهر للمنظمين." });
      // المسودة الجديدة لا تظهر تحت «منشورة» أو «مؤرشفة»
      if (filter === "published" || filter === "archived") setFilter("draft");
    }
    setDialogOpen(false);
    fetchAnnouncements(true);
  };

  const updateStatus = async (a: Announcement, status: AnnouncementStatus) => {
    if (busyId) return;
    setBusyId(a.id);
    const { error } = await supabase.from("announcements").update({ status }).eq("id", a.id);
    setBusyId(null);
    if (error) {
      const fallback = status === "published" ? "تعذّر نشر الإعلان" : status === "archived" ? "تعذّر أرشفة الإعلان" : "تعذّر إعادة الإعلان إلى المسودات";
      toast.error(describeError(error, fallback));
      return;
    }
    setAnnouncements((prev) => prev.map((x) => (x.id === a.id ? { ...x, status } : x)));
    if (status === "published") toast.success(`نُشر الإعلان «${a.title}»`, { description: visibilityNote(a, Date.now()) });
    else if (status === "archived") toast.success(`أُرشف الإعلان «${a.title}»`, { description: "لم يعد يظهر للمنظمين." });
    else toast.success(`أُعيد الإعلان «${a.title}» إلى المسودات`);
  };

  const handleDelete = async (a: Announcement) => {
    if (busyId) return;
    const ok = await confirmAction({
      title: `حذف الإعلان «${a.title}»؟`,
      description: a.status === "published"
        ? "يختفي من لوحة المنظمين فوراً، ولا يمكن التراجع عن الحذف."
        : "لا يمكن التراجع عن الحذف.",
      confirmLabel: "حذف الإعلان",
      destructive: true,
    });
    if (!ok) return;
    setBusyId(a.id);
    const { error } = await supabase.from("announcements").delete().eq("id", a.id);
    setBusyId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف الإعلان"));
      return;
    }
    setAnnouncements((prev) => prev.filter((x) => x.id !== a.id));
    toast.success("حُذف الإعلان");
  };

  const filtered = filter === "all" ? announcements : announcements.filter((a) => a.status === filter);

  const counts: Record<Filter, number> = {
    all: announcements.length,
    draft: announcements.filter((a) => a.status === "draft").length,
    published: announcements.filter((a) => a.status === "published").length,
    archived: announcements.filter((a) => a.status === "archived").length,
  };

  const newButton = <Button variant="soft" size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> إعلان جديد</Button>;
  // نص الحالة الفارغة يتبع التبويب: لا ندعو لإنشاء إعلان تحت «منشورة» أو «مؤرشفة»
  const emptyState = () => {
    if (filter === "published") {
      return (
        <EmptyState
          icon={Megaphone}
          title="لا توجد إعلانات منشورة"
          description={counts.draft > 0 ? "انشر إحدى المسودات ليظهر الإعلان للمنظمين." : "أنشئ إعلاناً ثم انشره ليظهر للمنظمين."}
          action={counts.draft > 0
            ? <Button variant="outline" size="sm" onClick={() => setFilter("draft")}><FileText className="h-4 w-4" /> عرض المسودات</Button>
            : newButton}
        />
      );
    }
    if (filter === "archived") {
      return (
        <EmptyState
          icon={Archive}
          title="لا توجد إعلانات مؤرشفة"
          description="الإعلانات التي تؤرشفها تُحفظ هنا ولا تظهر للمنظمين."
          action={announcements.length > 0 ? <Button variant="outline" size="sm" onClick={() => setFilter("all")}>عرض كل الإعلانات</Button> : undefined}
        />
      );
    }
    if (filter === "draft") {
      return <EmptyState icon={FileText} title="لا توجد مسودات" description="كل إعلان جديد يُحفظ مسودة حتى تنشره." action={newButton} />;
    }
    return <EmptyState icon={Megaphone} title="لا توجد إعلانات بعد" description="أنشئ إعلاناً جديداً للبدء." action={newButton} />;
  };

  const now = Date.now();

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="الإعلانات"
          description="إدارة الإعلانات والتنبيهات العامة للمنصة"
          actions={<Button onClick={openCreate}><Plus className="h-4 w-4" /> إعلان جديد</Button>}
        />

        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="max-w-full">
          <TabsList aria-label="حالة الإعلان" className={OPS_FILTER_LIST}>
            {FILTERS.map((s) => (
              <TabsTrigger key={s.key} value={s.key} className={OPS_FILTER_TAB}>
                {s.label}
                {!loading && !loadError && <span className="text-xs font-normal text-muted-foreground">{formatNumber(counts[s.key])}</span>}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {loading ? (
          <OpsRowsSkeleton rows={4} />
        ) : loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState description={loadError} onRetry={() => fetchAnnouncements()} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">{emptyState()}</div>
        ) : (
          <Panel>
            <div className="divide-y divide-border">
              {filtered.map((a) => {
                const TypeIcon = typeIcon(a.type);
                const busy = busyId === a.id;
                const startsLater = !!a.starts_at && new Date(a.starts_at).getTime() > now;
                return (
                  <article key={a.id} className="flex flex-wrap items-start gap-3 py-4 first:pt-0 last:pb-0 sm:flex-nowrap">
                    <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
                      <TypeIcon className="h-[18px] w-[18px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="min-w-0 text-sm font-semibold leading-[22px]">{a.title}</h3>
                        <StatusBadge tone={statusTone(a.status)}>{statusLabel(a.status)}</StatusBadge>
                        <StatusBadge tone={typeTone(a.type)}>{typeLabel(a.type)}</StatusBadge>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-muted-foreground">{a.content}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs leading-[18px] text-muted-foreground">
                        <span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5 flex-none opacity-70" /> {audienceLabel(a.target_audience)}</span>
                        <span className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 flex-none opacity-70" /> {formatDate(a.created_at)}</span>
                        {a.status === "published" ? (
                          <span className="flex items-center gap-1.5"><Eye className="h-3.5 w-3.5 flex-none opacity-70" /> {visibilityNote(a, now)}</span>
                        ) : (
                          <>
                            {startsLater && a.starts_at && <span>يبدأ: {dateTime(a.starts_at)}</span>}
                            {a.expires_at && <span>ينتهي: {dateTime(a.expires_at)}</span>}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex w-full flex-none items-center gap-2 sm:w-auto">
                      {a.status === "draft" && (
                        <Button size="sm" variant="soft" className="h-10 flex-1 sm:h-9 sm:flex-none" disabled={busy} onClick={() => updateStatus(a, "published")}>
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} نشر
                        </Button>
                      )}
                      {a.status === "published" && (
                        <Button size="sm" variant="outline" className="h-10 flex-1 sm:h-9 sm:flex-none" disabled={busy} onClick={() => updateStatus(a, "archived")}>
                          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />} أرشفة
                        </Button>
                      )}
                      {a.status === "archived" && (
                        <Button size="sm" variant="outline" className="h-10 flex-1 sm:h-9 sm:flex-none" disabled={busy} onClick={() => openEdit(a)}><Edit2 className="h-4 w-4" /> تعديل</Button>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="icon" variant="outline" className="h-10 w-10 flex-none sm:h-9 sm:w-9" aria-label={`المزيد من إجراءات الإعلان ${a.title}`} disabled={busy}><MoreHorizontal className="h-[18px] w-[18px]" /></Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56">
                          {a.status === "archived" ? (
                            <DropdownMenuItem className={OPS_MENU_ITEM} onClick={() => updateStatus(a, "draft")}><FileText className="h-4 w-4" /> إعادة إلى المسودات</DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem className={OPS_MENU_ITEM} onClick={() => openEdit(a)}><Edit2 className="h-4 w-4" /> تعديل</DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className={OPS_MENU_ITEM_DANGER} onClick={() => handleDelete(a)}><Trash2 className="h-4 w-4" /> حذف</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </article>
                );
              })}
            </div>
          </Panel>
        )}

        <Dialog open={dialogOpen} onOpenChange={(open) => { if (!saving) setDialogOpen(open); }}>
          <DialogContent dir="rtl" aria-describedby={undefined} className="max-h-[92vh] w-[calc(100%-1.5rem)] rounded-2xl max-w-lg overflow-y-auto">
            <DialogHeader className="pe-6 text-start">
              <DialogTitle>{editingId ? "تعديل الإعلان" : "إعلان جديد"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="ann-title">العنوان</Label>
                <Input id="ann-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="عنوان الإعلان" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ann-content">المحتوى</Label>
                <Textarea id="ann-content" value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="نص الإعلان..." rows={4} />
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <div className="space-y-2">
                  <Label>النوع</Label>
                  <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as AnnouncementType })}>
                    <SelectTrigger aria-label="النوع"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="info">معلومة</SelectItem>
                      <SelectItem value="warning">تنبيه</SelectItem>
                      <SelectItem value="urgent">عاجل</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>الجمهور المستهدف</Label>
                  <Select value={form.target_audience} onValueChange={(v) => setForm({ ...form, target_audience: v as Audience })}>
                    <SelectTrigger aria-label="الجمهور المستهدف"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">الجميع</SelectItem>
                      <SelectItem value="organizers">المنظمون</SelectItem>
                      <SelectItem value="attendees">الحضور</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <p className="col-span-2 text-xs leading-[18px] text-muted-foreground">
                  {form.target_audience === "attendees"
                    ? "لا توجد حالياً صفحة تعرض الإعلانات للحضور. اختر «الجميع» أو «المنظمون» ليظهر الإعلان."
                    : "يظهر الإعلان بعد نشره في شريط أعلى لوحة المنظمين، من وقت البدء حتى وقت الانتهاء."}
                </p>
              </div>
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="ann-start">يبدأ في (اختياري)</Label>
                  <Input id="ann-start" type="datetime-local" dir="ltr" value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="ann-end">ينتهي في (اختياري)</Label>
                  <Input id="ann-end" type="datetime-local" dir="ltr" value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} />
                </div>
                <p className="text-xs leading-[18px] text-muted-foreground sm:col-span-2">
                  اترك البدء فارغاً ليظهر الإعلان فور نشره، والانتهاء فارغاً ليبقى ظاهراً حتى تؤرشفه.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={handleSave} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? "جارٍ الحفظ..." : editingId ? "حفظ التعديلات" : "حفظ في المسودات"}
              </Button>
              <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>إلغاء</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
};

export default Announcements;
