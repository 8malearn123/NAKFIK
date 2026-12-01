import { Link } from "react-router-dom";
import { AlertTriangle, Calendar, CheckCircle2, Clock3, Eye, FileSpreadsheet, ListChecks, MapPin, Palette, PencilLine, Phone, Shirt, Users, XCircle } from "lucide-react";
import DonutChart from "@/components/app/DonutChart";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import { CHART_COLORS } from "@/components/app/TrendChart";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatNumber, formatPercent, percent } from "@/lib/format";
import { companionsLabel, formatStamp, type Guest, type Inv, type InvStats } from "@/lib/invitations";
import type { AddGuestsMode } from "./AddGuestsDialog";
import InvitationCardPreview from "./InvitationCardPreview";
import { FOCUS } from "./ui";

interface InvitationOverviewProps {
  inv: Inv;
  guests: Guest[];
  stats: InvStats;
  onShowGuests: () => void;
  onAddGuests: (mode: AddGuestsMode) => void;
  onPreview: () => void;
}

// ثلاث طرق لإضافة المدعوين، تظهر ما دامت القائمة فارغة
const ADD_WAYS: { mode: AddGuestsMode; icon: typeof Calendar; title: string; text: string }[] = [
  { mode: "write", icon: PencilLine, title: "اكتب أو الصق الأسماء", text: "اسم ورقم في كل سطر، أو الصق قائمتك من الملاحظات أو واتساب." },
  { mode: "file", icon: FileSpreadsheet, title: "ارفع ملف إكسل", text: "عمود للأسماء وعمود للأرقام، ونضيفهم كلهم دفعة واحدة." },
  { mode: "lists", icon: ListChecks, title: "اختر من قوائمك", text: "قائمة حفظتها سابقاً، مثل العائلة أو الزملاء." },
];

const Row = ({ icon: Icon, label, children }: { icon: typeof Calendar; label: string; children: React.ReactNode }) => (
  <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
    <Icon className="mt-0.5 h-4 w-4 flex-none text-muted-foreground" />
    <div className="min-w-0 flex-1">
      <dt className="text-xs leading-[18px] text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium leading-[22px]">{children}</dd>
    </div>
  </div>
);

