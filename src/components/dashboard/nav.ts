// قائمة لوحة المنظم الجانبية. مفصولة عن ملف التخطيط حتى تقرأها صفحات أخرى
// (صفحة الاشتراك تسرد ما يظهر ويختفي من القائمة عند تغيير نوع الباقة).
import { Award, BarChart3, Bell, Calendar, ClipboardCheck, CreditCard, LayoutDashboard, ListChecks, Mail, PlusCircle, ScanLine, Settings, ShoppingBag, Tag, Users, Wallet } from "lucide-react";
import type { ShellLink } from "@/components/app/AppShell";

export type ScopedLink = ShellLink & { scope?: "public" | "private" };

export const REVIEW = "status=pending_review";

export const NAV: { label?: string; items: ScopedLink[] }[] = [
  { items: [{ icon: LayoutDashboard, label: "لوحة التحكم", path: "/dashboard" }] },
  {
    label: "الدعوات",
    items: [
      { icon: Mail, label: "الدعوات الخاصة", path: "/dashboard/invitations", scope: "private" },
      { icon: ListChecks, label: "قوائم المدعوين", path: "/dashboard/guest-lists", scope: "private" },
    ],
  },
  {
    label: "الفعاليات",
    items: [
      { icon: PlusCircle, label: "إنشاء فعالية", path: "/dashboard/events/create", scope: "public" },
      {
        icon: Calendar,
        label: "جميع الفعاليات",
        path: "/dashboard/events",
        scope: "public",
        // صفحات الفعالية الواحدة (تفاصيل، حضور، بوابات…) تبقى تحت «جميع الفعاليات»
        isActive: (p, s) => (p === "/dashboard/events" && !s.includes(REVIEW)) || (p.startsWith("/dashboard/events/") && p !== "/dashboard/events/create"),
      },
      {
        icon: ClipboardCheck,
        label: "قيد المراجعة",
        path: `/dashboard/events?${REVIEW}`,
        scope: "public",
        isActive: (p, s) => p === "/dashboard/events" && s.includes(REVIEW),
      },
    ],
  },
  {
    label: "التشغيل",
    items: [
      { icon: ScanLine, label: "تسجيل الحضور", path: "/dashboard/check-in" },
      { icon: Users, label: "إدارة الفريق", path: "/dashboard/team" },
      { icon: BarChart3, label: "التقارير", path: "/dashboard/reports" },
      { icon: Wallet, label: "الأرباح والتسويات", path: "/dashboard/earnings", scope: "public" },
    ],
  },
  {
    label: "الخدمات",
    items: [
      { icon: ShoppingBag, label: "سوق الخدمات", path: "/dashboard/services" },
      { icon: Tag, label: "خصومات الشركاء", path: "/dashboard/discounts" },
    ],
  },
  {
    label: "الحساب",
    items: [
      { icon: CreditCard, label: "الاشتراك", path: "/dashboard/subscription" },
      { icon: Award, label: "الشهادات", path: "/dashboard/certificates", soon: true, scope: "public" },
      { icon: Bell, label: "الإشعارات", path: "/dashboard/notifications" },
      { icon: Settings, label: "الإعدادات", path: "/dashboard/settings" },
    ],
  },
];

/** أسماء صفحات القائمة الخاصة بنطاق باقة، كما تظهر للمستخدم */
export const scopedPages = (scope: "public" | "private") =>
  NAV.flatMap((section) => section.items).filter((item) => item.scope === scope && !item.soon).map((item) => item.label);
