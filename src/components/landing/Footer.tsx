import BrandLogo from "@/components/brand/BrandLogo";
import { Link } from "react-router-dom";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";

// روابط الدعم: «الأسئلة الشائعة» تمرر لقسمها في الصفحة الرئيسية، والبقية بلا صفحات بعد
const supportItems = {
  ar: [
    { label: "مركز المساعدة", href: "#" },
    { label: "تواصل معنا", href: "#" },
    { label: "الأسئلة الشائعة", href: "/#faq" },
    { label: "الشروط والأحكام", href: "#" },
  ],
  en: [
    { label: "Help Center", href: "#" },
    { label: "Contact Us", href: "#" },
    { label: "FAQ", href: "/#faq" },
    { label: "Terms & Conditions", href: "#" },
  ],
};

// brand: تدرج الهوية البنفسجي للصفحات العامة. night: اللون الليلي الموحد. light: الصفحة الرئيسية، فوق خلفيتها الفاتحة.
type Props = { variant?: "brand" | "night" | "light" };

const TONES = {
  dark: {
    heading: "text-primary-foreground",
    body: "text-primary-foreground/60",
    link: "text-primary-foreground/60 hover:text-primary-foreground",
    line: "border-primary-foreground/10",
    fine: "text-primary-foreground/45",
    fineLink: "hover:text-primary-foreground/80",
  },
  light: {
    heading: "text-lp-heading",
    body: "text-lp-muted",
    link: "text-lp-muted hover:text-lp-ink",
    line: "border-lp-line",
    fine: "text-lp-muted",
    fineLink: "hover:text-lp-ink",
  },
};

const Footer = ({ variant = "brand" }: Props) => {
  const { t, lang } = useLanguage();
  const light = variant === "light";
  const tone = light ? TONES.light : TONES.dark;
  // حشوة رأسية تكبّر مساحة اللمس دون تغيير إيقاع القائمة
  const link = cn("inline-block rounded py-1 text-sm transition-colors duration-200", tone.link);

  const platform = [
    { label: t("navbar.how"), href: "/#how" },
    { label: t("navbar.features"), href: "/#features" },
    { label: t("navbar.pricing"), href: "/#pricing" },
    // المرحلة الأولى: رابط الفعاليات العامة مخفي مؤقتاً
    ...(PUBLIC_EVENTS_ENABLED ? [{ label: t("navbar.events"), href: "/events" }] : []),
  ];

  return (
    <footer className={cn("font-cairo", light ? "pb-10 pt-16" : variant === "night" ? "bg-night py-16" : "gradient-hero py-16")}>
      <div className={light ? "lp-container" : "container mx-auto px-4"}>
        <div className="mb-12 grid gap-10 sm:grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Link to="/" className="mb-4 inline-flex" aria-label={t("navbar.brand")}>
              <BrandLogo tone={light ? "color" : "white"} alt={t("navbar.brand")} className="h-16" />
            </Link>
            <p className={cn("max-w-xs text-sm leading-relaxed", tone.body)}>{t("footer.description")}</p>
          </div>

          <div>
            <h2 className={cn("mb-4 text-base font-bold", tone.heading)}>{t("footer.platform")}</h2>
            <ul className="space-y-1">
              {platform.map((item) => (
                <li key={item.label}>
                  {/* روابط أقسام الصفحة الرئيسية تحتاج تنقل المتصفح العادي حتى يمرر للقسم */}
                  {item.href.startsWith("/#") ? (
                    <a href={item.href} className={link}>{item.label}</a>
                  ) : (
                    <Link to={item.href} className={link}>{item.label}</Link>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className={cn("mb-4 text-base font-bold", tone.heading)}>{t("footer.support")}</h2>
            <ul className="space-y-1">
              {supportItems[lang].map((item) => (
                <li key={item.label}>
                  <a href={item.href} className={link}>{item.label}</a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className={cn("mb-4 text-base font-bold", tone.heading)}>{t("footer.contact")}</h2>
            <ul className={cn("space-y-3 pt-1 text-sm", tone.body)}>
              <li>info@nakfeek.sa</li>
              <li dir="ltr" className="ltr:text-left rtl:text-right">+966 50 000 0000</li>
              <li>{t("footer.location")}</li>
            </ul>
          </div>
        </div>

        <div className={cn("flex flex-col items-center justify-between gap-4 border-t pt-6 sm:flex-row", tone.line)}>
          <p className={cn("text-sm", tone.fine)}>
            © {new Date().getFullYear()} {t("footer.copyright")}
          </p>
          <div className={cn("flex items-center gap-5 text-xs", tone.fine)}>
            <a href="#" className={cn("py-1 transition-colors", tone.fineLink)}>{t("footer.privacy")}</a>
            <a href="#" className={cn("py-1 transition-colors", tone.fineLink)}>{t("footer.terms")}</a>
            <span dir="ltr" title="Build version">v-{__BUILD_VERSION__}</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
