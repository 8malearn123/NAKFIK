import { cn } from "@/lib/utils";

interface OpsRowsSkeletonProps {
  rows?: number;
  // داخل بطاقة موجودة لا نكرر خلفية البطاقة وظلها
  bare?: boolean;
  className?: string;
}

/** صفوف تحميل تُعرض قبل وصول البيانات، حتى لا تظهر رسالة «لا توجد بيانات» في أثناء التحميل */
const OpsRowsSkeleton = ({ rows = 5, bare, className }: OpsRowsSkeletonProps) => (
  <div
    role="status"
    aria-label="جارٍ التحميل"
    className={cn("space-y-2.5", !bare && "rounded-2xl bg-card p-4 shadow-soft sm:p-6", className)}
  >
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/60" />
    ))}
  </div>
);

export default OpsRowsSkeleton;
