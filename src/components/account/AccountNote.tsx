import { Info, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface AccountNoteProps {
  icon?: LucideIcon;
  tone?: "info" | "warning";
  className?: string;
  children: React.ReactNode;
}

const TONES = {
  info: "bg-muted/60 text-muted-foreground",
  warning: "bg-[#FDF3E3] text-[#9A5F12]",
};

/** سطر توضيحي صريح في صفحات الحساب: ماذا يفعل الإجراء اليوم وما الذي لا يفعله */
const AccountNote = ({ icon: Icon = Info, tone = "info", className, children }: AccountNoteProps) => (
  <div className={cn("flex items-start gap-2.5 rounded-xl p-3 text-[13px] leading-5", TONES[tone], className)}>
    <Icon className="mt-0.5 h-4 w-4 flex-none" />
    <div className="min-w-0 flex-1">{children}</div>
  </div>
);

export default AccountNote;
