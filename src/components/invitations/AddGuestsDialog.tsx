import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, Check, Download, FileSpreadsheet, ListChecks, Loader2, PencilLine, Upload, Users } from "lucide-react";
import EmptyState from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { formatNumber } from "@/lib/format";
import { parseGuestFile, parseGuestText, type ParseResult } from "@/lib/guestImport";
import { GUEST_TIERS, TIER_KEYS, guestCount, guestsOf, type Guest } from "@/lib/invitations";
import { cn } from "@/lib/utils";
import { DIALOG_BODY, DIALOG_CLS, DIALOG_FOOT, DIALOG_HEAD, FOCUS, HINT, ICON_TILE, choiceCls } from "./ui";

interface AddGuestsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // الوجهة: مدعوو مناسبة، أو قائمة محفوظة (listId) تُستخدم لاحقاً في أي مناسبة
  invitationId?: string;
  listId?: string;
  organizationId: string | null;
  existing: Pick<Guest, "guest_name" | "guest_phone">[];
  onAdded: (count: number) => void;
  // التبويب الذي تُفتح عليه النافذة
  initialMode?: AddGuestsMode;
}

export type AddGuestsMode = "write" | "file" | "lists";
type Mode = AddGuestsMode;
const EMPTY: ParseResult = { guests: [], skipped: 0, duplicates: 0 };
const PREVIEW_ROWS = 60;

const EXAMPLE = "أحمد العتيبي 0501234567\nسارة القحطاني 0555555555\nنورة الشمري";

