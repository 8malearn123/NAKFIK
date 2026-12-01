import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Bell, Globe, LayoutDashboard, LogOut, Menu, QrCode, Shield, Ticket, X } from "lucide-react";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";
import { ATTENDEE_LINKS } from "@/components/attendee/attendeeLinks";
import { useConnectCard } from "@/components/attendee/connectCard";
import { clearTicketsCache } from "@/components/attendee/ticketsCache";
import { useUnreadNotifications } from "@/components/attendee/unreadNotifications";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { usePlanScope } from "@/hooks/usePlanScope";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import BrandLogo from "@/components/brand/BrandLogo";
import { cn } from "@/lib/utils";

// الشريط العلوي للصفحات العامة: كبسولة عائمة فوق المحتوى، وعلى الجوال قائمة تنزل من الأعلى.

// أقسام الصفحة الرئيسية التي لها رابط في الشريط
const SECTIONS = [
  { id: "how", label: "navbar.how" },
  { id: "features", label: "navbar.features" },
  { id: "pricing", label: "navbar.pricing" },
  { id: "faq", label: "navbar.faq" },
];

// حالة التمرير: هل نزل الزائر عن أعلى الصفحة، وأي قسم يمر الآن تحت الشريط (في الصفحة الرئيسية فقط)
const useScrollState = (trackSections: boolean) => {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setScrolled(window.scrollY > 8);
      if (!trackSections) return;
      const line = window.innerHeight * 0.35;
      const current = SECTIONS.find(({ id }) => {
        const box = document.getElementById(id)?.getBoundingClientRect();
        return box && box.top <= line && box.bottom > line;
      });
      setActive(current?.id ?? null);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [trackSections]);

  return { scrolled, active: trackSections ? active : null };
};

const LINK =
  "lp-focus rounded-full px-3.5 py-2 text-sm font-medium text-lp-ink/70 transition-colors hover:bg-lp-heading/[0.05] hover:text-lp-ink";

// عدد الإشعارات غير المقروءة بجانب رابط الإشعارات
const UnreadCount = ({ value, label }: { value: number; label: string }) => (
  <span className="ms-auto grid h-5 min-w-5 flex-none place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-none text-primary-foreground">
    <bdi dir="ltr">{value > 99 ? "99+" : value}</bdi>
    <span className="sr-only">{label}</span>
  </span>
);