/** لمحة المناسبة: أرقام الردود، آخر من ردّ، شكل البطاقة، وتفاصيل الموعد والمكان */
const InvitationOverview = ({ inv, guests, stats, onShowGuests, onAddGuests, onPreview }: InvitationOverviewProps) => {
  const waiting = stats.total - stats.confirmed - stats.declined;
  const unsent = stats.total - stats.sent;
  const expected = stats.confirmed + stats.companions;
  const full = inv.max_attendees != null && inv.max_attendees > 0 && expected >= inv.max_attendees;
  const editPath = `/dashboard/invitations/${inv.id}/edit`;

  const replies = guests
    .filter((g) => g.confirmed_at && (g.rsvp_status === "confirmed" || g.rsvp_status === "declined"))
    .sort((a, b) => (b.confirmed_at as string).localeCompare(a.confirmed_at as string))
    .slice(0, 6);

  return (
    <div className="space-y-5 sm:space-y-6">
      {stats.total > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
          <StatCard label="المدعوون" value={formatNumber(stats.total)} icon={Users} note={unsent > 0 ? `${formatNumber(unsent)} لم تُرسل لهم` : "أُرسلت للجميع"} />
          <StatCard label="سيحضرون" value={formatNumber(stats.confirmed)} icon={CheckCircle2} note={stats.companions > 0 ? `ومعهم ${companionsLabel(stats.companions)}` : `${formatPercent(percent(stats.confirmed, stats.total))} من المدعوين`} />
          <StatCard label="اعتذروا" value={formatNumber(stats.declined)} icon={XCircle} note={`${formatPercent(percent(stats.declined, stats.total))} من المدعوين`} />
          <StatCard label="بانتظار الرد" value={formatNumber(waiting)} icon={Clock3} note={`${formatPercent(percent(waiting, stats.total))} من المدعوين`} />
        </div>
      )}

      {full && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-[#FDF3E3] px-5 py-4 text-[#9A5F12]">
          <AlertTriangle className="h-5 w-5 flex-none" />
          <p className="min-w-0 flex-1 text-sm leading-6">
            <b>اكتملت سعة المكان.</b> المتوقع حضورهم {formatNumber(expected)} مع المرافقين، والسعة التي حددتها {formatNumber(inv.max_attendees as number)}، فتوقف قبول تأكيدات جديدة.
          </p>
          <Link to={`${editPath}?step=options`} className="rounded-md text-[13px] font-semibold underline-offset-4 hover:underline">تعديل السعة</Link>
        </div>
      )}

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5 sm:space-y-6">
          {stats.total === 0 ? (
            <Panel title="أضف المدعوين" description="اختر الطريقة الأسهل لك. يحصل كل مدعو على رابط دعوة باسمه.">
              <div className="grid gap-2.5 sm:grid-cols-3">
                {ADD_WAYS.map((way) => (
                  <button key={way.mode} type="button" onClick={() => onAddGuests(way.mode)} className={`rounded-xl bg-muted/50 p-4 text-start transition-colors hover:bg-secondary ${FOCUS}`}>
                    <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-card text-primary shadow-soft"><way.icon className="h-[17px] w-[17px]" /></span>
                    <span className="mt-3 block text-sm font-bold leading-[22px]">{way.title}</span>
                    <span className="mt-0.5 block text-xs leading-[18px] text-muted-foreground">{way.text}</span>
                  </button>
                ))}
              </div>
            </Panel>
          ) : (
            <Panel
              title="الردود"
              description={`ردّ ${formatNumber(stats.confirmed + stats.declined)} من ${formatNumber(stats.total)}`}
              actions={<button type="button" onClick={onShowGuests} className={`rounded-md text-[13px] font-semibold leading-5 text-primary hover:underline ${FOCUS}`}>كل المدعوين</button>}
            >
              <div className="grid items-center gap-6 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
                <DonutChart
                  center={formatPercent(percent(stats.confirmed, stats.total))}
                  centerLabel="سيحضرون"
                  segments={[
                    { label: "سيحضرون", value: stats.confirmed, color: CHART_COLORS.primary },
                    { label: "اعتذروا", value: stats.declined, color: CHART_COLORS.gold },
                    { label: "بانتظار الرد", value: waiting, color: CHART_COLORS.soft },
                  ]}
                />
                <div className="min-w-0 border-t border-border pt-5 md:border-s md:border-t-0 md:ps-6 md:pt-0">
                  <p className="mb-2 text-[13px] font-semibold leading-5">آخر الردود</p>
                  {replies.length === 0 ? (
                    <p className="text-sm leading-6 text-muted-foreground">لم يرد أحد بعد. تظهر الردود هنا فور وصولها.</p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {replies.map((g) => (
                        <li key={g.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                          <span className={`h-2 w-2 flex-none rounded-full ${g.rsvp_status === "confirmed" ? "bg-[#0E7A4F]" : "bg-[#C0392B]"}`} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium leading-[22px]">{g.guest_name}</p>
                            <p className="truncate text-xs leading-[18px] text-muted-foreground">
                              {g.rsvp_status === "confirmed" ? `سيحضر${g.companions_count > 0 ? `، ومعه ${companionsLabel(g.companions_count)}` : ""}` : "اعتذر"}
                            </p>
                          </div>
                          <span className="flex-none text-xs leading-[18px] text-muted-foreground">{formatStamp(g.confirmed_at as string)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Panel>
          )}

          <Panel title="تفاصيل المناسبة" actions={<Link to={editPath} className="text-[13px] font-semibold leading-5 text-primary hover:underline">تعديل</Link>}>
            <dl className="divide-y divide-border">
              <Row icon={Calendar} label="الموعد">{formatDateTime(inv.event_date)}</Row>
              <Row icon={MapPin} label="المكان">
                {inv.venue_name || inv.venue_address ? (
                  <>
                    {[inv.venue_name, inv.venue_address].filter(Boolean).join("، ")}
                    {inv.venue_map_url && (
                      <a href={inv.venue_map_url} target="_blank" rel="noreferrer" className="ms-2 text-[13px] font-semibold text-primary hover:underline">فتح الخريطة</a>
                    )}
                  </>
                ) : (
                  <Link to={`${editPath}?step=venue`} className="font-semibold text-primary hover:underline">أضف المكان ليظهر في الدعوة</Link>
                )}
              </Row>
              {inv.dress_code && <Row icon={Shirt} label="الزي">{inv.dress_code}</Row>}
              <Row icon={Users} label="المرافقون">
                {inv.allow_companions && inv.max_companions > 0 ? `مسموح، حتى ${formatNumber(inv.max_companions)} لكل مدعو` : "الدعوة لشخص واحد"}
                {inv.max_attendees ? `، والحد الأقصى للحضور ${formatNumber(inv.max_attendees)}` : ""}
              </Row>
              {(inv.contact_phone || inv.contact_whatsapp) && (
                <Row icon={Phone} label="رقم التواصل الظاهر للمدعوين"><bdi dir="ltr">{inv.contact_phone || inv.contact_whatsapp}</bdi></Row>
              )}
            </dl>
          </Panel>
        </div>

        <Panel title="بطاقة الدعوة" description="هكذا يراها المدعو، وعليها اسمه" className="self-start" bodyClassName="space-y-4">
          <div className="mx-auto max-w-[260px]">
            <InvitationCardPreview inv={inv} className="!shadow-soft" />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Button variant="soft" onClick={onPreview}><Eye className="h-4 w-4" /> معاينة</Button>
            <Button variant="outline" asChild><Link to={`${editPath}?step=design`}><Palette className="h-4 w-4" /> التصميم</Link></Button>
          </div>
        </Panel>
      </div>
    </div>
  );
};

export default InvitationOverview;
