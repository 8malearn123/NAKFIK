import { useNavigate } from "react-router-dom";
import AppShell, { type ShellSection } from "@/components/app/AppShell";
import { NAV } from "@/components/dashboard/nav";
import { useAuth } from "@/contexts/AuthContext";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { useEffectiveUser } from "@/hooks/useEffectiveUser";
import { usePlanScope } from "@/hooks/usePlanScope";

interface DashboardLayoutProps {
  children: React.ReactNode;
}

const DashboardLayout = ({ children }: DashboardLayoutProps) => {
  const navigate = useNavigate();
  const { signOut, profile, organization } = useAuth();
  const { stopImpersonation } = useImpersonation();
  const { effectiveProfile, effectiveOrganization } = useEffectiveUser();
  const { canPublic, canPrivate } = usePlanScope();

  // إخفاء العناصر خارج نطاق الباقة نهائياً (وليس تعطيلها فقط)
  const scopeAllows = (scope?: "public" | "private") => !scope || (scope === "public" ? canPublic : canPrivate);
  // صاحب المناسبة الخاصة يقرأ «المتابعة» بدل «التشغيل»
  const labelOf = (label?: string) => (label === "التشغيل" && !canPublic ? "المتابعة" : label);
  const sections: ShellSection[] = NAV.map((s) => ({ label: labelOf(s.label), entries: s.items.filter((i) => scopeAllows(i.scope)) })).filter((s) => s.entries.length > 0);

  const handleSignOut = async () => {
    stopImpersonation();
    await signOut();
    navigate("/login");
  };

  return (
    <AppShell
      sections={sections}
      userName={effectiveProfile?.full_name || profile?.full_name || "منظم"}
      userSubtitle={effectiveOrganization?.name || organization?.name || (canPublic ? "حساب منظم" : "حساب مناسبات")}
      notificationsPath="/dashboard/notifications?tab=inbox"
      accountPath="/dashboard/settings"
      announcementsFor="organizers"
      onSignOut={handleSignOut}
    >
      {children}
    </AppShell>
  );
};

export default DashboardLayout;
