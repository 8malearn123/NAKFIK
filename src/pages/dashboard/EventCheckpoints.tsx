import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { DoorClosed, DoorOpen, Layers, Loader2, MapPin, Plus, Save, Trash2 } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import Panel from "@/components/app/Panel";
import EventPageShell from "@/components/event-pages/EventPageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useEventPage } from "@/hooks/useEventPage";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";

interface Checkpoint {
  id: string;
  event_id: string;
  name_ar: string;
  checkpoint_type: string;
  capacity: number;
  color: string;
  is_active: boolean;
  display_order: number;
  assigned_user_id?: string | null;
}

const TYPE_OPTIONS = [
  { v: "entry", l: "دخول", icon: DoorOpen },
  { v: "exit", l: "خروج", icon: DoorClosed },
  { v: "session", l: "جلسة", icon: Layers },
  { v: "section", l: "قسم", icon: MapPin },
];

const COLORS = ["492C5A", "A03C4A", "CC8E3D", "006962", "8B5A8C", "C97B6E", "E0B05E", "4A8B85"];

// البوابة المضافة تبقى في الصفحة فقط حتى الحفظ
const isNew = (c: Checkpoint) => c.id.startsWith("new-");
// ما يُحفظ من البوابة: أي فرق فيه عن آخر نسخة محفوظة تعديل لم يُحفظ
const signature = (c: Checkpoint) => JSON.stringify([c.name_ar.trim(), c.checkpoint_type, c.capacity || 0, c.color, c.is_active]);

