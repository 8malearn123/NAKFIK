import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Bell, BookmarkPlus, Copy, Crown, Download, MessageCircle, MoreHorizontal, Pencil, QrCode, Search, Send, Trash2, UserPlus, Users, X } from "lucide-react";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import StatusBadge from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { formatNumber } from "@/lib/format";
import { exportGuests } from "@/lib/invitationExport";
import {
  GUEST_TIERS, TIER_KEYS, companionsLabel, formatStamp, guestTracking, inviteUrl, isReached, isWaiting, tierOf,
  type Guest, type Inv, type InvStats, type MessageKind,
} from "@/lib/invitations";
import { toLatinDigits } from "@/lib/phone";
import { cn } from "@/lib/utils";
import GuestEditDialog from "./GuestEditDialog";
import GuestInviteDialog from "./GuestInviteDialog";
import { FOCUS } from "./ui";

interface GuestsPanelProps {
  inv: Inv;
  guests: Guest[];
  stats: InvStats;
  onAdd: () => void;
  onSendQueue: (kind: MessageKind) => void;
  onChanged: () => void;
  onSent: (guest: Guest, message?: string) => void;
}

type Filter = "all" | "confirmed" | "declined" | "waiting" | "unsent";
const PAGE = 50;

const matches = (g: Guest, f: Filter) =>
  f === "all" ||
  (f === "confirmed" && g.rsvp_status === "confirmed") ||
  (f === "declined" && g.rsvp_status === "declined") ||
  (f === "waiting" && isWaiting(g) && isReached(g)) ||
  (f === "unsent" && !isReached(g));