const Navbar = () => {
  const { t, lang, toggleLang } = useLanguage();
  const { user, profile, isSuperAdmin, signOut } = useAuth();
  const { canPrivate } = usePlanScope();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { scrolled, active } = useScrollState(pathname === "/");
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  // روابط الحاضر لا تظهر للمنظم، كما في قائمة الحساب
  const isAttendee = !!user && profile?.account_type !== "organizer";
  const unread = useUnreadNotifications(isAttendee);
  // حالة البطاقة تُجلب عند فتح القائمة فقط: الموقوفة لا تُفتح صفحتها العامة، فرابطها يذهب إلى ملفي
  const card = useConnectCard(isAttendee && accountOpen);
  const cardPaused = card.code !== null && !card.enabled;

  const handleSignOut = async () => {
    // رموز الدخول المحفوظة للعمل بلا شبكة لا تبقى في الجهاز بعد الخروج
    if (user) clearTicketsCache(user.id);
    await signOut();
    navigate("/");
  };

  const switchLabel = lang === "ar" ? "Switch to English" : "التبديل إلى العربية";

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-8">
      <nav
        aria-label={t("navbar.brand")}
        className={cn(
          "pointer-events-auto mx-auto flex h-14 max-w-[72rem] items-center justify-between gap-2 rounded-full border pe-1.5 ps-5 backdrop-blur-xl transition-[background-color,border-color,box-shadow] duration-300 lg:pe-2",
          scrolled ? "border-lp-line bg-white/95 shadow-soft" : "border-transparent bg-white/75",
        )}
      >
        <Link to="/" className="lp-focus flex shrink-0 items-center rounded-full" aria-label={t("navbar.brand")}>
          <BrandLogo variant="wordmark" alt={t("navbar.brand")} className="h-8" />
        </Link>

        <div className="hidden items-center gap-0.5 lg:flex">
          {SECTIONS.map(({ id, label }) => (
            // روابط أقسام الصفحة الرئيسية تحتاج تنقل المتصفح العادي حتى يمرر للقسم
            <a
              key={id}
              href={`/#${id}`}
              aria-current={active === id ? "true" : undefined}
              className={cn(LINK, active === id && "bg-lp-heading/[0.06] text-lp-ink")}
            >
              {t(label)}
            </a>
          ))}
          {/* المرحلة الأولى: رابط الفعاليات العامة مخفي مؤقتاً */}
          {PUBLIC_EVENTS_ENABLED && (
            <Link to="/events" className={cn(LINK, pathname.startsWith("/events") && "bg-lp-heading/[0.06] text-lp-ink")}>
              {t("navbar.events")}
            </Link>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleLang}
            aria-label={switchLabel}
            className={cn(LINK, "hidden items-center gap-1.5 font-semibold sm:inline-flex")}
          >
            <Globe className="h-4 w-4" aria-hidden />
            {lang === "ar" ? "EN" : "عربي"}
          </button>

          {user ? (
            <DropdownMenu open={accountOpen} onOpenChange={setAccountOpen}>
              <DropdownMenuTrigger asChild>
                {/* 44px على الجوال مثل زر القائمة بجانبه */}
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-11 gap-2 rounded-full px-1.5 sm:h-10 sm:pe-3"
                  aria-label={unread > 0 ? `${t("navbar.account")}${lang === "ar" ? "،" : ","} ${t("navbar.unreadDot")}` : t("navbar.account")}
                >
                  <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary sm:h-7 sm:w-7">
                    {profile?.full_name?.[0] || user.email?.[0]?.toUpperCase()}
                    {unread > 0 && <i aria-hidden className="absolute -end-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#B42F24] ring-2 ring-white" />}
                  </span>
                  <span className="hidden max-w-[10rem] truncate text-xs sm:inline">{profile?.full_name || user.email}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>{profile?.full_name || user.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {/* القائمة ديناميكية حسب نوع الحساب — كل دور يرى خياراته فقط */}
                {profile?.account_type === "organizer" && (
                  <>
                    <DropdownMenuItem asChild>
                      <Link to="/dashboard"><LayoutDashboard className="w-4 h-4 ms-2" /> {t("navbar.dashboard")}</Link>
                    </DropdownMenuItem>
                    {canPrivate && (
                      <DropdownMenuItem asChild>
                        <Link to="/dashboard/invitations"><Ticket className="w-4 h-4 ms-2" /> الدعوات الخاصة</Link>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem asChild>
                      <Link to="/dashboard/notifications"><Bell className="w-4 h-4 ms-2" /> {t("navbar.notifications")}</Link>
                    </DropdownMenuItem>
                  </>
                )}
                {isSuperAdmin && (
                  <DropdownMenuItem asChild>
                    <Link to="/admin"><Shield className="w-4 h-4 ms-2" /> {t("navbar.adminPanel")}</Link>
                  </DropdownMenuItem>
                )}
                {/* خيارات الحاضر — لا تظهر للمنظم. نفس روابط شريط الحساب وبالأسماء نفسها */}
                {isAttendee && (
                  <>
                    {ATTENDEE_LINKS.map((link) => (
                      <DropdownMenuItem key={link.key} asChild className="min-h-10">
                        <Link to={link.to}>
                          <link.icon className="w-4 h-4 ms-2" /> {t(link.label)}
                          {link.key === "notifications" && unread > 0 && <UnreadCount value={unread} label={t("inbox.unreadLabel")} />}
                        </Link>
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuItem asChild className="min-h-10">
                      {cardPaused ? (
                        <Link to="/my/profile" title={t("pgTickets.cardPaused")}>
                          <QrCode className="w-4 h-4 ms-2" /> {t("navbar.connectCard")}
                          <span className="ms-auto rounded-full bg-muted px-2 text-xs leading-5 text-muted-foreground">{t("navbar.cardPaused")}</span>
                        </Link>
                      ) : (
                        <Link to="/my/profile/networking"><QrCode className="w-4 h-4 ms-2" /> {t("navbar.connectCard")}</Link>
                      )}
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
                  <LogOut className="w-4 h-4 ms-2" /> {t("navbar.logout")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <>
              <Link to="/login" className={cn(LINK, "hidden font-semibold sm:inline-flex")}>
                {t("navbar.login")}
              </Link>
              <Link
                to="/register"
                className="lp-focus inline-flex h-10 items-center rounded-full bg-[#492C5A] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#3A2249]"
              >
                {t("navbar.startFree")}
              </Link>
            </>
          )}

          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label={t("navbar.menu")}
                className="lp-focus flex h-11 w-11 items-center justify-center rounded-full text-lp-ink transition-colors hover:bg-lp-heading/[0.06] lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden />
              </button>
            </SheetTrigger>
            {/* زر الإغلاق الافتراضي في Sheet مخفي، وبديله في صف الشعار بنص عربي */}
            <SheetContent side="top" className="max-h-[100dvh] overflow-y-auto rounded-b-[1.75rem] border-0 bg-white px-5 pb-6 pt-4 [&>button]:hidden">
              <SheetTitle className="sr-only">{t("navbar.menu")}</SheetTitle>
              <SheetDescription className="sr-only">{t("navbar.brand")}</SheetDescription>
              <div className="flex h-12 items-center justify-between">
                <BrandLogo variant="wordmark" alt={t("navbar.brand")} className="h-8" />
                <SheetClose asChild>
                  <button
                    type="button"
                    aria-label={t("navbar.closeMenu")}
                    className="lp-focus flex h-11 w-11 items-center justify-center rounded-full bg-lp-heading/[0.05] text-lp-ink"
                  >
                    <X className="h-5 w-5" aria-hidden />
                  </button>
                </SheetClose>
              </div>

              {/* روابط حساب الحاضر، بالترتيب والأسماء نفسها في شريط الحساب */}
              {isAttendee && (
                <div className="mt-3">
                  <p className="truncate px-1 text-[13px] font-medium text-lp-muted">{profile?.full_name || user?.email}</p>
                  <ul className="mt-2 grid grid-cols-2 gap-2">
                    {ATTENDEE_LINKS.map((link) => {
                      const current = link.isActive(pathname);
                      return (
                        <li key={link.key}>
                          <Link
                            to={link.to}
                            onClick={() => setMenuOpen(false)}
                            aria-current={current ? "page" : undefined}
                            className={cn(
                              "lp-focus flex h-12 items-center gap-2.5 rounded-xl px-3.5 text-[15px] font-semibold",
                              current ? "bg-[#F1ECF5] text-[#492C5A]" : "bg-lp-heading/[0.04] text-lp-ink",
                            )}
                          >
                            <link.icon className="h-[18px] w-[18px] flex-none" aria-hidden />
                            <span className="truncate">{t(link.label)}</span>
                            {link.key === "notifications" && unread > 0 && <UnreadCount value={unread} label={t("inbox.unreadLabel")} />}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              <ul className="mt-3 divide-y divide-lp-line">
                {SECTIONS.map(({ id, label }) => (
                  <li key={id}>
                    <a
                      href={`/#${id}`}
                      onClick={() => setMenuOpen(false)}
                      className="lp-focus flex h-14 items-center rounded-lg text-lg font-semibold text-lp-ink"
                    >
                      {t(label)}
                    </a>
                  </li>
                ))}
                {PUBLIC_EVENTS_ENABLED && (
                  <li>
                    <Link
                      to="/events"
                      onClick={() => setMenuOpen(false)}
                      className="lp-focus flex h-14 items-center rounded-lg text-lg font-semibold text-lp-ink"
                    >
                      {t("navbar.events")}
                    </Link>
                  </li>
                )}
              </ul>

              <div className="mt-5 flex items-center gap-2">
                {!user && (
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    className="lp-focus inline-flex h-12 flex-1 items-center justify-center rounded-full border border-lp-heading/15 text-base font-semibold text-lp-ink"
                  >
                    {t("navbar.login")}
                  </Link>
                )}
                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      handleSignOut();
                    }}
                    className="lp-focus inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full border border-lp-heading/15 text-base font-semibold text-[#B42F24]"
                  >
                    <LogOut className="h-4 w-4" aria-hidden />
                    {t("navbar.logout")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleLang}
                  aria-label={switchLabel}
                  className={cn(
                    "lp-focus inline-flex h-12 items-center justify-center gap-2 rounded-full border border-lp-heading/15 px-5 text-base font-semibold text-lp-ink",
                    user && "flex-1",
                  )}
                >
                  <Globe className="h-4 w-4" aria-hidden />
                  {lang === "ar" ? "English" : "العربية"}
                </button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </header>
  );
};

export default Navbar;
