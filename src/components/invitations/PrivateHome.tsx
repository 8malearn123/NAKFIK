import { Link } from "react-router-dom";
import { Calendar, ChevronLeft, MapPin, Plus } from "lucide-react";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import Panel from "@/components/app/Panel";
import RsvpBar from "@/components/app/RsvpBar";
import StatCard from "@/components/app/StatCard";
import StatusBadge from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { dayWord, daysLeftLabel, formatDateTime, formatNumber, formatWeekday } from "@/lib/format";
import { COVER_TONES, categoryOf, companionsLabel, formatStamp, guestCount, invStatus, isEnded, journeyOf, nextActionPath, type Inv, type InvStats } from "@/lib/invitations";
import InvitationsWelcome from "./InvitationsWelcome";
import type { useInvitations } from "./useInvitations";

interface PrivateHomeProps {
  // نتيجة useInvitations، تُحمَّل في الصفحة حتى يعرف ترويسها هل الحساب بلا مناسبات
  data: ReturnType<typeof useInvitations>;
  // الحساب الشامل يكتفي بقائمة مختصرة تحت أرقام الفعاليات العامة
  compact?: boolean;
}

// العدّ التنازلي بصياغة عربية: رقم كبير ووحدة صغيرة
const countdown = (value: string): { value: string; unit: string } => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const target = new Date(value);
  target.setHours(0, 0, 0, 0);
  const days = Math.round((target.getTime() - start.getTime()) / 86400000);
  if (days <= 0) return { value: "اليوم", unit: "" };
  if (days === 1) return { value: "غداً", unit: "" };
  if (days === 2) return { value: "يومان", unit: "" };
  return { value: formatNumber(days), unit: dayWord(days) };
};

const Tile = ({ inv, size = "md" }: { inv: Inv; size?: "md" | "lg" }) => {
  const [bg, fg] = COVER_TONES[inv.category] ?? COVER_TONES.other;
  const { Icon } = categoryOf(inv);
  return (
    <span className={`grid flex-none place-items-center ${size === "lg" ? "h-12 w-12 rounded-xl" : "h-10 w-10 rounded-[10px]"}`} style={{ background: bg, color: fg }}>
      <Icon className={size === "lg" ? "h-6 w-6" : "h-[18px] w-[18px]"} />
    </span>
  );
};

const OccasionRow = ({ inv, stats }: { inv: Inv; stats: InvStats }) => {
  const status = invStatus(inv, stats);
  return (
    <Link to={`/dashboard/invitations/${inv.id}`} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
      <Tile inv={inv} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold leading-[22px]">{inv.title}</p>
        <p className="truncate text-xs leading-[18px] text-muted-foreground">
          {formatWeekday(inv.event_date)}، {daysLeftLabel(inv.event_date)}
          {stats.total > 0 ? `، ${stats.sent === 0 ? `${guestCount(stats.total)}، لم تُرسل الدعوات بعد` : `ردّ ${formatNumber(stats.confirmed + stats.declined)} من ${formatNumber(stats.total)}`}` : "، بلا مدعوين بعد"}
        </p>
      </div>
      <StatusBadge tone={status.tone} className="max-sm:hidden">{status.label}</StatusBadge>
      <ChevronLeft className="h-4 w-4 flex-none text-muted-foreground transition-transform group-hover:-translate-x-0.5" />
    </Link>
  );
};

