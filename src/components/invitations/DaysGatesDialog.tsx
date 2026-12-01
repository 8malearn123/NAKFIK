import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CalendarDays, ChevronDown, DoorOpen, Plus, Save, Trash2, X } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import StatusBadge from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { formatNumber } from "@/lib/format";
import { gateCount, type Inv } from "@/lib/invitations";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_HEAD, FOCUS, HINT, ICON_TILE, WARNING_NOTE } from "./ui";

interface Day { id: string; day_number: number; day_date: string; title: string | null; notes: string | null }
interface Gate { id: string; name_ar: string; gate_type: string }
interface GateLink { id: string; gate_id: string; day_id: string }

interface DaysGatesDialogProps {
  inv: Inv | null;
  onOpenChange: (open: boolean) => void;
}

const DAY_ORDINALS = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع"];
const UNAVAILABLE = "هذه الميزة غير مفعّلة في حسابك حالياً. تواصل مع الدعم لتفعيلها.";
const gateKind = (type: string) => (type === "exit" ? "خروج" : "دخول");

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="space-y-1.5">
    <Label>{label}</Label>
    {children}
  </div>
);

/** للمناسبات الكبيرة: أيام متعددة يُسجَّل حضور كل منها مستقلاً، وبوابات دخول وخروج */
const DaysGatesDialog = ({ inv, onOpenChange }: DaysGatesDialogProps) => {
  const [days, setDays] = useState<Day[]>([]);
  const [daysReady, setDaysReady] = useState(true);
  const [gates, setGates] = useState<Gate[]>([]);
  const [links, setLinks] = useState<GateLink[]>([]);
  const [gatesReady, setGatesReady] = useState(true);
  const [newGate, setNewGate] = useState({ name: "", type: "entry" });

  const loadGates = async (invId: string) => {
    const res = await supabase.from("invitation_gates" as any).select("id, name_ar, gate_type").eq("invitation_id", invId).order("display_order");
    if (res.error) { setGatesReady(false); setGates([]); setLinks([]); return; }
    setGatesReady(true);
    const list = ((res.data as any) || []) as Gate[];
    setGates(list);
    if (!list.length) return setLinks([]);
    const linksRes = await supabase.from("invitation_gate_days" as any).select("id, gate_id, day_id").in("gate_id", list.map((g) => g.id));
    setLinks(linksRes.error ? [] : (((linksRes.data as any) || []) as GateLink[]));
  };

  const loadDays = async (invId: string) => {
    const { data, error } = await supabase.from("invitation_days" as any).select("*").eq("invitation_id", invId).order("day_number");
    if (error) { setDaysReady(false); setDays([]); return; }
    setDaysReady(true);
    setDays(((data as any) || []) as Day[]);
  };

  useEffect(() => {
    if (!inv) return;
    setNewGate({ name: "", type: "entry" });
    loadDays(inv.id);
    loadGates(inv.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inv?.id]);

  if (!inv) return null;

  const addGate = async () => {
    if (!newGate.name.trim()) return;
    const { error } = await supabase.from("invitation_gates" as any).insert({
      invitation_id: inv.id, name_ar: newGate.name.trim(), gate_type: newGate.type, display_order: gates.length,
    } as any);
    if (error) { setGatesReady(false); return toast.error(UNAVAILABLE); }
    setNewGate({ name: "", type: "entry" });
    loadGates(inv.id);
  };

  const removeGate = async (gate: Gate) => {
    if (!(await confirmAction({ title: `حذف «${gate.name_ar}»؟`, description: "تُزال البوابة من كل الأيام المسندة إليها.", confirmLabel: "حذف البوابة", destructive: true }))) return;
    await supabase.from("invitation_gates" as any).delete().eq("id", gate.id);
    loadGates(inv.id);
  };

  const linkGate = async (gateId: string, dayId: string) => {
    const { data, error } = await supabase.from("invitation_gate_days" as any).insert({ gate_id: gateId, day_id: dayId } as any).select().single();
    if (error) return toast.error(error.message.includes("duplicate") ? "البوابة مسندة لهذا اليوم مسبقاً" : "تعذّر إسناد البوابة");
    setLinks((prev) => [...prev, data as any]);
  };

  const unlinkGate = async (linkId: string) => {
    await supabase.from("invitation_gate_days" as any).delete().eq("id", linkId);
    setLinks((prev) => prev.filter((l) => l.id !== linkId));
  };

  const addDay = async () => {
    const maxN = Math.max(0, ...days.map((d) => d.day_number));
    const base = days.length ? new Date(days[days.length - 1].day_date) : new Date(inv.event_date);
    if (days.length) base.setDate(base.getDate() + 1);
    const { error } = await supabase.from("invitation_days" as any).insert({
      invitation_id: inv.id,
      day_number: maxN + 1,
      day_date: `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`,
      title: `اليوم ${DAY_ORDINALS[maxN] || maxN + 1}`,
    } as any);
    if (error) { setDaysReady(false); return toast.error(UNAVAILABLE); }
    loadDays(inv.id);
  };

  const patchDay = (id: string, patch: Partial<Day>) => setDays((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));

  const saveDay = async (d: Day) => {
    const { error } = await supabase.from("invitation_days" as any).update({ title: d.title, day_date: d.day_date, notes: d.notes } as any).eq("id", d.id);
    if (error) return toast.error("تعذّر حفظ اليوم");
    toast.success("حُفظ اليوم");
  };

  const removeDay = async (d: Day) => {
    if (!(await confirmAction({ title: `حذف «${d.title || `اليوم ${d.day_number}`}»؟`, description: "يُحذف اليوم مع إسناد بواباته.", confirmLabel: "حذف اليوم", destructive: true }))) return;
    await supabase.from("invitation_days" as any).delete().eq("id", d.id);
    loadDays(inv.id);
  };

  return (
    <Dialog open={!!inv} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-2xl`}>
        <DialogHeader className={DIALOG_HEAD}>
          <DialogTitle>الأيام والبوابات</DialogTitle>
          <DialogDescription>للمناسبات الكبيرة فقط: أكثر من يوم، أو أكثر من باب دخول. المناسبة ليوم واحد لا تحتاج شيئاً من هذا.</DialogDescription>
        </DialogHeader>
        <div className={DIALOG_BODY}>
          {!daysReady ? (
            <p className={WARNING_NOTE}>{UNAVAILABLE}</p>
          ) : (
            <>
              <details className="group rounded-xl bg-muted/50">
                <summary className={`flex cursor-pointer select-none list-none items-center gap-3 rounded-xl p-4 [&::-webkit-details-marker]:hidden ${FOCUS}`}>
                  <span className={ICON_TILE}><DoorOpen className="h-[17px] w-[17px]" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-[22px]">بوابات المناسبة</span>
                    <span className="block text-xs leading-[18px] text-muted-foreground">{gates.length ? gateCount(gates.length) : "اختياري، للمناسبات الكبيرة"}</span>
                  </span>
                  <ChevronDown className="h-4 w-4 flex-none text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-3 px-4 pb-4">
                  {!gatesReady ? (
                    <p className={WARNING_NOTE}>{UNAVAILABLE}</p>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-2">
                        {gates.length === 0 && <span className={HINT}>بدون بوابات تستخدم زرَّي «دخول» و«خروج» في شاشة تسجيل الحضور.</span>}
                        {gates.map((g) => (
                          <StatusBadge key={g.id} tone={g.gate_type === "exit" ? "warning" : "success"}>
                            {g.name_ar}، {gateKind(g.gate_type)}
                            <button type="button" aria-label={`حذف ${g.name_ar}`} onClick={() => removeGate(g)} className={`rounded-sm opacity-70 transition-opacity hover:opacity-100 ${FOCUS}`}><X className="h-3 w-3" /></button>
                          </StatusBadge>
                        ))}
                      </div>
                      <div className="grid gap-3 sm:grid-cols-[1fr_7rem_auto] sm:items-end">
                        <Field label="اسم البوابة"><Input value={newGate.name} onChange={(e) => setNewGate({ ...newGate, name: e.target.value })} placeholder="البوابة الرئيسية" /></Field>
                        <Field label="النوع">
                          <Select value={newGate.type} onValueChange={(v) => setNewGate({ ...newGate, type: v })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="entry">دخول</SelectItem>
                              <SelectItem value="exit">خروج</SelectItem>
                            </SelectContent>
                          </Select>
                        </Field>
                        <Button variant="outline" onClick={addGate} disabled={!newGate.name.trim()}><Plus className="h-4 w-4" /> إضافة بوابة</Button>
                      </div>
                    </>
                  )}
                </div>
              </details>

              {days.length === 0 ? (
                <EmptyState
                  icon={CalendarDays}
                  title="مناسبتك ليوم واحد"
                  description="أضف أياماً فقط إذا كانت المناسبة تمتد لأكثر من يوم، فيُسجَّل حضور كل يوم مستقلاً"
                  action={<Button size="sm" variant="soft" onClick={addDay}><Plus className="h-4 w-4" /> إضافة يوم</Button>}
                />
              ) : (
                <>
                  <div className="space-y-3">
                    {days.map((d) => {
                      const dayLinks = links.filter((l) => l.day_id === d.id);
                      const linked = dayLinks.map((l) => ({ link: l, gate: gates.find((g) => g.id === l.gate_id) })).filter((x): x is { link: GateLink; gate: Gate } => !!x.gate);
                      const addable = gates.filter((g) => !dayLinks.some((l) => l.gate_id === g.id));
                      return (
                        <div key={d.id} className="space-y-3 rounded-xl bg-muted/50 p-4">
                          <div className="flex items-center gap-3">
                            <span className={`${ICON_TILE} text-sm font-bold`}>{formatNumber(d.day_number)}</span>
                            <p className="min-w-0 flex-1 truncate text-sm font-semibold leading-[22px]">{d.title || `اليوم ${formatNumber(d.day_number)}`}</p>
                            <Button size="sm" variant="outline" onClick={() => saveDay(d)}><Save className="h-4 w-4" /> حفظ</Button>
                            <Button size="icon" variant="ghost" className="h-9 w-9 flex-none text-muted-foreground hover:text-destructive" aria-label="حذف اليوم" onClick={() => removeDay(d)}><Trash2 className="h-4 w-4" /></Button>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <Field label="عنوان اليوم"><Input value={d.title || ""} onChange={(e) => patchDay(d.id, { title: e.target.value })} /></Field>
                            <Field label="التاريخ"><Input dir="ltr" className="block" type="date" value={d.day_date} onChange={(e) => patchDay(d.id, { day_date: e.target.value })} /></Field>
                          </div>
                          <Field label="ملاحظات التجهيز"><Input value={d.notes || ""} onChange={(e) => patchDay(d.id, { notes: e.target.value })} placeholder="القاعة، الضيافة" /></Field>
                          {gatesReady && gates.length > 0 && (
                            <details className="group rounded-lg bg-card">
                              <summary className={`flex cursor-pointer select-none list-none items-center gap-2 rounded-lg px-3 py-2.5 text-[13px] font-semibold leading-5 [&::-webkit-details-marker]:hidden ${FOCUS}`}>
                                <DoorOpen className="h-4 w-4 flex-none text-primary" /> بوابات هذا اليوم
                                <span className="font-normal text-muted-foreground">({linked.length ? `${formatNumber(linked.length)} مسندة` : "الكل يعمل"})</span>
                                <ChevronDown className="ms-auto h-4 w-4 flex-none text-muted-foreground transition-transform group-open:rotate-180" />
                              </summary>
                              <div className="space-y-2.5 px-3 pb-3">
                                <div className="flex flex-wrap gap-2">
                                  {linked.length === 0 && <span className={HINT}>لا بوابات مسندة، فكل بوابات المناسبة تعمل في هذا اليوم.</span>}
                                  {linked.map(({ link, gate }) => (
                                    <StatusBadge key={link.id} tone="primary">
                                      {gate.name_ar}، {gateKind(gate.gate_type)}
                                      <button type="button" aria-label={`إلغاء إسناد ${gate.name_ar}`} onClick={() => unlinkGate(link.id)} className={`rounded-sm opacity-70 transition-opacity hover:opacity-100 ${FOCUS}`}><X className="h-3 w-3" /></button>
                                    </StatusBadge>
                                  ))}
                                </div>
                                {addable.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className={HINT}>اضغط للإسناد:</span>
                                    {addable.map((g) => (
                                      <button key={g.id} type="button" onClick={() => linkGate(g.id, d.id)} className={`inline-flex h-7 items-center gap-1 rounded-lg bg-muted/50 px-2.5 text-xs font-semibold text-primary transition-colors hover:bg-secondary ${FOCUS}`}>
                                        <Plus className="h-3 w-3" /> {g.name_ar}، {gateKind(g.gate_type)}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </details>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <Button variant="outline" className="w-full" onClick={addDay}><Plus className="h-4 w-4" /> إضافة يوم</Button>
                </>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DaysGatesDialog;
