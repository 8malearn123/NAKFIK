import { useRef, useState } from "react";
import { toast } from "sonner";
import { CalendarClock, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import Panel from "@/components/app/Panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatTime } from "@/lib/format";
import SessionFields from "./SessionFields";
import {
  emptySession, sessionFromRow, sessionPayload, sortSessions, validateSession,
  type SessionDraft, type SessionRow,
} from "./sessionForm";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_HEAD } from "./ui";
import { focusFirstInvalid } from "./focus";

interface EventSessionsSectionProps {
  eventId: string;
  sessions: SessionRow[];
  onSessionsChange: (next: SessionRow[]) => void;
  // يوم الفعالية المحفوظ (YYYY-MM-DD)، وتُنسب إليه أوقات الجلسات
  day: string;
}

const timeRange = (row: SessionRow) => {
  if (!row.start_time) return "بلا وقت محدد";
  return row.end_time ? `${formatTime(row.start_time)} إلى ${formatTime(row.end_time)}` : formatTime(row.start_time);
};

/** جلسات الفعالية بعد إنشائها: إضافة وتعديل وحذف، مرتبة بوقت بدايتها كما يراها الزائر */
const EventSessionsSection = ({ eventId, sessions, onSessionsChange, day }: EventSessionsSectionProps) => {
  const [draft, setDraft] = useState<SessionDraft | null>(null);
  // الصف الجاري تعديله، أو null عند إضافة جلسة جديدة
  const [editing, setEditing] = useState<SessionRow | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // أحدث قائمة حتى لو انتهى طلبان متقاربان بترتيب مختلف
  const latest = useRef(sessions);
  latest.current = sessions;
  const commit = (next: SessionRow[]) => {
    latest.current = next;
    onSessionsChange(next);
  };

  const errors = draft && showErrors ? validateSession(draft) : {};

  const open = (row: SessionRow | null) => {
    setEditing(row);
    setDraft(row ? sessionFromRow(row) : emptySession());
    setShowErrors(false);
  };
  const close = () => {
    setDraft(null);
    setEditing(null);
  };

  // صفحة الفعالية تعرض الجلسات بعمود الترتيب، فنحفظه مطابقاً لوقت البداية
  const persistOrder = async (list: SessionRow[]) =>
    Promise.all(
      sortSessions(list).map(async (row, index) => {
        if (row.session_order === index) return row;
        const { error } = await supabase.from("sessions").update({ session_order: index }).eq("id", row.id);
        // ما تعذّر حفظ ترتيبه يبقى برقمه القديم ليُعاد مع الحفظ التالي
        return error ? row : { ...row, session_order: index };
      }),
    );

  const save = async () => {
    if (!draft) return;
    if (Object.keys(validateSession(draft)).length > 0) {
      setShowErrors(true);
      focusFirstInvalid(bodyRef.current);
      return;
    }
    setSaving(true);
    const payload = sessionPayload(draft, day);
    const { data, error } = editing
      ? await supabase.from("sessions").update(payload as never).eq("id", editing.id).select("*").single()
      : await supabase.from("sessions").insert({ ...payload, event_id: eventId, session_order: latest.current.length } as never).select("*").single();
    if (error || !data) {
      setSaving(false);
      toast.error(describeError(error, "تعذّر حفظ الجلسة. حاول مرة أخرى"));
      return;
    }
    const saved = data as unknown as SessionRow;
    const merged = editing ? latest.current.map((s) => (s.id === saved.id ? saved : s)) : [...latest.current, saved];
    commit(await persistOrder(merged));
    setSaving(false);
    toast.success(editing ? "حُفظت الجلسة" : "أُضيفت الجلسة");
    close();
  };

  const remove = async (row: SessionRow) => {
    const ok = await confirmAction({
      title: `حذف جلسة «${row.title_ar}»؟`,
      description: "تُحذف من جدول الفعالية في صفحتها العامة، ولا يمكن التراجع.",
      confirmLabel: "حذف الجلسة",
      destructive: true,
    });
    if (!ok) return;
    setDeletingId(row.id);
    const { error } = await supabase.from("sessions").delete().eq("id", row.id);
    setDeletingId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف الجلسة. حاول مرة أخرى"));
      return;
    }
    commit(latest.current.filter((s) => s.id !== row.id));
    toast.success("حُذفت الجلسة");
  };

  return (
    <Panel
      title="الجلسات"
      description="تُحفظ كل جلسة فور تعديلها، وتظهر في صفحة الفعالية مرتبة بوقت بدايتها."
      actions={
        sessions.length > 0 ? (
          <Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={() => open(null)}>
            <Plus className="h-4 w-4" /> إضافة جلسة
          </Button>
        ) : undefined
      }
    >
      {sessions.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="لا توجد جلسات بعد"
          description="أضف جلسات الفعالية ومتحدثيها ليظهر جدولها في صفحتها العامة. الجلسات اختيارية."
          action={<Button variant="soft" size="sm" className="h-10 sm:h-9" onClick={() => open(null)}><Plus className="h-4 w-4" /> إضافة جلسة</Button>}
        />
      ) : (
        <ul className="divide-y divide-border">
          {sessions.map((row) => {
            const details = [row.speaker_name, row.location].filter(Boolean).join(" · ");
            return (
              <li key={row.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-[18px] text-muted-foreground">{timeRange(row)}</p>
                  <p className="truncate text-sm font-semibold leading-[22px]">{row.title_ar}</p>
                  {details && <p className="truncate text-xs leading-[18px] text-muted-foreground">{details}</p>}
                </div>
                <div className="flex flex-none items-center gap-1">
                  <Button variant="ghost" size="icon" onClick={() => open(row)} aria-label={`تعديل جلسة «${row.title_ar}»`}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive hover:text-destructive"
                    onClick={() => remove(row)}
                    disabled={deletingId === row.id}
                    aria-label={`حذف جلسة «${row.title_ar}»`}
                  >
                    {deletingId === row.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!draft} onOpenChange={(isOpen) => { if (!isOpen && !saving) close(); }}>
        <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-xl`}>
          <DialogHeader className={DIALOG_HEAD}>
            <DialogTitle>{editing ? "تعديل الجلسة" : "جلسة جديدة"}</DialogTitle>
            <DialogDescription>أوقات الجلسات تُنسب إلى يوم بداية الفعالية.</DialogDescription>
          </DialogHeader>
          <div ref={bodyRef} className={DIALOG_BODY}>
            {draft && (
              <SessionFields
                idPrefix="session-dialog"
                session={draft}
                onChange={(patch) => setDraft((current) => (current ? { ...current, ...patch } : current))}
                errors={errors}
              />
            )}
          </div>
          <DialogFooter className={DIALOG_FOOT}>
            <Button className="flex-1 sm:flex-none" onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} حفظ الجلسة
            </Button>
            <Button variant="outline" onClick={close} disabled={saving}>إلغاء</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
};

export default EventSessionsSection;
