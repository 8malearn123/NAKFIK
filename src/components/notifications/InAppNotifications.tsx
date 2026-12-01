import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import Panel from "@/components/app/Panel";
import { markNotificationsRead } from "@/components/attendee/unreadNotifications";
import { Button } from "@/components/ui/button";
import { Bell, Check, ChevronLeft, Inbox } from "lucide-react";
import { toast } from "sonner";
import { describeError } from "@/lib/errors";
import { formatDateShort, formatNumber, formatTime } from "@/lib/format";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";
import { cn } from "@/lib/utils";

interface InAppNotif {
  id: string;
  title: string;
  body: string;
  is_read: boolean | null;
  link: string | null;
  created_at: string;
}

type Target = { kind: "internal"; to: string } | { kind: "external"; href: string };

// صفحات الفعاليات العامة تعيد إلى الرئيسية وهي موقوفة، فلا نرسل المستخدم إليها
const GATED = /^\/(events|checkout)(\/|$|\?)/;

/** وجهة الإشعار: مسار داخل التطبيق، أو رابط خارجي يفتح في تبويب جديد، أو لا شيء */
const resolveTarget = (link: string | null): Target | null => {
  if (!link) return null;
  let url: URL;
  try {
    url = new URL(link, window.location.origin);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.origin !== window.location.origin) return { kind: "external", href: url.href };
  const to = `${url.pathname}${url.search}${url.hash}`;
  if (!PUBLIC_EVENTS_ENABLED && GATED.test(to)) return null;
  return { kind: "internal", to };
};

const InAppNotifications = () => {
  const { t, lang } = useLanguage();
  const [notifications, setNotifications] = useState<InAppNotif[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    setStatus("loading");
    const { data, error } = await supabase
      .from("in_app_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      setStatus("error");
      return;
    }
    setNotifications((data as InAppNotif[]) || []);
    setStatus("ready");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const markAsRead = async (id: string) => {
    // فوراً في الواجهة: الضغط على إشعار له رابط ينقل الصفحة قبل وصول رد الخادم
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    markNotificationsRead(1);
    await supabase.from("in_app_notifications").update({ is_read: true }).eq("id", id);
  };

  const markAllRead = async () => {
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length === 0) return;

    const { error } = await supabase
      .from("in_app_notifications")
      .update({ is_read: true })
      .in("id", unreadIds);
    if (error) {
      toast.error(describeError(error, t("inbox.markFailed")));
      return;
    }

    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    markNotificationsRead(unreadIds.length);
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  if (status === "loading") {
    return <div className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />;
  }

  if (status === "error") {
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <ErrorState title={t("common.loadErrorTitle")} description={t("common.loadErrorDesc")} onRetry={load} />
      </div>
    );
  }

  if (notifications.length === 0) {
    return (
      <div className="rounded-2xl bg-card shadow-soft">
        <EmptyState icon={Inbox} title={t("inbox.emptyTitle")} description={t("inbox.emptyDesc")} />
      </div>
    );
  }

  return (
    <Panel
      flush
      title={t("inbox.title")}
      description={unreadCount > 0 ? `${formatNumber(unreadCount)} ${t("inbox.unreadLabel")}` : undefined}
      actions={
        unreadCount > 0 && (
          <Button variant="ghost" size="sm" onClick={markAllRead} className="-my-1 h-10 flex-none text-[13px] text-primary sm:h-9">
            <Check className="w-3.5 h-3.5" />
            {t("inbox.markAllRead")}
          </Button>
        )
      }
    >
      <ul className="divide-y divide-border border-t border-border">
        {notifications.map((notif) => {
          const time = `${formatDateShort(notif.created_at, lang)}${lang === "ar" ? "،" : ","} ${formatTime(notif.created_at, lang)}`;
          const unread = !notif.is_read;
          const target = resolveTarget(notif.link);
          const read = () => {
            if (unread) void markAsRead(notif.id);
          };
          const rowCls = cn(
            "flex w-full items-start gap-3 px-6 py-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            (target || unread) && "hover:bg-muted/50",
          );

          const row: ReactNode = (
            <>
              <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary"><Bell className="h-[17px] w-[17px]" /></span>
              <span className="block min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  {unread && <i className="h-2 w-2 flex-none rounded-full bg-primary" />}
                  <span className={cn("text-sm leading-[22px]", unread ? "font-semibold" : "font-medium")}>{notif.title}</span>
                  {unread && <span className="sr-only">{t("inbox.unreadLabel")}</span>}
                </span>
                <span className="block text-[13px] leading-5 text-muted-foreground">{notif.body}</span>
                <span className="mt-1 block text-xs leading-[18px] text-muted-foreground sm:hidden">{time}</span>
              </span>
              <span className="hidden whitespace-nowrap text-xs leading-[22px] text-muted-foreground sm:block">{time}</span>
              {target && <ChevronLeft className="mt-0.5 h-[18px] w-[18px] flex-none text-muted-foreground/70 ltr:rotate-180" aria-hidden />}
            </>
          );

          return (
            <li key={notif.id}>
              {target?.kind === "internal" ? (
                <Link to={target.to} onClick={read} className={rowCls}>{row}</Link>
              ) : target?.kind === "external" ? (
                <a href={target.href} target="_blank" rel="noopener noreferrer" onClick={read} className={rowCls}>{row}</a>
              ) : unread ? (
                // بلا رابط: الضغط يعلّمه كمقروء فقط
                <button type="button" onClick={read} className={rowCls}>{row}</button>
              ) : (
                <div className={rowCls}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
};

export default InAppNotifications;
