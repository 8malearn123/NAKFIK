import { useImpersonation } from "@/contexts/ImpersonationContext";
import { useNavigate } from "react-router-dom";
import { LogOut, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";

// صيغة «تتصفح الآن ...» لكل نوع حساب
const ROLE_PHRASES: Record<string, string> = {
  organizer: "كالمنظم",
  attendee: "كالحاضر",
};

const ImpersonationBanner = () => {
  const { isImpersonating, impersonatedUser, returnTo, stopImpersonation } = useImpersonation();
  const navigate = useNavigate();

  if (!isImpersonating || !impersonatedUser) return null;

  const name = impersonatedUser.full_name || impersonatedUser.email || "مستخدم";
  const phrase = ROLE_PHRASES[impersonatedUser.account_type] || "بحساب";

  const handleExit = () => {
    // نقرأ وجهة العودة قبل إنهاء الدخول، فإنهاؤه يمسحها
    const back = returnTo;
    stopImpersonation();
    navigate(back);
  };

  return (
    <div className="fixed inset-x-0 top-0 z-[100] flex h-10 items-center justify-center gap-3 bg-[#FDF3E3] px-3 text-sm font-semibold text-[#9A5F12] shadow-soft font-cairo sm:px-4" dir="rtl">
      <Eye className="hidden h-4 w-4 flex-none sm:block" />
      <span className="min-w-0 truncate">
        تتصفح الآن {phrase} «{name}»
      </span>
      {/* ارتفاع الشريط 40، فتمتد منطقة اللمس على ارتفاعه كاملاً دون تكبير الزر */}
      <Button size="sm" variant="outline" onClick={handleExit} className="relative h-8 flex-none after:absolute after:inset-x-0 after:-inset-y-1">
        <LogOut className="h-4 w-4" />
        <span className="sm:hidden">خروج</span>
        <span className="hidden sm:inline">الخروج والعودة للإدارة</span>
      </Button>
    </div>
  );
};

export default ImpersonationBanner;
