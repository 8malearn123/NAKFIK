import { Link } from "react-router-dom";
import { TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  unit?: string;
  icon?: LucideIcon;
  // نص المقارنة مثل +12%، ويُعرض مع اتجاهه
  delta?: string;
  deltaDown?: boolean;
  // الانخفاض قد يكون جيداً، مثل عدد المعتذرين
  deltaGood?: boolean;
  note?: string;
  // بطاقة تفتح قائمتها عند الضغط
  to?: string;
  className?: string;
}

const StatCard = ({ label, value, unit, icon: Icon, delta, deltaDown, deltaGood, note, to, className }: StatCardProps) => {
  const good = deltaGood ?? !deltaDown;
  const Trend = deltaDown ? TrendingDown : TrendingUp;
  const Root = to ? Link : "div";
  return (
    <Root
      {...((to ? { to } : {}) as any)}
      className={cn(
        "flex min-w-0 flex-col gap-2.5 rounded-2xl bg-card p-4 shadow-soft sm:px-6 sm:py-[22px]",
        to && "transition-shadow hover:shadow-soft-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
        <span className="leading-5 sm:truncate">{label}</span>
        {Icon && (
          <span className="hidden h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary sm:grid">
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
      </div>
      <div className="flex items-baseline gap-1">
        <span className="truncate text-2xl font-bold leading-8 sm:text-[32px] sm:leading-10">{value}</span>
        {unit && <span className="text-sm font-semibold text-muted-foreground">{unit}</span>}
      </div>
      {(delta || note) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-[18px] text-muted-foreground">
          {delta && (
            <span
              className={cn(
                "inline-flex h-[22px] items-center gap-1 rounded-full px-2 font-semibold",
                good ? "bg-[#E8F5EE] text-[#0E7A4F]" : "bg-[#FBECEA] text-[#B42F24]",
              )}
            >
              <Trend className="h-3 w-3" strokeWidth={2.4} />
              <bdi dir="ltr">{delta}</bdi>
            </span>
          )}
          {note && <span className="sm:truncate">{note}</span>}
        </div>
      )}
    </Root>
  );
};

export default StatCard;