/** الصفحة الرئيسية لصاحب المناسبة: مناسبته القادمة، كم بقي، من ردّ، وما الخطوة التالية */
const PrivateHome = ({ data, compact }: PrivateHomeProps) => {
  const { items, guests, statsOf, state, reload } = data;

  if (state === "error") return <div className="rounded-2xl bg-card shadow-soft"><ErrorState onRetry={reload} /></div>;
  if (state === "loading") {
    return compact ? (
      <div className="h-48 animate-pulse rounded-2xl bg-card shadow-soft" />
    ) : (
      <div className="space-y-6">
        <div className="h-56 animate-pulse rounded-2xl bg-card shadow-soft" />
        <div className="grid gap-6 lg:grid-cols-2">{[1, 2].map((i) => <div key={i} className="h-64 animate-pulse rounded-2xl bg-card shadow-soft" />)}</div>
      </div>
    );
  }

  const upcoming = items.filter((i) => !isEnded(i)).sort((a, b) => new Date(a.event_date).getTime() - new Date(b.event_date).getTime());

  if (compact) {
    if (!items.length) return null;
    return (
      <Panel title="مناسباتك الخاصة القادمة" actions={<Link to="/dashboard/invitations" className="text-[13px] font-semibold leading-5 text-primary hover:underline">عرض الكل</Link>}>
        {upcoming.length ? (
          <ul className="divide-y divide-border">{upcoming.slice(0, 4).map((inv) => <li key={inv.id} className="py-1 first:pt-0 last:pb-0"><OccasionRow inv={inv} stats={statsOf(inv.id)} /></li>)}</ul>
        ) : (
          <p className="py-4 text-center text-sm text-muted-foreground">لا توجد مناسبات خاصة قادمة.</p>
        )}
      </Panel>
    );
  }

  if (!items.length) return <InvitationsWelcome />;

  const next = upcoming[0];
  const others = upcoming.slice(1);
  const titles = Object.fromEntries(items.map((i) => [i.id, i.title]));
  const replies = guests
    .filter((g) => g.confirmed_at && (g.rsvp_status === "confirmed" || g.rsvp_status === "declined"))
    .sort((a, b) => (b.confirmed_at as string).localeCompare(a.confirmed_at as string))
    .slice(0, 6);

  const totals = upcoming.reduce(
    (sum, inv) => {
      const s = statsOf(inv.id);
      return { total: sum.total + s.total, confirmed: sum.confirmed + s.confirmed, companions: sum.companions + s.companions, waiting: sum.waiting + (s.total - s.confirmed - s.declined) };
    },
    { total: 0, confirmed: 0, companions: 0, waiting: 0 },
  );

  return (
    <div className="space-y-6">
      {next ? (
        (() => {
          const stats = statsOf(next.id);
          const status = invStatus(next, stats);
          const step = journeyOf(next, stats).next;
          const left = countdown(next.event_date);
          const waiting = stats.total - stats.confirmed - stats.declined;
          const base = `/dashboard/invitations/${next.id}`;
          return (
            <section className="overflow-hidden rounded-2xl bg-card shadow-soft" aria-label="مناسبتك القادمة">
              <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0 p-5 sm:p-6">
                  <p className="text-xs font-medium leading-[18px] text-muted-foreground">مناسبتك القادمة</p>
                  <div className="mt-3 flex items-start gap-3.5">
                    <Tile inv={next} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <h2 className="text-xl font-bold leading-8"><Link to={base} className="rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{next.title}</Link></h2>
                        <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] leading-5 text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5"><Calendar className="h-[15px] w-[15px] flex-none opacity-70" /> {formatDateTime(next.event_date)}</span>
                        {(next.venue_name || next.venue_address) && (
                          <span className="inline-flex min-w-0 items-center gap-1.5"><MapPin className="h-[15px] w-[15px] flex-none opacity-70" /> <span className="truncate">{[next.venue_name, next.venue_address].filter(Boolean).join("، ")}</span></span>
                        )}
                      </p>
                    </div>
                  </div>

                  {stats.total > 0 ? (
                    <div className="mt-6 space-y-4">
                      <dl className="grid grid-cols-3 gap-3">
                        {([
                          ["سيحضرون", stats.confirmed, stats.companions > 0 ? `ومعهم ${companionsLabel(stats.companions)}` : null],
                          ["اعتذروا", stats.declined, null],
                          ["بانتظار الرد", waiting, null],
                        ] as [string, number, string | null][]).map(([label, value, note]) => (
                          <div key={label} className="min-w-0 rounded-xl bg-muted/50 px-3.5 py-3">
                            <dt className="truncate text-xs leading-[18px] text-muted-foreground">{label}</dt>
                            <dd className="text-2xl font-bold leading-8">{formatNumber(value)}</dd>
                            {note && <dd className="text-xs leading-[18px] text-muted-foreground">{note}</dd>}
                          </div>
                        ))}
                      </dl>
                      {stats.sent > 0 && <RsvpBar confirmed={stats.confirmed} declined={stats.declined} total={stats.total} />}
                    </div>
                  ) : (
                    <p className="mt-6 rounded-xl bg-muted/50 px-4 py-3.5 text-sm leading-6 text-muted-foreground">لم تُضف المدعوين بعد. أضفهم لتبدأ الردود بالوصول.</p>
                  )}
                </div>

                <div className="flex flex-col justify-between gap-5 bg-secondary/40 p-5 sm:p-6">
                  <div>
                    <p className="text-xs font-medium leading-[18px] text-muted-foreground">باقٍ على الموعد</p>
                    <p className="mt-1 flex items-baseline gap-1.5">
                      <span className="text-[32px] font-bold leading-10 text-primary">{left.value}</span>
                      {left.unit && <span className="text-base font-semibold text-primary">{left.unit}</span>}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium leading-[18px] text-muted-foreground">الخطوة التالية</p>
                    <p className="mt-0.5 text-[13px] leading-5 text-[#4D4656]">{step.hint}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {step.action !== "none" && (
                        <Button asChild className="h-11 flex-1"><Link to={nextActionPath(next.id, step.action)}><step.icon className="h-4 w-4" /> {step.label}</Link></Button>
                      )}
                      <Button asChild variant="outline" className="h-11 bg-card"><Link to={base}>فتح المناسبة</Link></Button>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          );
        })()
      ) : (
        <div className="rounded-2xl bg-card shadow-soft">
          <EmptyState
            icon={Calendar}
            title="لا توجد مناسبة قادمة"
            description="مناسباتك السابقة محفوظة بأرقامها وقوائم حضورها"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild><Link to="/dashboard/invitations/new"><Plus className="h-4 w-4" /> مناسبة جديدة</Link></Button>
                <Button asChild variant="outline"><Link to="/dashboard/invitations">المناسبات السابقة</Link></Button>
              </div>
            }
          />
        </div>
      )}

      {upcoming.length > 1 && (
        <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
          <StatCard label="مناسبات قادمة" value={formatNumber(upcoming.length)} to="/dashboard/invitations" />
          <StatCard label="إجمالي المدعوين" value={formatNumber(totals.total)} />
          <StatCard label="سيحضرون" value={formatNumber(totals.confirmed)} note={totals.companions > 0 ? `ومعهم ${companionsLabel(totals.companions)}` : undefined} />
          <StatCard label="بانتظار الرد" value={formatNumber(totals.waiting)} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title={others.length ? "مناسبات قادمة أخرى" : "مناسباتك"}
          actions={<Link to="/dashboard/invitations" className="text-[13px] font-semibold leading-5 text-primary hover:underline">عرض الكل</Link>}
        >
          {others.length ? (
            <ul className="divide-y divide-border">{others.slice(0, 5).map((inv) => <li key={inv.id} className="py-1 first:pt-0 last:pb-0"><OccasionRow inv={inv} stats={statsOf(inv.id)} /></li>)}</ul>
          ) : (
            <div className="flex flex-col items-center py-6 text-center">
              <p className="text-sm text-muted-foreground">{next ? "لا توجد مناسبات قادمة غيرها." : "أنشئ مناسبة لتظهر هنا."}</p>
              <Button asChild variant="soft" size="sm" className="mt-4"><Link to="/dashboard/invitations/new"><Plus className="h-4 w-4" /> مناسبة جديدة</Link></Button>
            </div>
          )}
        </Panel>

        <Panel title="آخر الردود" description="من كل مناسباتك">
          {replies.length ? (
            <ul className="divide-y divide-border">
              {replies.map((g, i) => (
                <li key={`${g.invitation_id}-${g.guest_name}-${i}`} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className={`h-2 w-2 flex-none rounded-full ${g.rsvp_status === "confirmed" ? "bg-[#0E7A4F]" : "bg-[#C0392B]"}`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium leading-[22px]">{g.guest_name}</p>
                    <p className="truncate text-xs leading-[18px] text-muted-foreground">
                      {g.rsvp_status === "confirmed" ? "سيحضر" : "اعتذر"}، {titles[g.invitation_id]}
                    </p>
                  </div>
                  <span className="flex-none text-xs leading-[18px] text-muted-foreground">{formatStamp(g.confirmed_at as string)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">تظهر هنا ردود مدعويك فور وصولها.</p>
          )}
        </Panel>
      </div>
    </div>
  );
};

export default PrivateHome;
