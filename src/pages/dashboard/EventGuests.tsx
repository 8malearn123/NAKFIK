import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  Bell, CheckCircle2, Clock, Copy, Download, FileSpreadsheet, Loader2, MoreHorizontal, Pencil, Plus, Search, Send,
  Settings as SettingsIcon, Trash2, TrendingUp, Upload, Users, X,
} from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import StatusBadge from "@/components/app/StatusBadge";
import EventPageShell from "@/components/event-pages/EventPageShell";
import GuestFormDialog from "@/components/event-pages/GuestFormDialog";
import GuestSendDialog from "@/components/event-pages/GuestSendDialog";
import {
  CHANNELS, GUEST_STATES, TEMPLATE_VARS, channelLinks, defaultTemplate, eventChannels, fillTemplate, guestState, inviteSubject,
  inviteeCount, linkTarget, newRsvpToken, rsvpUrl, templateFor, ticketLabel,
  type ChannelKey, type ChannelLink, type EventGuest, type GuestState, type SendKind, type TicketOption,
} from "@/components/event-pages/eventGuests";
import { copyText } from "@/components/event-pages/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useEventPage, type EventRow } from "@/hooks/useEventPage";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { formatDate, formatDateShort, formatNumber, formatPercent, formatTime, percent } from "@/lib/format";
import { parseGuestFile, type ParsedGuest } from "@/lib/guestImport";
import { toLatinDigits } from "@/lib/phone";

type Filter = "all" | GuestState;

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "الكل" },
  { key: "confirmed", label: "مؤكدون" },
  { key: "invited", label: "بانتظار الرد" },
  { key: "not_sent", label: "لم تُرسل" },
];

const SEND_MODES = [
  { key: "manual", label: "يدوي", hint: "أرسل أنا متى أردت" },
  { key: "auto", label: "بعد الإضافة", hint: "تفتح نافذة الإرسال فور إضافة مدعو" },
];

const PAGE_SIZE = 50;
const PREVIEW_ROWS = 50;
const IMPORT_CHUNK = 500;

interface ImportPreview {
  fileName: string;
  // برقم جوال صحيح، فيُضافون
  ready: ParsedGuest[];
  // بلا رقم أو برقم غير صحيح: الدعوة تُرسل على الجوال فلا يُضافون
  blocked: ParsedGuest[];
  duplicates: number;
  skipped: number;
}

interface RowSend {
  kind: SendKind;
  links: ChannelLink[];
  message: string;
}

// العدد مع معدوده بالصيغة الصحيحة: حقل واحد، حقلان، 3 حقول، 11 حقلاً
const fieldCount = (n: number) => {
  const tail = n % 100;
  if (n === 1) return "حقل واحد";
  if (n === 2) return "حقلان";
  if (tail >= 3 && tail <= 10) return `${formatNumber(n)} حقول`;
  if (tail >= 11) return `${formatNumber(n)} حقلاً`;
  return `${formatNumber(n)} حقل`;
};

const stamp = (value: string) => `${formatDateShort(value)}، ${formatTime(value)}`;

const tileClass = (active: boolean) =>
  `rounded-xl p-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? "bg-secondary text-primary ring-2 ring-primary" : "bg-muted/50 text-muted-foreground hover:bg-secondary"}`;