/** قائمة المدعوين: بحث وتصفية بالحالة، وإجراءات كل مدعو في مكانها */
const GuestsPanel = ({ inv, guests, stats, onAdd, onSendQueue, onChanged, onSent }: GuestsPanelProps) => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [inviteGuest, setInviteGuest] = useState<Guest | null>(null);
  const [editGuest, setEditGuest] = useState<Guest | null>(null);
  const { user } = useAuth();

  useEffect(() => setLimit(PAGE), [query, filter]);

  const unsent = stats.total - stats.sent;
  const waiting = stats.total - stats.confirmed - stats.declined - unsent;
  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "الكل", count: stats.total },
    { key: "confirmed", label: "سيحضرون", count: stats.confirmed },
    { key: "declined", label: "اعتذروا", count: stats.declined },
    { key: "waiting", label: "بانتظار الرد", count: waiting },
    { key: "unsent", label: "لم تُرسل لهم", count: unsent },
  ];

  const visible = useMemo(() => {
    const q = toLatinDigits(query).trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return guests.filter((g) => {
      if (!matches(g, filter)) return false;
      if (!q) return true;
      return g.guest_name.toLowerCase().includes(q) || (digits.length >= 3 && (g.guest_phone || "").replace(/\D/g, "").includes(digits.replace(/^0/, "")));
    });
  }, [guests, query, filter]);

  const updateTier = async (g: Guest, tier: string) => {
    const { error } = await supabase.from("private_invitation_guests").update({ guest_tier: tier } as any).eq("id", g.id);
    if (error) return toast.error("تعذّر تغيير التصنيف");
    onChanged();
  };

  const remove = async (g: Guest) => {
    if (!(await confirmAction({ title: `حذف ${g.guest_name}؟`, description: "يُحذف من قائمة المدعوين ويتعطل رابط دعوته.", confirmLabel: "حذف المدعو", destructive: true }))) return;
    const { error } = await supabase.from("private_invitation_guests").delete().eq("id", g.id);
    if (error) return toast.error("تعذّر حذف المدعو");
    toast.success("حُذف المدعو");
    onChanged();
  };

  // مدعوو هذه المناسبة يصبحون قائمة محفوظة تُضاف لأي مناسبة قادمة بضغطة
  const saveAsList = async () => {
    if (!user) return;
    const ok = await confirmAction({
      title: "حفظ المدعوين كقائمة؟",
      description: `تُحفظ أسماء وأرقام ${formatNumber(guests.length)} من مدعوي «${inv.title}» في «قوائم المدعوين»، لتضيفهم لأي مناسبة قادمة دون كتابتهم من جديد.`,
      confirmLabel: "حفظ القائمة",
    });
    if (!ok) return;
    const { data: list, error } = await supabase
      .from("guest_lists")
      .insert({ organization_id: inv.organization_id, created_by: user.id, name: `مدعوو ${inv.title}`, description: null })
      .select("id")
      .single();
    if (error || !list) return toast.error("تعذّر حفظ القائمة");
    const { error: contactsError } = await supabase
      .from("guest_list_contacts")
      .insert(guests.map((g) => ({ list_id: (list as { id: string }).id, guest_name: g.guest_name, guest_phone: g.guest_phone, guest_email: g.guest_email })));
    if (contactsError) return toast.error("حُفظت القائمة بلا أسمائها. أضفها من صفحة قوائم المدعوين");
    toast.success("حُفظت القائمة في «قوائم المدعوين»");
  };

  const copyLink = async (g: Guest) => {
    try {
      await navigator.clipboard.writeText(inviteUrl(g.token));
      toast.success("نُسخ رابط الدعوة");
    } catch {
      toast.error("تعذّر النسخ من هذا المتصفح");
    }
  };

  const rowMenu = (g: Guest) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="ghost" className="h-9 w-9 flex-none text-muted-foreground" aria-label={`إجراءات ${g.guest_name}`}><MoreHorizontal className="h-[18px] w-[18px]" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => setEditGuest(g)}><Pencil className="h-4 w-4" /> تعديل أو تسجيل رده</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setInviteGuest(g)}><QrCode className="h-4 w-4" /> الرابط ورمز QR</DropdownMenuItem>
        <DropdownMenuItem onClick={() => copyLink(g)}><Copy className="h-4 w-4" /> نسخ الرابط</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => remove(g)}><Trash2 className="h-4 w-4" /> حذف</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const sendButton = (g: Guest, className?: string) => {
    const fresh = !isReached(g);
    return (
      <Button size="sm" variant={fresh ? "soft" : "outline"} className={className} onClick={() => setInviteGuest(g)}>
        {fresh ? <Send className="h-[15px] w-[15px]" /> : <MessageCircle className="h-[15px] w-[15px]" />} {fresh ? "إرسال" : "مراسلة"}
      </Button>
    );
  };

  if (guests.length === 0) {
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <EmptyState
          icon={Users}
          title="لا يوجد مدعوون بعد"
          description="أضف مدعويك دفعة واحدة: اكتب الأسماء، أو الصق قائمتك، أو ارفع ملف إكسل"
          action={<Button onClick={onAdd}><UserPlus className="h-4 w-4" /> إضافة مدعوين</Button>}
        />
      </div>
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl bg-card shadow-soft">
      <div className="space-y-3 px-4 pb-4 pt-4 sm:px-6 sm:pt-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="px-9" placeholder="ابحث بالاسم أو رقم الجوال" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="ابحث في المدعوين" />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="مسح البحث" className={`absolute end-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted ${FOCUS}`}>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {/* على الجوال: زر الإضافة بعرض السطر، وزر الإرسال يكفيه شريط «الخطوة التالية» أعلى الصفحة */}
          <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-1 sm:justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="flex-none max-sm:order-last" title="خيارات القائمة" aria-label="خيارات القائمة"><MoreHorizontal className="h-[18px] w-[18px]" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onClick={() => exportGuests(inv, guests)}><Download className="h-4 w-4" /> تنزيل القائمة (إكسل)</DropdownMenuItem>
                <DropdownMenuItem onClick={saveAsList}><BookmarkPlus className="h-4 w-4" /> حفظها لمناسبات قادمة</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {unsent > 0 ? (
              <Button variant="soft" className="max-sm:hidden" onClick={() => onSendQueue("invite")}><Send className="h-4 w-4" /> إرسال الدعوات ({formatNumber(unsent)})</Button>
            ) : waiting > 0 && inv.status !== "cancelled" ? (
              <Button variant="soft" className="max-sm:hidden" onClick={() => onSendQueue("remind")}><Bell className="h-4 w-4" /> تذكير من لم يرد ({formatNumber(waiting)})</Button>
            ) : null}
            <Button className="max-sm:flex-1" onClick={onAdd}><UserPlus className="h-4 w-4" /> إضافة مدعوين</Button>
          </div>
        </div>

        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden" role="group" aria-label="تصفية بالحالة">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "inline-flex h-8 flex-none items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors",
                FOCUS,
                filter === f.key ? "bg-primary text-primary-foreground" : "bg-muted/70 text-[#4D4656] hover:bg-muted",
              )}
            >
              {f.label}
              <span className={cn("text-xs", filter === f.key ? "text-primary-foreground/80" : "text-muted-foreground")}>{formatNumber(f.count)}</span>
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="border-t border-border px-6 py-12 text-center text-sm text-muted-foreground">
          {query ? "لا يوجد مدعو يطابق بحثك" : "لا يوجد مدعوون بهذه الحالة"}
        </p>
      ) : (
        <>
          {/* الجوال: صفوف مضغوطة بدل الجدول */}
          <ul className="divide-y divide-border border-t border-border sm:hidden">
            {visible.slice(0, limit).map((g) => {
              const track = guestTracking(g);
              const companions = g.rsvp_status === "confirmed" ? companionsLabel(g.companions_count) : "";
              return (
                <li key={g.id} className="flex items-center gap-2 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-semibold leading-[22px]">
                      {tierOf(g) === "vvip" && <Crown className="h-3.5 w-3.5 flex-none text-accent" />}
                      <span className="truncate">{g.guest_name}</span>
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <StatusBadge tone={track.tone}>{track.short}</StatusBadge>
                      {companions && <span className="text-xs text-muted-foreground">{companions}</span>}
                    </div>
                  </div>
                  {sendButton(g, "flex-none")}
                  {rowMenu(g)}
                </li>
              );
            })}
          </ul>

          <div className="hidden border-t border-border sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-6">المدعو</TableHead>
                  <TableHead className="w-32">التصنيف</TableHead>
                  <TableHead>الحالة</TableHead>
                  <TableHead className="pe-6"><span className="sr-only">الإجراءات</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.slice(0, limit).map((g) => {
                  const track = guestTracking(g);
                  const companions = g.rsvp_status === "confirmed" ? companionsLabel(g.companions_count) : "";
                  return (
                    <TableRow key={g.id}>
                      <TableCell className="ps-6">
                        <p className="font-semibold leading-[22px]">{g.guest_name}</p>
                        <p className="flex flex-wrap gap-x-2 text-xs leading-[18px] text-muted-foreground">
                          {g.guest_phone ? <bdi dir="ltr">{g.guest_phone}</bdi> : <span>بلا رقم جوال</span>}
                          {companions && <span>{companions}</span>}
                        </p>
                      </TableCell>
                      <TableCell>
                        <Select value={tierOf(g)} onValueChange={(v) => updateTier(g, v)}>
                          <SelectTrigger className="h-8 w-[5.5rem] text-xs font-semibold" aria-label={`تصنيف ${g.guest_name}`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {TIER_KEYS.map((k) => <SelectItem key={k} value={k}>{GUEST_TIERS[k].label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <StatusBadge tone={track.tone}>{track.label}</StatusBadge>
                        {track.at && <p className="mt-1 text-xs leading-[18px] text-muted-foreground">{formatStamp(track.at)}</p>}
                      </TableCell>
                      <TableCell className="pe-6">
                        <div className="flex items-center justify-end gap-1.5">
                          {sendButton(g)}
                          {rowMenu(g)}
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
              <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + PAGE * 2)}>عرض المزيد ({formatNumber(visible.length - limit)})</Button>
            </div>
          )}
        </>
      )}

      <GuestInviteDialog guest={inviteGuest} inv={inv} onOpenChange={(o) => !o && setInviteGuest(null)} onSent={onSent} />
      <GuestEditDialog guest={editGuest} inv={inv} onOpenChange={(o) => !o && setEditGuest(null)} onSaved={onChanged} />
    </section>
  );
};

export default GuestsPanel;