/** إضافة المدعوين دفعة واحدة: كتابة أو لصق، ملف إكسل، أو من قائمة محفوظة */
const AddGuestsDialog = ({ open, onOpenChange, invitationId, listId: targetListId, organizationId, existing, onAdded, initialMode = "write" }: AddGuestsDialogProps) => {
  const toList = !!targetListId;
  const [mode, setMode] = useState<Mode>("write");
  const [text, setText] = useState("");
  const [fileResult, setFileResult] = useState<ParseResult | null>(null);
  const [fileName, setFileName] = useState("");
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tier, setTier] = useState<string>("regular");
  const [saving, setSaving] = useState(false);
  const [lists, setLists] = useState<{ id: string; name: string; count: number }[] | null>(null);
  const [listId, setListId] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setText("");
    setFileResult(null);
    setFileName("");
    setTier("regular");
    setListId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // القوائم المحفوظة تُحمَّل عند فتح تبويبها أول مرة
  useEffect(() => {
    if (!open || toList || mode !== "lists" || lists !== null || !organizationId) return;
    supabase
      .from("guest_lists")
      .select("id, name, guest_list_contacts(count)")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        setLists(((data as any[]) || []).map((l) => ({ id: l.id, name: l.name, count: l.guest_list_contacts?.[0]?.count || 0 })));
      });
  }, [open, toList, mode, lists, organizationId]);

  const textResult = useMemo(() => parseGuestText(text, existing), [text, existing]);
  const result = mode === "write" ? textResult : mode === "file" ? fileResult ?? EMPTY : EMPTY;
  const invalidPhones = result.guests.filter((g) => g.phone && !g.phoneValid).length;
  const noPhones = result.guests.filter((g) => !g.phone).length;

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error("حجم الملف أكبر من 5 ميجابايت");
    setReading(true);
    try {
      const parsed = await parseGuestFile(file, existing);
      setFileResult(parsed);
      setFileName(file.name);
      if (!parsed.guests.length) toast.error(parsed.duplicates ? "كل من في الملف موجودون مسبقاً في المناسبة" : "لم نجد أسماء في الملف. تأكد أن فيه عموداً للأسماء");
    } catch {
      toast.error("تعذّرت قراءة الملف. جرّب ملف إكسل (xlsx) أو CSV");
    } finally {
      setReading(false);
    }
  };

  const downloadSample = async () => {
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.aoa_to_sheet([["الاسم", "الجوال"], ["أحمد العتيبي", "0501234567"], ["سارة القحطاني", "0555555555"]]);
    sheet["!cols"] = [{ wch: 28 }, { wch: 18 }];
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "المدعوون");
    XLSX.writeFile(book, "نموذج-قائمة-المدعوين.xlsx");
  };

  const addParsed = async () => {
    if (!result.guests.length) return;
    setSaving(true);
    if (toList) {
      const contacts = result.guests.map((g) => ({ list_id: targetListId, guest_name: g.name, guest_phone: g.phone, guest_email: g.email }));
      const { error: listError } = await supabase.from("guest_list_contacts").insert(contacts as any);
      setSaving(false);
      if (listError) return toast.error("تعذّرت الإضافة إلى القائمة. حاول مرة أخرى");
      toast.success(`أُضيف ${guestCount(contacts.length)} إلى القائمة`);
      onAdded(contacts.length);
      onOpenChange(false);
      return;
    }
    const rows = result.guests.map((g) => ({
      invitation_id: invitationId,
      guest_name: g.name,
      guest_phone: g.phone,
      guest_email: g.email,
      guest_tier: tier,
    }));
    let { error } = await supabase.from("private_invitation_guests").insert(rows as any);
    // قاعدة بيانات لم يُضف لها عمود التصنيف بعد: نحفظ المدعوين بلا تصنيف
    if (error?.message?.includes("guest_tier")) {
      ({ error } = await supabase.from("private_invitation_guests").insert(rows.map(({ guest_tier: _omit, ...rest }) => rest) as any));
    }
    setSaving(false);
    if (error) return toast.error("تعذّرت إضافة المدعوين. حاول مرة أخرى");
    toast.success(`أُضيف ${guestCount(rows.length)}`);
    onAdded(rows.length);
    onOpenChange(false);
  };

  const importList = async () => {
    if (!listId || !invitationId) return;
    setSaving(true);
    const { data, error } = await supabase.rpc("import_list_to_invitation", { _list_id: listId, _invitation_id: invitationId });
    setSaving(false);
    if (error) return toast.error("تعذّر استيراد القائمة. حاول مرة أخرى");
    const added = Number(data) || 0;
    if (added) toast.success(`أُضيف ${guestCount(added)} من القائمة`);
    else toast.info("كل من في هذه القائمة موجودون مسبقاً في المناسبة");
    onAdded(added);
    onOpenChange(false);
  };

  const preview = result.guests.length > 0 && (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] leading-5">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#0E7A4F]">
          <Check className="h-4 w-4" strokeWidth={2.5} /> الجاهز للإضافة: {guestCount(result.guests.length)}
        </span>
        {result.duplicates > 0 && <span className="text-muted-foreground">تخطّينا {formatNumber(result.duplicates)} مكرراً</span>}
        {result.skipped > 0 && <span className="text-muted-foreground">{formatNumber(result.skipped)} سطر بلا اسم</span>}
      </div>
      {(invalidPhones > 0 || noPhones > 0) && (
        <p className="flex items-start gap-2 rounded-xl bg-[#FDF3E3] p-3 text-[13px] leading-5 text-[#9A5F12]">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />
          <span>
            {invalidPhones > 0 && `${formatNumber(invalidPhones)} برقم غير واضح. `}
            {noPhones > 0 && `${formatNumber(noPhones)} بلا رقم جوال. `}
            {toList ? "يُضافون للقائمة، وتقدر تصحيح أرقامهم لاحقاً." : "يُضافون للقائمة، وترسل لهم رابط الدعوة بالنسخ بدل واتساب، أو تصحّح الرقم لاحقاً."}
          </span>
        </p>
      )}
      <ul className="max-h-52 divide-y divide-border overflow-y-auto rounded-xl bg-muted/50">
        {result.guests.slice(0, PREVIEW_ROWS).map((g, i) => (
          <li key={`${g.name}-${i}`} className="flex items-center gap-3 px-3.5 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{g.name}</span>
            {g.phone ? (
              <bdi dir="ltr" className={cn("flex-none text-[13px]", g.phoneValid ? "text-muted-foreground" : "font-semibold text-[#9A5F12]")}>{g.phone}</bdi>
            ) : (
              <span className="flex-none text-xs text-muted-foreground">بلا رقم</span>
            )}
          </li>
        ))}
        {result.guests.length > PREVIEW_ROWS && (
          <li className="px-3.5 py-2 text-center text-xs text-muted-foreground">و{formatNumber(result.guests.length - PREVIEW_ROWS)} آخرون</li>
        )}
      </ul>
      {!toList && <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-medium">تصنيفهم</span>
        {TIER_KEYS.map((k) => (
          <button key={k} type="button" aria-pressed={tier === k} onClick={() => setTier(k)} className={`${choiceCls(tier === k)} h-8 rounded-lg px-3 text-xs font-semibold`}>
            <bdi>{GUEST_TIERS[k].label}</bdi>
          </button>
        ))}
        <span className={HINT}>تراه أنت فقط، ويمكن تغييره لكل مدعو لاحقاً</span>
      </div>}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className={`${DIALOG_CLS} max-w-2xl`}>
        <DialogHeader className={DIALOG_HEAD}>
          <DialogTitle>{toList ? "إضافة إلى القائمة" : "إضافة مدعوين"}</DialogTitle>
          <DialogDescription>{toList ? "أضف اسماً واحداً أو مئات دفعة واحدة. تبقى القائمة محفوظة لتستخدمها في أي مناسبة." : "أضف مدعواً واحداً أو مئات دفعة واحدة. يحصل كل مدعو على رابط دعوة خاص به."}</DialogDescription>
        </DialogHeader>

        <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)} className="flex min-h-0 flex-1 flex-col">
          <div className="px-6 pb-4">
            <TabsList className={`grid w-full ${toList ? "grid-cols-2" : "grid-cols-3"}`}>
              <TabsTrigger value="write" className="gap-1.5 px-1 sm:px-4"><PencilLine className="hidden h-4 w-4 sm:block" /> كتابة أو لصق</TabsTrigger>
              <TabsTrigger value="file" className="gap-1.5 px-1 sm:px-4"><FileSpreadsheet className="hidden h-4 w-4 sm:block" /> ملف إكسل</TabsTrigger>
              {!toList && <TabsTrigger value="lists" className="gap-1.5 px-1 sm:px-4"><ListChecks className="hidden h-4 w-4 sm:block" /> من قوائمي</TabsTrigger>}
            </TabsList>
          </div>

          <TabsContent value="write" className={`${DIALOG_BODY} mt-0`}>
            <div className="space-y-1.5">
              <Textarea
                autoFocus
                rows={result.guests.length ? 5 : 8}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={EXAMPLE}
                aria-label="أسماء المدعوين وأرقامهم"
                className="leading-7"
              />
              <p className={HINT}>كل مدعو في سطر: الاسم ثم رقم الجوال. الرقم اختياري، وتقدر تلصق القائمة كما هي من الملاحظات أو واتساب أو إكسل.</p>
            </div>
            {preview}
          </TabsContent>

          <TabsContent value="file" className={`${DIALOG_BODY} mt-0`}>
            <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv,.txt" className="hidden" onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); readFile(e.dataTransfer.files?.[0]); }}
              className={cn(
                "flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
                FOCUS,
                dragging ? "border-primary bg-secondary" : "border-input bg-muted/40 hover:bg-muted/70",
              )}
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-secondary text-primary">
                {reading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
              </span>
              <span className="text-sm font-semibold leading-[22px]">{fileName || "اختر ملفاً أو اسحبه إلى هنا"}</span>
              <span className={HINT}>{fileName ? "اضغط لاختيار ملف آخر" : "ملف إكسل (xlsx) أو CSV فيه عمود للأسماء وعمود لأرقام الجوال"}</span>
            </button>
            {!fileResult?.guests.length && (
              <button type="button" onClick={downloadSample} className={`inline-flex items-center gap-1.5 rounded-md text-[13px] font-semibold text-primary hover:underline ${FOCUS}`}>
                <Download className="h-4 w-4" /> نزّل نموذجاً جاهزاً للتعبئة
              </button>
            )}
            {preview}
          </TabsContent>

          <TabsContent value="lists" className={`${DIALOG_BODY} mt-0 !space-y-2.5`}>
            {lists === null ? (
              <div className="space-y-2.5">{[1, 2].map((i) => <div key={i} className="h-[60px] animate-pulse rounded-xl bg-muted/60" />)}</div>
            ) : lists.length === 0 ? (
              <EmptyState
                icon={Users}
                title="لا توجد قوائم محفوظة"
                description="القوائم المحفوظة تنفعك إذا كنت تدعو المجموعة نفسها لأكثر من مناسبة"
                action={<Button asChild variant="outline" size="sm"><Link to="/dashboard/guest-lists">أنشئ قائمة</Link></Button>}
              />
            ) : (
              <>
                <p className={HINT}>اختر قائمة لإضافة كل من فيها. من سبقت إضافته لا يتكرر.</p>
                {lists.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={listId === l.id}
                    onClick={() => setListId(l.id)}
                    className={`${choiceCls(listId === l.id)} flex w-full items-center gap-3 rounded-xl p-3 text-start`}
                  >
                    <span className={ICON_TILE}><Users className="h-[17px] w-[17px]" /></span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{l.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">{guestCount(l.count)}</span>
                  </button>
                ))}
              </>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className={DIALOG_FOOT}>
          {mode === "lists" ? (
            <Button className="flex-1 sm:flex-none" onClick={importList} disabled={!listId || saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} إضافة من القائمة
            </Button>
          ) : (
            <Button className="flex-1 sm:flex-none" onClick={addParsed} disabled={!result.guests.length || saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {result.guests.length ? `إضافة ${guestsOf(result.guests.length)}` : "إضافة"}
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AddGuestsDialog;
