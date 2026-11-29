import { useEffect, useLayoutEffect, useRef, type MouseEvent } from "react";
import { MotionConfig } from "framer-motion";
import Navbar from "@/components/landing/Navbar";
import HeroSection from "@/components/landing/HeroSection";
import HowSection from "@/components/landing/HowSection";
import OccasionsSection from "@/components/landing/OccasionsSection";
import FeaturesSection from "@/components/landing/FeaturesSection";
import EventsSection from "@/components/landing/EventsSection";
import PricingSection from "@/components/landing/PricingSection";
import FaqSection from "@/components/landing/FaqSection";
import CTASection from "@/components/landing/CTASection";
import Footer from "@/components/landing/Footer";
import { useInvitationDemo } from "@/components/landing/invitationDemo";
import { useLanguage } from "@/contexts/LanguageContext";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";

const Index = () => {
  const { lang } = useLanguage();
  // اسم الضيف والمناسبة والرد في الدعوة التجريبية تتنقل بين أقسام الصفحة
  const demo = useInvitationDemo(lang);

  // من يضغط رابطاً يغادر الصفحة (مثل «تصفح الفعاليات» من منتصفها) يصل إلى وجهته من أعلاها:
  // React Router لا يعيد التمرير عند التنقل، فكانت الصفحة التالية تُفتح ممرَّرة لأسفل.
  // زر الرجوع في المتصفح لا يمر من هنا، فيستعيد المتصفح موضع التمرير كعادته.
  const leaving = useRef(false);
  const noteLinkClick = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!link || link.target === "_blank" || link.origin !== window.location.origin) return;
    if (link.pathname === window.location.pathname) return;
    leaving.current = true;
    window.setTimeout(() => {
      leaving.current = false;
    }, 1000);
  };

  // نمط الصفحة الرئيسية على body حتى يشمل القوائم المنبثقة، ويُزال عند مغادرتها
  useLayoutEffect(() => {
    document.body.classList.add("lp");
    return () => {
      document.body.classList.remove("lp");
      if (leaving.current) window.scrollTo({ top: 0, behavior: "instant" });
    };
  }, []);

  // من يصل برابط قسم (مثل ‎/#pricing‎ من صفحة أخرى) يُنقل إليه مباشرة:
  // الأقسام تُرسم بعد إقلاع التطبيق، فقد لا يجدها المتصفح حين يحاول التمرير عند التحميل
  useEffect(() => {
    const raw = window.location.hash.slice(1);
    if (!raw) return;
    let id = raw;
    try {
      id = decodeURIComponent(raw);
    } catch {
      // رابط بترميز مشوّه (مثل ‎/#%‎): يُبحث عنه كما هو بدل أن يتعطل فتح الصفحة
    }
    document.getElementById(id)?.scrollIntoView({ behavior: "instant" });
  }, []);

  return (
    // حركات الصفحة تحترم إعداد "تقليل الحركة" في جهاز الزائر
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen overflow-x-clip" onClickCapture={noteLinkClick}>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-[#492C5A] focus:px-5 focus:py-3 focus:text-sm focus:font-bold focus:text-white"
        >
          {demo.copy.skip}
        </a>
        <Navbar />
        <main id="main">
          <HeroSection demo={demo} />
          <HowSection demo={demo} />
          <OccasionsSection demo={demo} />
          <FeaturesSection demo={demo} />
          {PUBLIC_EVENTS_ENABLED && <EventsSection demo={demo} />}
          <PricingSection />
          <FaqSection demo={demo} />
          <CTASection demo={demo} />
        </main>
        <Footer variant="light" />
      </div>
    </MotionConfig>
  );
};

export default Index;
