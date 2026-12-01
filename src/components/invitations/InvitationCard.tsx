import { Link } from "react-router-dom";
import { Calendar, MapPin, MoreHorizontal, Pencil, ScanLine, Trash2 } from "lucide-react";
import RsvpBar from "@/components/app/RsvpBar";
import StatusBadge from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { daysLeftLabel, formatTime, formatWeekday } from "@/lib/format";
import { COVER_TONES, categoryOf, guestCount, invStatus, isEnded, journeyOf, nextActionPath, type Inv, type InvStats } from "@/lib/invitations";

interface InvitationCardProps {
  inv: Inv;
  stats: InvStats;
  onDelete: (inv: Inv) => void;
}

/** بطاقة المناسبة في القائمة: تفتح صفحتها كاملة، وزرها يقول ما المطلوب الآن */
const InvitationCard = ({ inv, stats, onDelete }: InvitationCardProps) => {
  const status = invStatus(inv, stats);
  const { next } = journeyOf(inv, stats);
  const ended = isEnded(inv);
  const [coverBg, coverFg] = COVER_TONES[inv.category] ?? COVER_TONES.other;
  const { Icon } = categoryOf(inv);
  const base = `/dashboard/invitations/${inv.id}`;

  return (
    <article className="relative flex flex-col overflow-hidden rounded-2xl bg-card shadow-soft transition-shadow hover:shadow-soft-lg">
      <div className="flex h-[76px] items-center justify-between px-5" style={{ background: inv.cover_image_url ? `url(${inv.cover_image_url}) center/cover` : coverBg }}>
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/85" style={{ color: coverFg }}>
          <Icon className="h-5 w-5" />
        </span>
        <StatusBadge tone={status.tone} className="bg-white">{status.label}</StatusBadge>
      </div>
      <div className="flex flex-1 flex-col gap-3 px-5 pb-5 pt-4">
        <h3 className="truncate text-base font-bold leading-6">
          {/* الرابط يغطي البطاقة كلها، والأزرار فوقه */}
          <Link to={base} className="rounded-sm after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
            {inv.title}
          </Link>
        </h3>
        <div className="space-y-1 text-[13px] leading-5 text-muted-foreground">
          <p className="flex items-center gap-2">
            <Calendar className="h-[15px] w-[15px] flex-none opacity-70" />
            <span className="truncate">{formatWeekday(inv.event_date)}، {formatTime(inv.event_date)}</span>
            {!ended && <span className="ms-auto flex-none font-semibold text-foreground">{daysLeftLabel(inv.event_date)}</span>}
          </p>
          <p className="flex items-center gap-2">
            <MapPin className="h-[15px] w-[15px] flex-none opacity-70" />
            <span className="truncate">{[inv.venue_name, inv.venue_address].filter(Boolean).join("، ") || "لم يُحدد المكان"}</span>
          </p>
        </div>
        <div className="min-h-[44px]">
          {stats.total === 0 ? (
            <p className="text-sm text-muted-foreground">لم تُضف المدعوين بعد</p>
          ) : stats.sent === 0 ? (
            <p className="text-sm text-muted-foreground">{guestCount(stats.total)}، لم تُرسل الدعوات بعد</p>
          ) : (
            <RsvpBar confirmed={stats.confirmed} declined={stats.declined} total={stats.total} />
          )}
        </div>
        <div className="relative z-10 mt-auto flex items-center gap-2 pt-1">
          {next.action === "none" ? (
            <Button size="sm" variant="outline" className="flex-1" asChild><Link to={base}>فتح المناسبة</Link></Button>
          ) : (
            <Button size="sm" variant={ended ? "outline" : "soft"} className="flex-1" asChild>
              <Link to={nextActionPath(inv.id, next.action)}><next.icon className="h-[15px] w-[15px]" /> <span className="truncate">{next.label}</span></Link>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="icon" variant="outline" className="h-9 w-9 flex-none" aria-label={`إجراءات ${inv.title}`}><MoreHorizontal className="h-[18px] w-[18px]" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem asChild><Link to={`${base}/edit`}><Pencil className="h-4 w-4" /> تعديل</Link></DropdownMenuItem>
              {!ended && inv.status === "active" && (
                <DropdownMenuItem asChild><Link to={`/dashboard/check-in?inv=${inv.id}`}><ScanLine className="h-4 w-4" /> تسجيل الحضور</Link></DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onDelete(inv)}><Trash2 className="h-4 w-4" /> حذف</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </article>
  );
};

export default InvitationCard;
