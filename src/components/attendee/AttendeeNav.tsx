import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";
import { ATTENDEE_LINKS } from "./attendeeLinks";
import { useUnreadNotifications } from "./unreadNotifications";

/**
 * شريط التنقل بين صفحات حساب الحاضر، يظهر أعلى كل صفحة منها.
 * على الجوال يُمرَّر أفقياً، والتبويب الحالي يُحضَر إلى منتصف الشريط.
 */
const AttendeeNav = () => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const unread = useUnreadNotifications();
  const trackRef = useRef<HTMLDivElement>(null);
  const signedIn = !!user;

  useEffect(() => {
    const track = trackRef.current;
    const current = track?.querySelector<HTMLElement>("[aria-current='page']");
    if (!track || !current) return;
    // فرق المركزين يصلح للاتجاهين، ولا يحرّك الصفحة عمودياً كما يفعل scrollIntoView
    const trackBox = track.getBoundingClientRect();
    const currentBox = current.getBoundingClientRect();
    track.scrollLeft += currentBox.left + currentBox.width / 2 - (trackBox.left + trackBox.width / 2);
  }, [pathname, signedIn]);

  if (!signedIn) return null;

  return (
    <nav aria-label={t("navbar.account")} className="w-fit max-w-full rounded-2xl bg-card p-1.5 shadow-soft">
      {/* relative: حتى تُقص العناصر المطلقة (نص قارئ الشاشة) داخل الشريط ولا تمدّ عرض الصفحة */}
      <div ref={trackRef} className="relative flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {ATTENDEE_LINKS.map((link) => {
          const active = link.isActive(pathname);
          return (
            <Link
              key={link.key}
              to={link.to}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-10 flex-none items-center gap-2 rounded-xl px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                active ? "bg-secondary font-semibold text-primary" : "font-medium text-[#4D4656] hover:bg-secondary/60",
              )}
            >
              <link.icon className="h-[18px] w-[18px] flex-none" aria-hidden />
              {t(link.label)}
              {link.key === "notifications" && unread > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-none text-primary-foreground">
                  <bdi dir="ltr">{unread > 99 ? "99+" : unread}</bdi>
                  <span className="sr-only">{t("inbox.unreadLabel")}</span>
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
};

export default AttendeeNav;