const EventCheckpoints = () => {
  const { eventId } = useParams();
  const page = useEventPage(eventId);
  const ownedId = page.event?.id;
  const [items, setItems] = useState<Checkpoint[]>([]);
  const [saved, setSaved] = useState<Checkpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [staffNames, setStaffNames] = useState<Record<string, string>>({});
  // حقل اسم البوابة الجديدة يأخذ التركيز بعد إضافتها
  const [focusId, setFocusId] = useState<string | null>(null);
  const sequence = useRef(0);
  // حارس فوري: ضغطتا حفظ متتاليتان لا تضيفان البوابات الجديدة مرتين
  const saveRunning = useRef(false);

  const load = useCallback(async () => {
    if (!ownedId) return;
    const { data, error } = await supabase.from("checkpoints").select("*").eq("event_id", ownedId).order("display_order");
    if (error) {
      describeError(error);
      setLoadError(true);
      setLoading(false);
      return;
    }
    const list = ((data ?? []) as unknown as Checkpoint[]).map((c) => ({ ...c, capacity: c.capacity ?? 0 }));
    setItems(list);
    setSaved(list);
    setLoadError(false);
    setLoading(false);
    // أسماء الموظفين المربوطين بالبوابات، للعرض فقط
    const ids = [...new Set(list.map((c) => c.assigned_user_id).filter((id): id is string => !!id))];
    if (ids.length) {
      const { data: profiles } = await supabase.from("profiles").select("id, full_name").in("id", ids);
      setStaffNames(Object.fromEntries((profiles ?? []).map((p) => [p.id, p.full_name || "موظف"])));
    }
  }, [ownedId]);

  useEffect(() => {
    if (ownedId) load();
  }, [ownedId, load]);

  useEffect(() => {
    if (!focusId) return;
    // للبوابة حقلان (بطاقة وجدول) يظهر أحدهما حسب عرض الشاشة
    const field = Array.from(document.querySelectorAll<HTMLInputElement>(`[data-gate-name="${focusId}"]`)).find((el) => el.offsetParent !== null);
    field?.focus();
    setFocusId(null);
  }, [focusId]);

  const savedSignatures = useMemo(() => new Map(saved.map((c) => [c.id, signature(c)])), [saved]);
  const isChanged = (c: Checkpoint) => isNew(c) || savedSignatures.get(c.id) !== signature(c);
  const dirty = items.some(isChanged);

  const addRow = () => {
    if (!ownedId) return;
    const id = `new-${++sequence.current}`;
    setItems((prev) => [
      ...prev,
      { id, event_id: ownedId, name_ar: "", checkpoint_type: "entry", capacity: 200, color: COLORS[prev.length % COLORS.length], is_active: true, display_order: prev.length },
    ]);
    setFocusId(id);
  };

  const update = (id: string, patch: Partial<Checkpoint>) => {
    setItems((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const remove = async (c: Checkpoint) => {
    if (isNew(c)) {
      setItems((prev) => prev.filter((x) => x.id !== c.id));
      return;
    }
    const name = saved.find((x) => x.id === c.id)?.name_ar || c.name_ar;
    const confirmed = await confirmAction({
      title: name ? `حذف بوابة «${name}»؟` : "حذف هذه البوابة؟",
      description: "عمليات المسح المسجلة عليها تبقى في قائمة الحضور، لكنها تخرج من الخارطة الحرارية، ويُلغى ربط البوابة بأيام الفعالية.",
      confirmLabel: "حذف البوابة",
      destructive: true,
    });
    if (!confirmed) return;
    const { error } = await supabase.from("checkpoints").delete().eq("id", c.id);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف البوابة. حاول مرة أخرى"));
      return;
    }
    // من القائمتين فقط، فلا تضيع تعديلات بقية البوابات غير المحفوظة
    setItems((prev) => prev.filter((x) => x.id !== c.id));
    setSaved((prev) => prev.filter((x) => x.id !== c.id));
    toast.success("حُذفت البوابة");
  };

  const discard = async () => {
    const confirmed = await confirmAction({
      title: "التراجع عن التعديلات؟",
      description: "تعود البوابات إلى آخر حالة محفوظة، وتُحذف البوابات التي أضفتها ولم تحفظها.",
      confirmLabel: "تراجع عن التعديلات",
      destructive: true,
    });
    if (!confirmed) return;
    setItems(saved);
    setShowErrors(false);
  };

  const saveAll = async () => {
    if (!ownedId || saveRunning.current) return;
    if (items.some((c) => !c.name_ar.trim())) {
      setShowErrors(true);
      toast.error("اكتب اسماً لكل بوابة قبل الحفظ");
      return;
    }
    saveRunning.current = true;
    setSaving(true);
    const fields = (c: Checkpoint) => ({
      name_ar: c.name_ar.trim(),
      checkpoint_type: c.checkpoint_type,
      capacity: c.capacity || 0,
      color: c.color,
      is_active: c.is_active,
    });
    const updates = items.filter((c) => !isNew(c) && isChanged(c));
    const inserts = items.filter(isNew);
    const nextOrder = Math.max(-1, ...saved.map((c) => c.display_order)) + 1;

    // التعديلات أولاً ثم الإضافة في طلب واحد: إن تعثر الحفظ فإعادة المحاولة لا تكرر بوابة
    let failure: unknown = null;
    for (const c of updates) {
      const { error } = await supabase.from("checkpoints").update(fields(c)).eq("id", c.id);
      if (error) {
        failure = error;
        break;
      }
    }
    if (!failure && inserts.length) {
      const { error } = await supabase.from("checkpoints").insert(inserts.map((c, i) => ({ ...fields(c), event_id: ownedId, display_order: nextOrder + i })));
      if (error) failure = error;
    }
    if (failure) {
      saveRunning.current = false;
      setSaving(false);
      toast.error(describeError(failure, "تعذّر حفظ البوابات. حاول مرة أخرى"));
      return;
    }
    await load();
    saveRunning.current = false;
    setSaving(false);
    setShowErrors(false);
    toast.success("حُفظت البوابات");
  };

  /* ======================= حقول البوابة، مشتركة بين البطاقة والجدول ======================= */

  const nameMissing = (c: Checkpoint) => showErrors && !c.name_ar.trim();

  const colorField = (c: Checkpoint) => (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="لون البوابة" className="grid h-10 w-10 flex-none place-items-center rounded-lg border border-input bg-card outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring">
          <i className="h-4 w-4 rounded-full" style={{ background: `#${c.color}` }} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <div className="grid grid-cols-4 gap-1">
          {COLORS.map((color, i) => (
            <button
              key={color}
              type="button"
              aria-label={`اللون ${i + 1}`}
              aria-pressed={c.color === color}
              onClick={() => update(c.id, { color })}
              className="grid h-10 w-10 place-items-center rounded-lg outline-none transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
            >
              <i className={`h-5 w-5 rounded-full ${c.color === color ? "ring-2 ring-foreground ring-offset-2 ring-offset-popover" : ""}`} style={{ background: `#${color}` }} />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );

  const nameField = (c: Checkpoint, className: string) => (
    <Input
      data-gate-name={c.id}
      value={c.name_ar}
      onChange={(e) => update(c.id, { name_ar: e.target.value })}
      placeholder="مثال: البوابة الشمالية"
      aria-label="اسم البوابة"
      aria-invalid={nameMissing(c)}
      className={className}
    />
  );

  const typeField = (c: Checkpoint, className: string) => (
    <Select value={c.checkpoint_type} onValueChange={(v) => update(c.id, { checkpoint_type: v })}>
      <SelectTrigger aria-label="نوع البوابة" className={className}><SelectValue /></SelectTrigger>
      <SelectContent>
        {TYPE_OPTIONS.map((o) => (
          <SelectItem key={o.v} value={o.v}>
            <span className="flex items-center gap-2"><o.icon className="h-4 w-4 text-muted-foreground" />{o.l}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  const capacityField = (c: Checkpoint, className: string) => (
    <Input
      type="number"
      inputMode="numeric"
      min={0}
      value={c.capacity || ""}
      onChange={(e) => update(c.id, { capacity: Math.max(0, parseInt(e.target.value, 10) || 0) })}
      placeholder="غير محددة"
      aria-label="السعة"
      className={className}
    />
  );

  const staffLabel = (c: Checkpoint) =>
    c.assigned_user_id ? <span className="font-semibold text-foreground">{staffNames[c.assigned_user_id] || "موظف معيَّن"}</span> : "لم يُعيَّن";

  const unsavedNote = (c: Checkpoint) =>
    isChanged(c) && <p className="text-xs leading-[18px] text-[#9A5F12]">{isNew(c) ? "جديدة، لم تُحفظ بعد" : "معدّلة، لم تُحفظ بعد"}</p>;

  const deleteButton = (c: Checkpoint) => (
    <Button variant="ghost" size="icon" onClick={() => remove(c)} className="flex-none text-destructive hover:text-destructive" aria-label={c.name_ar ? `حذف بوابة ${c.name_ar}` : "حذف البوابة"}>
      <Trash2 className="h-4 w-4" />
    </Button>
  );

  return (
    <EventPageShell
      page={page}
      eventId={eventId}
      active="checkpoints"
      title="البوابات"
      description="حدّد بوابات الدخول والخروج والقاعات قبل الفعالية"
      loading={loading}
      error={loadError}
      onRetry={() => {
        setLoading(true);
        setLoadError(false);
        load();
      }}
      unsavedChanges={dirty}
      actions={<Button variant={items.length ? "outline" : "default"} onClick={addRow}><Plus className="h-4 w-4" /> إضافة بوابة</Button>}
    >
      {() => (
        <>
          {items.length === 0 ? (
            <div className="rounded-2xl bg-card shadow-soft">
              <EmptyState
                icon={DoorOpen}
                title="لا توجد بوابات بعد"
                description="أضف بوابات الدخول والخروج والقاعات التي تريد متابعة الحضور عندها"
                action={<Button onClick={addRow}><Plus className="h-4 w-4" /> أضف أول بوابة</Button>}
              />
            </div>
          ) : (
            <Panel flush title="البوابات">
              {/* الشاشات الأضيق من عرض الجدول: بطاقة لكل بوابة بحقولها */}
              <ul className="grid gap-3 px-6 pb-6 sm:grid-cols-2 xl:hidden">
                {items.map((c) => (
                  <li key={c.id} className="space-y-3 rounded-xl bg-muted/50 p-4">
                    <div className="flex items-center gap-2">
                      {colorField(c)}
                      {nameField(c, "min-w-0 flex-1")}
                      {deleteButton(c)}
                    </div>
                    {nameMissing(c) && <p className="text-xs leading-[18px] text-destructive">اكتب اسم البوابة</p>}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <span className="block text-xs leading-[18px] text-muted-foreground">النوع</span>
                        {typeField(c, "")}
                      </div>
                      <div className="space-y-1.5">
                        <span className="block text-xs leading-[18px] text-muted-foreground">السعة</span>
                        {capacityField(c, "")}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <p className="min-w-0 text-xs leading-[18px] text-muted-foreground">الموظف المعيَّن: {staffLabel(c)}</p>
                      <label htmlFor={`gate-active-card-${c.id}`} className="flex min-h-10 flex-none cursor-pointer items-center gap-2 text-sm">
                        مفعّلة
                        <Switch id={`gate-active-card-${c.id}`} checked={c.is_active} onCheckedChange={(v) => update(c.id, { is_active: v })} />
                      </label>
                    </div>
                    {unsavedNote(c)}
                  </li>
                ))}
              </ul>

              <div className="hidden xl:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">اللون</TableHead>
                      <TableHead>الاسم</TableHead>
                      <TableHead>النوع</TableHead>
                      <TableHead>السعة</TableHead>
                      <TableHead>الموظف المعيَّن</TableHead>
                      <TableHead>مفعّلة</TableHead>
                      <TableHead className="pe-6"><span className="sr-only">حذف</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="ps-6">{colorField(c)}</TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            {nameField(c, "w-56")}
                            {nameMissing(c) ? <p className="text-xs leading-[18px] text-destructive">اكتب اسم البوابة</p> : unsavedNote(c)}
                          </div>
                        </TableCell>
                        <TableCell>{typeField(c, "w-32")}</TableCell>
                        <TableCell>{capacityField(c, "w-28")}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{staffLabel(c)}</TableCell>
                        <TableCell>
                          <Switch checked={c.is_active} onCheckedChange={(v) => update(c.id, { is_active: v })} aria-label="مفعّلة" />
                        </TableCell>
                        <TableCell className="pe-6 text-end">{deleteButton(c)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </Panel>
          )}

          <Panel title="كيف تعمل البوابات؟">
            <ul className="list-disc space-y-1.5 ps-5 text-sm leading-6 text-muted-foreground">
              <li>أنشئ بوابة لكل مدخل أو مخرج أو قاعة تريد متابعة الحضور عندها.</li>
              <li>في شاشة تسجيل الحضور تختار البوابة، فتُسجَّل عليها كل عملية مسح.</li>
              <li>السعة تُحسب بها نسبة الضغط في الخارطة الحرارية. اتركها فارغة إن لم تكن للبوابة سعة محددة.</li>
              <li>ربط موظف ببوابة بعينها يتم من فريق نكفيك حالياً، فتواصل مع الدعم إن احتجت ذلك.</li>
            </ul>
          </Panel>

          {/* يبقى ظاهراً أسفل الشاشة ما دامت هناك تعديلات، أينما وصل التمرير. السمة تُبعد شارة الوضع التجريبي عنه */}
          {dirty && (
            <div data-sticky-actions role="status" className="sticky bottom-3 z-10 flex items-center gap-2 rounded-2xl bg-card py-3 pe-3 ps-4 shadow-soft-lg sm:bottom-4 sm:gap-2.5 sm:py-4 sm:pe-4 sm:ps-5">
              <i className="h-2 w-2 flex-none rounded-full bg-[#CC8E3D]" />
              <p className="min-w-0 flex-1 text-sm font-semibold leading-5">تغييرات غير محفوظة</p>
              <Button variant="ghost" className="flex-none px-3" onClick={discard} disabled={saving}>تراجع</Button>
              <Button className="flex-none" onClick={saveAll} disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ
              </Button>
            </div>
          )}
        </>
      )}
    </EventPageShell>
  );
};

// تبديل الفعالية في الرابط يبدأ الصفحة من جديد، فلا تبقى بيانات فعالية تحت اسم أخرى
const EventCheckpointsPage = () => {
  const { eventId } = useParams();
  return <EventCheckpoints key={eventId} />;
};

export default EventCheckpointsPage;
