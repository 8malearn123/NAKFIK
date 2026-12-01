import { useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Ticket } from "lucide-react";
import EmptyState from "@/components/app/EmptyState";
import Panel from "@/components/app/Panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatMoney, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import TicketFields, { type TicketBrand, type TicketPatch } from "./TicketFields";
import {
  DEFAULT_BADGE_COLOR, emptyTicket, ticketFromRow, ticketPayload, ticketsCountLabel, validateTicket,
  type TicketDraft, type TicketRow,
} from "./ticketForm";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_HEAD, WARNING_NOTE } from "./ui";
import { focusFirstInvalid } from "./focus";

interface EventTicketsSectionProps {
  eventId: string;
  tickets: TicketRow[];
  onTicketsChange: (next: TicketRow[]) => void;
  brand: TicketBrand | null;
  // الحد الأقصى للحضور المحفوظ وعدد المسجلين، لتنبيه المنظم حين يكتمل العدد
  maxAttendees: number | null;
  attendees: number;
  // ينقل المنظم إلى حقل الحد الأقصى للحضور في نموذج الفعالية
  onEditCapacity: () => void;
}

/** تذاكر الفعالية بعد إنشائها: تعديل الاسم والسعر والكمية، إيقاف تذكرة، وإضافة تذكرة جديدة */
const EventTicketsSection = ({ eventId, tickets, onTicketsChange, brand, maxAttendees, attendees, onEditCapacity }: EventTicketsSectionProps) => {
  const [draft, setDraft] = useState<TicketDraft | null>(null);
  // الصف الجاري تعديله، أو null عند إضافة تذكرة جديدة
  const [editing, setEditing] = useState<TicketRow | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // أحدث قائمة حتى لو انتهى طلبان متقاربان بترتيب مختلف
  const latest = useRef(tickets);
  latest.current = tickets;
  const commit = (update: (current: TicketRow[]) => TicketRow[]) => {
    const next = update(latest.current);
    latest.current = next;
    onTicketsChange(next);
  };

  const sold = editing?.quantity_sold || 0;
  const errors = draft && showErrors ? validateTicket(draft, sold) : {};

  const open = (row: TicketRow | null) => {
    setEditing(row);
    setDraft(row ? ticketFromRow(row) : emptyTicket());
    setShowErrors(false);
  };
  const close = () => {
    setDraft(null);
    setEditing(null);
  };

  const patchDraft = (patch: TicketPatch) =>
    setDraft((current) => (current ? { ...current, ...(typeof patch === "function" ? patch(current) : patch) } : current));

  const save = async () => {
    if (!draft) return;
    if (Object.keys(validateTicket(draft, sold)).length > 0) {
      setShowErrors(true);
      focusFirstInvalid(bodyRef.current);
      return;
    }
    setSaving(true);
    const payload = ticketPayload(draft, editing?.type);
    const { data, error } = editing
      ? await supabase.from("tickets").update(payload as never).eq("id", editing.id).select("*").single()
      // القيم الابتدائية صريحة حتى تظهر التذكرة الجديدة مفعّلة وبلا مبيعات
      : await supabase.from("tickets").insert({ ...payload, event_id: eventId, is_active: true, quantity_sold: 0 } as never).select("*").single();
    setSaving(false);
    if (error || !data) {
      toast.error(describeError(error, "تعذّر حفظ التذكرة. حاول مرة أخرى"));
      return;
    }
    const saved = data as unknown as TicketRow;
    commit((current) => (editing ? current.map((t) => (t.id === saved.id ? saved : t)) : [...current, saved]));
    toast.success(editing ? "حُفظت التذكرة" : "أُضيفت التذكرة");
    close();
  };

  const toggleActive = async (row: TicketRow, active: boolean) => {
    setTogglingId(row.id);
    const { error } = await supabase.from("tickets").update({ is_active: active }).eq("id", row.id);
    setTogglingId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر تغيير حالة التذكرة. حاول مرة أخرى"));
      return;
    }
    commit((current) => current.map((t) => (t.id === row.id ? { ...t, is_active: active } : t)));
    toast.success(active ? "فُعّلت التذكرة" : "أُوقفت التذكرة");
  };

  const activeSeats = tickets.filter((t) => t.is_active !== false).reduce((sum, t) => sum + (t.quantity_total || 0), 0);
  const full = !!maxAttendees && attendees >= maxAttendees;
  const overCapacity = !!maxAttendees && !full && activeSeats > maxAttendees;

  return (
    <Panel
      title="التذاكر"
      description="تُحفظ كل تذكرة فور تعديلها. التذكرة الموقوفة تختفي من صفحة الفعالية ومن خيارات الدعوة."
      actions={
        tickets.length > 0 ? (
          <Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={() => open(null)}>
            <Plus className="h-4 w-4" /> إضافة تذكرة
          </Button>
        ) : undefined
      }
      bodyClassName="space-y-4"
    >
      {(full || overCapacity) && (
        <div className={cn(WARNING_NOTE, "flex flex-wrap items-center justify-between gap-x-4 gap-y-2")}>
          <p className="min-w-0 flex-1 basis-56">
            {full
              ? `اكتمل العدد: ${formatNumber(attendees)} من ${formatNumber(maxAttendees!)}. لزيادة المقاعد ارفع الحد الأقصى للحضور ثم زد كمية التذكرة.`
              : `مجموع التذاكر المفعّلة ${formatNumber(activeSeats)}، والتسجيل يتوقف عند الحد الأقصى للحضور (${formatNumber(maxAttendees!)}).`}
          </p>
          <Button variant="outline" size="sm" className="h-10 flex-none sm:h-9" onClick={onEditCapacity}>تعديل الحد الأقصى</Button>
        </div>
      )}

      {tickets.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="لا توجد تذاكر بعد"
          description="أضف تذكرة واحدة على الأقل، فالتذاكر من بيانات الفعالية المطلوبة للمراجعة."
          action={<Button variant="soft" size="sm" className="h-10 sm:h-9" onClick={() => open(null)}><Plus className="h-4 w-4" /> إضافة تذكرة</Button>}
        />
      ) : (
        <ul className="divide-y divide-border">
          {tickets.map((row) => {
            const active = row.is_active !== false;
            const price = row.price || 0;
            return (
              <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
                <span
                  className={cn("grid h-9 w-9 flex-none place-items-center rounded-[10px] text-white", !active && "opacity-50")}
                  style={{ background: row.badge_color || DEFAULT_BADGE_COLOR }}
                >
                  <Ticket className="h-[17px] w-[17px]" />
                </span>
                <div className={cn("min-w-0 flex-1", !active && "opacity-60")}>
                  <p className="flex items-center gap-2 text-sm font-semibold leading-[22px]">
                    <span className="truncate">{row.name_ar}</span>
                    {row.badge_tier_label && (
                      <span className="flex-none rounded-full bg-[#F1EFF4] px-2 text-xs font-semibold leading-5 text-[#5F5968]">{row.badge_tier_label}</span>
                    )}
                  </p>
                  <p className="text-xs leading-[18px] text-muted-foreground">
                    {price === 0 ? "مجانية" : formatMoney(price)}
                    {" · "}المباع {formatNumber(row.quantity_sold || 0)} من {formatNumber(row.quantity_total || 0)}
                    {row.visibility === "private" && " · خاصة"}
                    {row.is_for_sale === false && " · للعرض فقط"}
                  </p>
                </div>
                <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
                  <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Switch
                      checked={active}
                      disabled={togglingId === row.id}
                      onCheckedChange={(checked) => toggleActive(row, checked)}
                      aria-label={`تفعيل «${row.name_ar}»`}
                    />
                    {active ? "مفعّلة" : "موقوفة"}
                  </label>
                  <Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={() => open(row)} aria-label={`تعديل «${row.name_ar}»`}>
                    <Pencil className="h-4 w-4" /> تعديل
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!draft} onOpenChange={(isOpen) => { if (!isOpen && !saving) close(); }}>
        <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-2xl`}>
          <DialogHeader className={DIALOG_HEAD}>
            <DialogTitle>{editing ? "تعديل التذكرة" : "تذكرة جديدة"}</DialogTitle>
            <DialogDescription>
              {sold > 0
                ? `المباع منها حتى الآن: ${ticketsCountLabel(sold)}. السعر الجديد يسري على الحجوزات القادمة فقط.`
                : "تُحفظ التذكرة عند الضغط على «حفظ التذكرة»."}
            </DialogDescription>
          </DialogHeader>
          <div ref={bodyRef} className={`${DIALOG_BODY} divide-y divide-border [&>*:first-child]:pt-0 [&>*:last-child]:pb-0 [&>*]:py-4`}>
            {draft && (
              <TicketFields idPrefix="ticket-dialog" ticket={draft} onChange={patchDraft} errors={errors} brand={brand} sold={sold} surface="card" />
            )}
          </div>
          <DialogFooter className={DIALOG_FOOT}>
            <Button className="flex-1 sm:flex-none" onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} حفظ التذكرة
            </Button>
            <Button variant="outline" onClick={close} disabled={saving}>إلغاء</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
};

export default EventTicketsSection;
