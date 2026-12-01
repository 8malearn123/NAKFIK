import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";
import HeroStage from "./HeroStage";
import type { InvitationDemo } from "./invitationDemo";
import { BTN_PRIMARY, BTN_SECONDARY } from "./ui";

// واجهة الصفحة: الوعد في جملة، والطريق في زر، ثم المنتج نفسه يعمل تحتها.

type Props = { demo: InvitationDemo };

// الجملة الإنجليزية أطول من العربية فتحتاج مقاساً أصغر وسطراً أعرض
const TITLE = {
  ar: "max-w-[13ch] text-[clamp(2.6rem,7.4vw,5.25rem)] leading-[1.2]",
  en: "max-w-[17ch] text-[clamp(2.4rem,6vw,4.5rem)] leading-[1.08]",
};

const HeroSection = ({ demo }: Props) => {
  const { hero } = demo.copy;

  return (
    <section className="relative overflow-hidden pb-4 pt-28 sm:pt-32 lg:pt-40">
      {/* هالة خفيفة بلون الهوية خلف العنوان */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[46rem] bg-[radial-gradient(60%_55%_at_50%_0%,rgb(73_44_90/0.13),transparent_72%)]"
      />

      <div className="lp-container relative text-center">
        <h1 className={`mx-auto text-balance font-landing font-extrabold text-lp-heading ${TITLE[demo.lang]}`}>{hero.title}</h1>
        <p className="mx-auto mt-6 max-w-[40rem] text-pretty text-lg leading-[1.85] text-lp-muted sm:text-xl sm:leading-[1.8]">
          {hero.lede}
        </p>

        <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
          <Link to="/register?as=host" className={BTN_PRIMARY}>
            {hero.primary}
          </Link>
          {PUBLIC_EVENTS_ENABLED ? (
            <Link to="/events" className={BTN_SECONDARY}>
              {hero.browse}
            </Link>
          ) : (
            <a href="#how" className={BTN_SECONDARY}>
              {hero.secondary}
            </a>
          )}
        </div>

        <p className="mt-6 flex items-start justify-center gap-2 text-sm leading-relaxed text-lp-muted">
          <Check className="mt-1 h-4 w-4 shrink-0 text-[#006962]" aria-hidden />
          {/* عرض محدود ومحاذاة لبداية السطر: يبقى النص ملاصقاً للعلامة والمجموعة في الوسط حين ينكسر على الجوال */}
          <span className="max-w-[15.5rem] text-balance text-start sm:max-w-none">{hero.noApp}</span>
        </p>
      </div>

      <div className="lp-container relative mt-12 lg:mt-16">
        <HeroStage demo={demo} />
      </div>
    </section>
  );
};

export default HeroSection;
