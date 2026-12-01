import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { normalizeScope } from "@/hooks/usePlanScope";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredAccountType?: string;
  requireSuperAdmin?: boolean;
  // الميزة تتطلب أن تشمل باقة المنظم هذا النطاق (public = فعاليات عامة، private = دعوات خاصة)
  requiredScope?: "public" | "private";
}

const ProtectedRoute = ({ children, requiredAccountType, requireSuperAdmin, requiredScope }: ProtectedRouteProps) => {
  const { user, profile, organization, loading, isSuperAdmin } = useAuth();
  const { isImpersonating, impersonatedUser } = useImpersonation();
  const { t } = useLanguage();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background font-cairo">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-primary/30 border-t-primary rounded-full animate-spin mx-auto" />
          <p className="text-muted-foreground text-sm">{t("common.loading")}</p>
        </div>
      </div>
    );
  }

  if (!user) {
    // بعد الدخول يعود المستخدم إلى الصفحة التي قصدها (رابط من واتساب، أو جلسة انتهت)
    const target = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?return=${encodeURIComponent(target)}`} replace />;
  }

  // Super admin requiring routes
  if (requireSuperAdmin && !isSuperAdmin) {
    return <Navigate to="/" replace />;
  }

  // When impersonating, allow super admin to access any dashboard
  if (isImpersonating && isSuperAdmin && impersonatedUser) {
    if (requiredAccountType && impersonatedUser.account_type !== requiredAccountType) {
      return <Navigate to="/" replace />;
    }
    return <>{children}</>;
  }

  // Normal account type check
  if (requiredAccountType && profile?.account_type !== requiredAccountType && !isSuperAdmin) {
    return <Navigate to="/" replace />;
  }

  // باقة المنظم: صفحة خارج نطاق الباقة → رجوع للوحة التحكم (السوبر أدمن مستثنى)
  if (requiredScope && !isSuperAdmin && profile?.account_type === "organizer") {
    // المرحلة الأولى: صفحات الفعاليات العامة معطلة مؤقتاً للجميع
    if (requiredScope === "public" && !PUBLIC_EVENTS_ENABLED) {
      return <Navigate to="/dashboard" replace />;
    }
    const scope = normalizeScope((organization as any)?.plan_scope);
    const allowed = scope === "both" || scope === requiredScope;
    if (!allowed) return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