const EventGuests = () => {
  const { eventId } = useParams();
  const { user } = useAuth();
  const page = useEventPage(eventId);
  // بيانات الصفحة تُحمَّل بعد التأكد أن الفعالية موجودة وتتبع هذا الحساب
  const ownedId = page.event?.id;

  const [guests, setGuests] = useState<EventGuest[]>([]);
  // نسخة فورية من القائمة للإجراءات المتتالية السريعة (تعليم الإرسال مدعواً بعد مدعو)
  const guestsRef = useRef<EventGuest[]>([]);
  const [tickets, setTickets] = useState<TicketOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [form, setForm] = useState<{ guest: EventGuest | null } | null>(null);
  const [queue, setQueue] = useState<{ kind: SendKind; guests: EventGuest[] } | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [showAllPreview, setShowAllPreview] = useState(false);
  const [bulkTicketId, setBulkTicketId] = useState("");
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [draftChannels, setDraftChannels] = useState<string[]>([]);
  const [draftMode, setDraftMode] = useState("manual");
  const [draftTemplate, setDraftTemplate] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  // حارس فوري ضد بدء الاستيراد مرتين بضغطتين متتاليتين
  const importRunning = useRef(false);

  const applyGuests = (list: EventGuest[]) => {
    guestsRef.current = list;
    setGuests(list);
  };

  const loadData = useCallback(async (): Promise<EventGuest[] | null> => {
    if (!ownedId) return null;
    const [guestRes, ticketRes] = await Promise.all([
      supabase.from("event_guests").select("*").eq("event_id", ownedId).order("created_at", { ascending: false }),
      supabase.from("tickets").select("id, name_ar, badge_color, badge_tier_label").eq("event_id", ownedId).eq("is_active", true).order("created_at"),
    ]);
    if (guestRes.error) {
      describeError(guestRes.error);
      setLoadError(true);
      setLoading(false);
      return null;
    }
    const list = (guestRes.data ?? []) as unknown as EventGuest[];
    const ticketList = (ticketRes.data ?? []) as TicketOption[];
    guestsRef.current = list;
    setGuests(list);
    setTickets(ticketList);
    setBulkTicketId((prev) => prev || ticketList[0]?.id || "");
    setLoadError(false);
    setLoading(false);
    return list;
  }, [ownedId]);

  useEffect(() => {
    if (ownedId) loadData();
  }, [ownedId, loadData]);

  useEffect(() => setLimit(PAGE_SIZE), [filter, search]);

  const counts = useMemo(() => {
    const c = { all: guests.length, confirmed: 0, invited: 0, not_sent: 0 };
    for (const g of guests) c[guestState(g)] += 1;
    return c;
  }, [guests]);

  const visible = useMemo(() => {
    const q = toLatinDigits(search).trim().toLowerCase();
    const digits = q.replace(/\D/g, "").replace(/^0/, "");
    return guests.filter((g) => {
      if (filter !== "all" && guestState(g) !== filter) return false;
      if (!q) return true;
      return g.guest_name.toLowerCase().includes(q) || (digits.length >= 3 && (g.guest_phone || "").replace(/\D/g, "").includes(digits));
    });
  }, [guests, filter, search]);

  const unsent = useMemo(() => guests.filter((g) => guestState(g) === "not_sent"), [guests]);
  const waiting = useMemo(() => guests.filter((g) => guestState(g) === "invited"), [guests]);

  /* ======================= الإرسال ======================= */

  const markSent = (guest: EventGuest, channel: ChannelKey | null) => {
    const current = guestsRef.current.find((g) => g.id === guest.id);
    if (!current) return;
    const now = new Date().toISOString();
    const sentChannels = Array.from(new Set([...(current.invite_sent_channels ?? []), ...(channel ? [channel] : [])]));
    applyGuests(guestsRef.current.map((g) => (g.id === guest.id ? { ...g, invite_sent_at: now, invite_sent_channels: sentChannels } : g)));
    supabase
      .from("event_guests")
      .update({ invite_sent_at: now, invite_sent_channels: sentChannels, invite_send_status: "sent" })
      .eq("id", guest.id)
      .then(({ error }) => {
        if (error) toast.error(describeError(error, "تعذّر حفظ حالة الإرسال، وقد تظهر الدعوة غير مُرسلة بعد تحديث الصفحة"), { id: "invite-sent-failed" });
      });
  };

  // بعد الضغطة لا أثناءها: تغيّر حالة الصف أثناء الضغط يبدّل الرابط قبل أن يفتحه المتصفح
  const sentAfterClick = (guest: EventGuest, channel: ChannelKey) => {
    window.setTimeout(() => markSent(guest, channel), 0);
  };

  const rowSend = (event: EventRow, g: EventGuest): RowSend | null => {
    const state = guestState(g);
    if (state === "confirmed") return null;
    const kind: SendKind = state === "invited" ? "remind" : "invite";
    const message = fillTemplate(templateFor(kind, event), event, g);
    return { kind, message, links: channelLinks(eventChannels(event), g, message, inviteSubject(event)) };
  };

  const copyLink = async (g: EventGuest) => {
    if (!g.rsvp_token) {
      toast.error("لا يوجد رابط دعوة لهذا المدعو");
      return;
    }
    if (await copyText(rsvpUrl(g.rsvp_token))) toast.success("نُسخ رابط الدعوة");
    else toast.error("تعذّر النسخ من هذا المتصفح");
  };

  const copyInvite = async (g: EventGuest, message: string) => {
    if (await copyText(message)) {
      markSent(g, null);
      toast.success("نُسخت الدعوة مع الرابط");
    } else {
      toast.error("تعذّر النسخ من هذا المتصفح");
    }
  };

  /* ======================= الإضافة والتعديل والحذف ======================= */

  const handleSaved = (saved: EventGuest, created: boolean) => {
    applyGuests(created ? [saved, ...guestsRef.current] : guestsRef.current.map((g) => (g.id === saved.id ? { ...g, ...saved } : g)));
    if (created && page.event?.invite_send_mode === "auto") setQueue({ kind: "invite", guests: [saved] });
  };

  const removeGuest = async (g: EventGuest) => {
    const companions = guestsRef.current.filter((x) => x.parent_guest_id === g.id).length;
    const confirmed = await confirmAction({
      title: `حذف «${g.guest_name}»؟`,
      description: [
        "يُحذف من قائمة المدعوين ويتوقف رابط دعوته عن العمل.",
        guestState(g) === "confirmed" ? "سبق أن أكّد حضوره، وسيُلغى تأكيده." : "",
        companions ? `ويُحذف معه مرافقوه (${formatNumber(companions)}).` : "",
      ].filter(Boolean).join(" "),
      confirmLabel: "حذف المدعو",
      destructive: true,
    });
    if (!confirmed) return;
    const { error } = await supabase.from("event_guests").delete().eq("id", g.id);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف المدعو. حاول مرة أخرى"));
      return;
    }
    applyGuests(guestsRef.current.filter((x) => x.id !== g.id && x.parent_guest_id !== g.id));
    toast.success("حُذف المدعو");
  };

  /* ======================= الاستيراد ======================= */

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("حجم الملف أكبر من 5 ميجابايت");
      return;
    }
    setReading(true);
    try {
      const result = await parseGuestFile(file, guestsRef.current);
      if (!result.guests.length) {
        toast.error(result.duplicates ? "كل من في الملف موجودون مسبقاً في القائمة" : "لم نجد أسماء في الملف. تأكد أن فيه عموداً للأسماء وعموداً لأرقام الجوال");
        return;
      }
      setPreview({
        fileName: file.name,
        ready: result.guests.filter((g) => g.phoneValid),
        blocked: result.guests.filter((g) => !g.phoneValid),
        duplicates: result.duplicates,
        skipped: result.skipped,
      });
      setShowAllPreview(false);
    } catch {
      toast.error("تعذّرت قراءة الملف. جرّب ملف Excel (xlsx) أو CSV");
    } finally {
      setReading(false);
    }
  };

  const importGuests = async () => {
    if (!preview || !ownedId || !user || importRunning.current) return;
    const rows = preview.ready;
    if (!rows.length) return;
    importRunning.current = true;
    setImporting(true);
    const total = rows.length + preview.blocked.length + preview.duplicates + preview.skipped;
    const { data: batch, error: batchError } = await supabase
      .from("guest_import_batches")
      .insert({ event_id: ownedId, imported_by: user.id, file_name: preview.fileName, total_rows: total, valid_rows: rows.length, skipped_rows: total - rows.length, status: "processing" })
      .select("id")
      .single();
    if (batchError || !batch) {
      importRunning.current = false;
      setImporting(false);
      toast.error(describeError(batchError, "تعذّر استيراد القائمة. حاول مرة أخرى"));
      return;
    }

    // دفعات متتالية: إن تعثرت واحدة نعرف كم أُضيف فعلاً ولا ندّعي نجاح الكل
    let added = 0;
    let failure: unknown = null;
    for (let i = 0; i < rows.length && !failure; i += IMPORT_CHUNK) {
      const chunk = rows.slice(i, i + IMPORT_CHUNK);
      const { error } = await supabase.from("event_guests").insert(
        chunk.map((r) => ({
          event_id: ownedId,
          imported_by: user.id,
          guest_name: r.name,
          guest_phone: r.phone ?? "",
          guest_email: r.email,
          ticket_id: bulkTicketId || null,
          import_batch_id: batch.id,
          rsvp_status: "not_sent",
          rsvp_token: newRsvpToken(),
        })),
      );
      if (error) failure = error;
      else added += chunk.length;
    }

    const { error: closeError } = await supabase
      .from("guest_import_batches")
      .update({ status: failure ? "failed" : "completed", valid_rows: added })
      .eq("id", batch.id);
    if (closeError) describeError(closeError);

    const fresh = await loadData();
    importRunning.current = false;
    setImporting(false);
    if (failure) {
      if (!added) {
        toast.error(describeError(failure, "تعذّر استيراد القائمة. حاول مرة أخرى"));
        return;
      }
      describeError(failure);
      toast.error(`تمت إضافة ${formatNumber(added)} من أصل ${formatNumber(rows.length)} فقط. ارفع الملف مرة أخرى لإضافة الباقي، ومن أُضيف لن يتكرر`);
      setPreview(null);
      return;
    }
    toast.success(`تمت إضافة ${inviteeCount(added)}`);
    setPreview(null);
    if (page.event?.invite_send_mode === "auto" && fresh) {
      const imported = fresh.filter((g) => g.import_batch_id === batch.id);
      if (imported.length) setQueue({ kind: "invite", guests: imported });
    }
  };

  /* ======================= الإعدادات والتنزيل ======================= */

  const openSettings = (event: EventRow) => {
    setDraftChannels(eventChannels(event));
    setDraftMode(event.invite_send_mode || "manual");
    setDraftTemplate(event.invite_message_template || "");
    setShowSettings(true);
  };

  const saveSettings = async () => {
    if (!ownedId || savingSettings) return;
    setSavingSettings(true);
    const { error } = await supabase
      .from("events")
      .update({
        invite_channels: draftChannels.length ? draftChannels : ["whatsapp"],
        invite_send_mode: draftMode,
        invite_message_template: draftTemplate.trim() || null,
      })
      .eq("id", ownedId);
    if (error) {
      setSavingSettings(false);
      toast.error(describeError(error, "تعذّر حفظ الإعدادات. حاول مرة أخرى"));
      return;
    }
    await page.reload();
    setSavingSettings(false);
    toast.success("حُفظت إعدادات الدعوات");
    setShowSettings(false);
  };

  const exportGuests = async (event: EventRow) => {
    try {
      const XLSX = await import("xlsx");
      const rows = guestsRef.current.map((g, i) => {
        const tk = tickets.find((t) => t.id === g.ticket_id);
        return {
          "م": i + 1,
          "الاسم": g.guest_name,
          "رقم الجوال": g.guest_phone,
          "البريد الإلكتروني": g.guest_email || "",
          "فئة البطاقة": tk ? ticketLabel(tk) : "",
          "الحالة": GUEST_STATES[guestState(g)].label,
          "وقت الإرسال": g.invite_sent_at ? `${formatDate(g.invite_sent_at)} ${formatTime(g.invite_sent_at)}` : "",
          "وقت التأكيد": g.confirmed_at ? `${formatDate(g.confirmed_at)} ${formatTime(g.confirmed_at)}` : "",
          "رابط الدعوة": g.rsvp_token ? rsvpUrl(g.rsvp_token) : "",
        };
      });
      const sheet = XLSX.utils.json_to_sheet(rows);
      sheet["!cols"] = [{ wch: 5 }, { wch: 28 }, { wch: 16 }, { wch: 26 }, { wch: 18 }, { wch: 16 }, { wch: 22 }, { wch: 22 }, { wch: 60 }];
      const book = XLSX.utils.book_new();
      // ورقة من اليمين إلى اليسار
      book.Workbook = { Views: [{ RTL: true }] };
      XLSX.utils.book_append_sheet(book, sheet, "المدعوون");
      XLSX.writeFile(book, `مدعوو-${event.title_ar.replace(/[\\/:*?"<>|]/g, " ").trim() || "الفعالية"}.xlsx`);
    } catch {
      toast.error("تعذّر تنزيل القائمة. حاول مرة أخرى");
    }
  };

  const downloadTemplate = async () => {
    try {
      const XLSX = await import("xlsx");
      const sheet = XLSX.utils.aoa_to_sheet([
        ["الاسم", "رقم الجوال", "البريد الإلكتروني"],
        ["محمد الغامدي", "0501234567", ""],
        ["نورة العتيبي", "0559876543", "noura@example.com"],
      ]);
      sheet["!cols"] = [{ wch: 28 }, { wch: 18 }, { wch: 28 }];
      const book = XLSX.utils.book_new();
      book.Workbook = { Views: [{ RTL: true }] };
      XLSX.utils.book_append_sheet(book, sheet, "المدعوون");
      XLSX.writeFile(book, "نموذج-قائمة-المدعوين.xlsx");
    } catch {
      toast.error("تعذّر تنزيل النموذج. حاول مرة أخرى");
    }
  };

  /* ======================= أجزاء العرض ======================= */

  const sendControl = (g: EventGuest, send: RowSend | null, className: string) => {
    if (!send) return null;
    const first = send.links[0];
    if (!first) {
      return (
        <Button variant="outline" className={className} onClick={() => copyInvite(g, send.message)}>
          <Copy className="h-4 w-4" /> نسخ الدعوة
        </Button>
      );
    }
    const channel = CHANNELS[first.channel];
    const fresh = send.kind === "invite";
    return (
      <Button asChild variant={fresh ? "soft" : "outline"} className={className}>
        <a
          href={first.href}
          {...linkTarget(first.href)}
          title={fresh ? "إرسال الدعوة" : "إرسال تذكير"}
          aria-label={`${fresh ? "إرسال الدعوة إلى" : "تذكير"} ${g.guest_name} عبر ${channel.label}`}
          onClick={() => sentAfterClick(g, first.channel)}
        >
          <channel.icon className="h-4 w-4" /> {channel.short}
        </a>
      </Button>
    );
  };

  const rowMenu = (g: EventGuest, send: RowSend | null) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="flex-none text-muted-foreground" aria-label={`إجراءات ${g.guest_name}`}>
          <MoreHorizontal className="h-[18px] w-[18px]" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem className="min-h-10" onClick={() => setForm({ guest: g })}><Pencil className="h-4 w-4" /> تعديل البيانات</DropdownMenuItem>
        <DropdownMenuItem className="min-h-10" onClick={() => copyLink(g)}><Copy className="h-4 w-4" /> نسخ رابط الدعوة</DropdownMenuItem>
        {(send?.links ?? []).slice(1).map((l) => {
          const channel = CHANNELS[l.channel];
          return (
            <DropdownMenuItem key={l.channel} asChild className="min-h-10">
              <a href={l.href} {...linkTarget(l.href)} onClick={() => sentAfterClick(g, l.channel)}>
                <channel.icon className="h-4 w-4" /> إرسال عبر {channel.label}
              </a>
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-10 text-destructive focus:text-destructive" onClick={() => removeGuest(g)}><Trash2 className="h-4 w-4" /> حذف المدعو</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const previewRows = preview ? [...preview.blocked.map((g) => ({ g, ok: false })), ...preview.ready.map((g) => ({ g, ok: true }))] : [];

  return (
    <EventPageShell
      page={page}
      eventId={eventId}
      active="guests"
      title="قائمة المدعوين"
      description="أضف المدعوين وأرسل لكل واحد رابط تأكيد حضوره"
      loading={loading}
      error={loadError}
      onRetry={() => {
        setLoading(true);
        setLoadError(false);
        loadData();
      }}
      actions={
        page.event && (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="خيارات القائمة"><MoreHorizontal className="h-[18px] w-[18px]" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem className="min-h-10" onClick={() => page.event && openSettings(page.event)}><SettingsIcon className="h-4 w-4" /> إعدادات الدعوات</DropdownMenuItem>
                <DropdownMenuItem className="min-h-10" onClick={downloadTemplate}><FileSpreadsheet className="h-4 w-4" /> تنزيل نموذج القائمة</DropdownMenuItem>
                {guests.length > 0 && (
                  <DropdownMenuItem className="min-h-10" onClick={() => page.event && exportGuests(page.event)}><Download className="h-4 w-4" /> تنزيل القائمة (Excel)</DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={reading}>
              {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} رفع قائمة
            </Button>
            <Button onClick={() => setForm({ guest: null })}><Plus className="h-4 w-4" /> إضافة مدعو</Button>
          </>
        )
      }
      skeleton={
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-36 animate-pulse rounded-2xl bg-card shadow-soft" />)}
          </div>
          <div className="h-96 animate-pulse rounded-2xl bg-card shadow-soft" />
        </>
      }
    >
      {(event) => (
        <>
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv,.txt" className="hidden" onChange={handleFile} />

          {/* معاينة الملف قبل الإضافة */}
          {preview && (
            <Panel
              flush
              title="معاينة القائمة"
              description={<bdi>{preview.fileName}</bdi>}
              actions={<Button variant="ghost" size="icon" aria-label="إغلاق المعاينة" onClick={() => setPreview(null)}><X className="h-4 w-4" /></Button>}
            >
              <div className="space-y-4 px-6 pb-4">
                <div className="flex flex-wrap gap-2">
                  <StatusBadge tone="success">سيُضافون: {formatNumber(preview.ready.length)}</StatusBadge>
                  {preview.blocked.length > 0 && <StatusBadge tone="danger">لن يُضافوا: {formatNumber(preview.blocked.length)}</StatusBadge>}
                  {preview.duplicates > 0 && <StatusBadge tone="neutral">مكررون: {formatNumber(preview.duplicates)}</StatusBadge>}
                  {preview.skipped > 0 && <StatusBadge tone="neutral">صفوف بلا اسم: {formatNumber(preview.skipped)}</StatusBadge>}
                </div>
                {(preview.blocked.length > 0 || preview.duplicates > 0) && (
                  <p className="text-[13px] leading-5 text-muted-foreground">
                    {preview.blocked.length > 0 && "من لن يُضافوا ينقصهم رقم جوال صحيح، فصحّح أرقامهم في الملف وارفعه مرة أخرى. "}
                    {preview.duplicates > 0 && "المكررون موجودون في القائمة أو تكرروا داخل الملف، فتخطيناهم."}
                  </p>
                )}
                {tickets.length > 0 && preview.ready.length > 0 && (
                  <div className="space-y-1.5 sm:max-w-sm">
                    <Label htmlFor="import-ticket">فئة البطاقة لكل من في الملف</Label>
                    <Select value={bulkTicketId} onValueChange={setBulkTicketId}>
                      <SelectTrigger id="import-ticket"><SelectValue /></SelectTrigger>
                      <SelectContent>{tickets.map((t) => <SelectItem key={t.id} value={t.id}>{ticketLabel(t)}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                )}
              </div>
              <ul className="max-h-72 divide-y divide-border overflow-y-auto border-y border-border">
                {(showAllPreview ? previewRows : previewRows.slice(0, PREVIEW_ROWS)).map(({ g, ok }, i) => (
                  <li key={i} className="flex items-center gap-3 px-6 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium leading-[22px]">{g.name}</p>
                      {!ok && (
                        <p className="text-xs leading-[18px] text-[#B42F24]">
                          {g.phone ? <>رقم غير صحيح: <bdi dir="ltr">{g.phone}</bdi></> : "بلا رقم جوال"}
                        </p>
                      )}
                    </div>
                    {ok && <bdi dir="ltr" className="flex-none text-[13px] text-muted-foreground">{g.phone}</bdi>}
                  </li>
                ))}
              </ul>
              {previewRows.length > PREVIEW_ROWS && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-3 text-[13px] leading-5 text-muted-foreground">
                  <span>
                    {showAllPreview
                      ? `كل الصفوف: ${formatNumber(previewRows.length)}`
                      : `تُعرض أول ${formatNumber(PREVIEW_ROWS)} من أصل ${formatNumber(previewRows.length)}`}
                  </span>
                  <Button variant="ghost" size="sm" className="h-10 sm:h-9" onClick={() => setShowAllPreview((v) => !v)}>
                    {showAllPreview ? "عرض أقل" : "عرض الكل"}
                  </Button>
                </div>
              )}
              <div className="flex flex-wrap gap-2.5 px-6 py-4">
                <Button onClick={importGuests} disabled={importing || preview.ready.length === 0}>
                  {importing && <Loader2 className="h-4 w-4 animate-spin" />}
                  {importing ? "جارٍ الإضافة..." : preview.ready.length ? `إضافة ${inviteeCount(preview.ready.length)}` : "لا أحد للإضافة"}
                </Button>
                <Button variant="outline" onClick={() => setPreview(null)} disabled={importing}>إلغاء</Button>
              </div>
            </Panel>
          )}

          {/* الأرقام */}
          <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
            <StatCard label="إجمالي المدعوين" value={formatNumber(counts.all)} icon={Users} />
            <StatCard label="مؤكدون" value={formatNumber(counts.confirmed)} icon={CheckCircle2} />
            <StatCard
              label="بانتظار الرد"
              value={formatNumber(counts.invited)}
              icon={Clock}
              note={counts.not_sent > 0 ? `${formatNumber(counts.not_sent)} لم تُرسل لهم بعد` : undefined}
            />
            <StatCard label="نسبة التأكيد" value={formatPercent(percent(counts.confirmed, counts.all))} icon={TrendingUp} />
          </div>

          {/* التصفية والبحث */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="w-full sm:w-auto">
              <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
                {FILTERS.map((f) => (
                  <TabsTrigger key={f.key} value={f.key} className="flex-1 gap-1 px-2 sm:flex-none sm:gap-1.5 sm:px-4">
                    {f.label}
                    <span className="text-xs font-normal text-muted-foreground">{formatNumber(counts[f.key])}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <div className="relative w-full sm:ms-auto sm:w-72">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="ابحث بالاسم أو رقم الجوال" aria-label="ابحث في المدعوين" value={search} onChange={(e) => setSearch(e.target.value)} className="ps-9" />
            </div>
          </div>

          {/* القائمة */}
          <Panel
            flush
            title="المدعوون"
            actions={
              (unsent.length > 0 || waiting.length > 0) && (
                <div className="flex flex-wrap gap-2">
                  {unsent.length > 0 && (
                    <Button variant="soft" onClick={() => setQueue({ kind: "invite", guests: unsent })}>
                      <Send className="h-4 w-4" /> إرسال الدعوات ({formatNumber(unsent.length)})
                    </Button>
                  )}
                  {waiting.length > 0 && (
                    <Button variant={unsent.length > 0 ? "outline" : "soft"} onClick={() => setQueue({ kind: "remind", guests: waiting })}>
                      <Bell className="h-4 w-4" /> تذكير من لم يؤكد ({formatNumber(waiting.length)})
                    </Button>
                  )}
                </div>
              )
            }
          >
            {guests.length === 0 ? (
              <EmptyState
                icon={Users}
                title="لا يوجد مدعوون بعد"
                description="أضف المدعوين واحداً واحداً، أو ارفع ملف Excel فيه الأسماء وأرقام الجوال"
                action={
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Button onClick={() => setForm({ guest: null })}><Plus className="h-4 w-4" /> إضافة مدعو</Button>
                    <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={reading}><Upload className="h-4 w-4" /> رفع قائمة</Button>
                  </div>
                }
              />
            ) : visible.length === 0 ? (
              <EmptyState
                icon={Search}
                title={search ? "لا يوجد مدعو يطابق بحثك" : "لا يوجد مدعوون بهذه الحالة"}
                action={<Button variant="outline" onClick={() => { setFilter("all"); setSearch(""); }}>عرض الكل</Button>}
              />
            ) : (
              <>
                {/* الجوال: صفوف مضغوطة بدل الجدول */}
                <ul className="divide-y divide-border border-t border-border sm:hidden">
                  {visible.slice(0, limit).map((g) => {
                    const tk = tickets.find((t) => t.id === g.ticket_id);
                    const state = GUEST_STATES[guestState(g)];
                    const send = rowSend(event, g);
                    return (
                      <li key={g.id} className="flex items-center gap-1.5 py-3 pe-2 ps-4">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold leading-[22px]">{g.guest_name}</p>
                          <p className="truncate text-xs leading-[18px] text-muted-foreground">
                            <bdi dir="ltr">{g.guest_phone}</bdi>
                            {tk && <> · <bdi>{tk.badge_tier_label || tk.name_ar}</bdi></>}
                          </p>
                          <div className="mt-1.5"><StatusBadge tone={state.tone}>{state.label}</StatusBadge></div>
                        </div>
                        {sendControl(g, send, "flex-none px-3")}
                        {rowMenu(g, send)}
                      </li>
                    );
                  })}
                </ul>

                <div className="hidden sm:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="ps-6">المدعو</TableHead>
                        <TableHead>فئة البطاقة</TableHead>
                        <TableHead>الحالة</TableHead>
                        <TableHead className="hidden lg:table-cell">بيانات إضافية</TableHead>
                        <TableHead className="pe-6"><span className="sr-only">الإجراءات</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visible.slice(0, limit).map((g) => {
                        const tk = tickets.find((t) => t.id === g.ticket_id);
                        const key = guestState(g);
                        const state = GUEST_STATES[key];
                        const at = key === "confirmed" ? g.confirmed_at : key === "invited" ? g.invite_sent_at : null;
                        const dataKeys = g.extra_data ? Object.keys(g.extra_data).filter((k) => g.extra_data?.[k]) : [];
                        const send = rowSend(event, g);
                        return (
                          <TableRow key={g.id}>
                            <TableCell className="ps-6">
                              <p className="font-semibold leading-[22px]">{g.guest_name}</p>
                              <p className="flex flex-wrap gap-x-2 text-xs leading-[18px] text-muted-foreground">
                                <bdi dir="ltr">{g.guest_phone}</bdi>
                                {g.guest_email && <bdi dir="ltr">{g.guest_email}</bdi>}
                              </p>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {tk ? (
                                <span className="inline-flex items-center gap-2">
                                  <i className="h-2 w-2 flex-none rounded-full" style={{ backgroundColor: tk.badge_color || "#492C5A" }} />
                                  <bdi>{tk.badge_tier_label || tk.name_ar}</bdi>
                                </span>
                              ) : <span className="text-xs text-muted-foreground">بلا فئة</span>}
                            </TableCell>
                            <TableCell>
                              <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
                              {at && <p className="mt-1 whitespace-nowrap text-xs leading-[18px] text-muted-foreground">{stamp(at)}</p>}
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground lg:table-cell">
                              {dataKeys.length > 0 && fieldCount(dataKeys.length)}
                            </TableCell>
                            <TableCell className="pe-6">
                              <div className="flex items-center justify-end gap-1.5">
                                {sendControl(g, send, "px-3")}
                                {rowMenu(g, send)}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {visible.length > limit && (
                  <div className="border-t border-border p-3 text-center">
                    <Button variant="ghost" onClick={() => setLimit((l) => l + PAGE_SIZE * 2)}>عرض المزيد ({formatNumber(visible.length - limit)})</Button>
                  </div>
                )}
              </>
            )}
          </Panel>

          <GuestFormDialog
            open={form !== null}
            onOpenChange={(open) => { if (!open) setForm(null); }}
            eventId={event.id}
            guest={form?.guest ?? null}
            guests={guests}
            tickets={tickets}
            onSaved={handleSaved}
          />

          <GuestSendDialog
            open={queue !== null}
            onOpenChange={(open) => { if (!open) setQueue(null); }}
            kind={queue?.kind ?? "invite"}
            guests={queue?.guests ?? []}
            event={event}
            onSent={markSent}
          />

          {/* إعدادات الدعوات */}
          <Dialog open={showSettings} onOpenChange={setShowSettings}>
            <DialogContent dir="rtl" className="max-h-[90dvh] max-w-lg overflow-y-auto">
              <DialogHeader className="pe-6 text-start">
                <DialogTitle>إعدادات الدعوات</DialogTitle>
                <DialogDescription>تنطبق على كل المدعوين في هذه الفعالية</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label>قنوات الإرسال</Label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {(Object.keys(CHANNELS) as ChannelKey[]).map((key) => {
                      const channel = CHANNELS[key];
                      const active = draftChannels.includes(key);
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDraftChannels((p) => (active ? p.filter((c) => c !== key) : [...p, key]))}
                          className={`${tileClass(active)} flex flex-col items-center gap-1.5`}
                        >
                          <channel.icon className="h-5 w-5" />
                          <span className="text-xs font-semibold">{channel.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs leading-[18px] text-muted-foreground">
                    الإرسال من جوالك أو بريدك أنت. نجهّز الرسالة ونفتحها، وأنت تضغط إرسال.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label>متى ترسل؟</Label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {SEND_MODES.map((o) => (
                      <button key={o.key} type="button" aria-pressed={draftMode === o.key} onClick={() => setDraftMode(o.key)} className={`${tileClass(draftMode === o.key)} text-start`}>
                        <span className="block text-sm font-bold">{o.label}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{o.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="invite-template">نص الدعوة (اختياري)</Label>
                  <Textarea
                    id="invite-template"
                    className="min-h-[168px] leading-7"
                    placeholder={defaultTemplate("invite", event)}
                    value={draftTemplate}
                    onChange={(e) => setDraftTemplate(e.target.value)}
                  />
                  <p className="flex flex-wrap items-center gap-1.5 text-xs leading-[18px] text-muted-foreground">
                    تُستبدل ببيانات كل مدعو:
                    {TEMPLATE_VARS.map((v) => <code key={v} className="rounded bg-muted px-1.5 py-0.5"><bdi dir="ltr">{`{${v}}`}</bdi></code>)}
                  </p>
                  <p className="text-xs leading-[18px] text-muted-foreground">
                    اتركه فارغاً لاعتماد النص الظاهر في الخانة. وإن خلا نصك من <bdi dir="ltr">{"{link}"}</bdi> أضفنا رابط التأكيد آخر الرسالة.
                  </p>
                </div>
              </div>
              <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-start">
                <Button onClick={saveSettings} disabled={savingSettings || draftChannels.length === 0}>
                  {savingSettings && <Loader2 className="h-4 w-4 animate-spin" />} حفظ الإعدادات
                </Button>
                <Button variant="outline" onClick={() => setShowSettings(false)}>إلغاء</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </EventPageShell>
  );
};

// تبديل الفعالية في الرابط يبدأ الصفحة من جديد، فلا تبقى بيانات فعالية تحت اسم أخرى
const EventGuestsPage = () => {
  const { eventId } = useParams();
  return <EventGuests key={eventId} />;
};

export default EventGuestsPage;
