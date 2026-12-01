import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface RejectionNoticeProps {
  // سبب الرفض كما كتبه المراجع
  reason: string | null | undefined;
  // نسخة مختصرة لبطاقة الفعالية في القائمة
  compact?: boolean;
  className?: string;
}

/** سبب رفض الفعالية في المراجعة، ليعرف المنظم ما المطلوب تعديله قبل إعادة إرسالها */
const RejectionNotice = ({ reason, compact, className }: RejectionNoticeProps) => {
  const text = reason?.trim();

  if (compact) {
    return (
      <div className={cn("space-y-1 rounded-xl bg-[#FBECEA] p-3 text-xs leading-5", className)}>
        <p className="flex items-center gap-1.5 font-semibold text-[#B42F24]">
          <AlertCircle className="h-3.5 w-3.5 flex-none" /> سبب الرفض
        </p>
        <p className="line-clamp-3 whitespace-pre-line text-foreground" title={text || undefined}>
          {text || "لم يُذكر سبب. افتح الفعالية وراجع بياناتها."}
        </p>
      </div>
    );
  }

  return (
    <div role="status" className={cn("flex items-start gap-3 rounded-2xl bg-[#FBECEA] p-4", className)}>
      <AlertCircle className="mt-0.5 h-5 w-5 flex-none text-[#B42F24]" />
      <div className="min-w-0 text-sm">
        <p className="font-bold text-[#B42F24]">لم تُعتمد الفعالية في المراجعة</p>
        {text ? (
          <p className="mt-1 whitespace-pre-line break-words leading-6 text-foreground">
            <span className="font-semibold">سبب الرفض:</span> {text}
          </p>
        ) : (
          <p className="mt-1 leading-6 text-foreground">لم يذكر المراجع سبباً. راجع بيانات الفعالية وأكمل الناقص منها.</p>
        )}
        <p className="mt-1 text-[13px] leading-5 text-muted-foreground">عدّل المطلوب ثم اضغط «حفظ وإرسال للمراجعة» لتُراجع من جديد.</p>
      </div>
    </div>
  );
};

export default RejectionNotice;
