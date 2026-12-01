import { Link } from "react-router-dom";
import { CardName, InvitationCard } from "./InvitationCard";
import { CLOSING_PHOTO } from "./photos";
import type { InvitationDemo } from "./invitationDemo";
import { BTN_GOLD } from "./ui";

// الخاتمة: نفس البطاقة التي كتب الزائر اسم ضيفه عليها في الواجهة، جاهزة للإرسال.
// لوحة ليلية بنفس شكل منصة العرض في أعلى الصفحة، فتبدأ الصفحة وتنتهي بالمشهد نفسه.

type Props = { demo: InvitationDemo };

const TITLE = {
  ar: "text-[clamp(2.1rem,4.6vw,3.75rem)] leading-[1.3]",
  en: "text-[clamp(2rem,3.9vw,3.25rem)] leading-[1.15]",
};

const CTASection = ({ demo }: Props) => {
  const { copy, lang, occasion, style, guestName } = demo;
  const closing = copy.closing;
  const [before, after] = closing.title.split("{name}");

  return (
    <section className="pb-4 pt-20 lg:pt-[7.5rem]">
      <div className="lp-container">
        <div className="relative overflow-hidden rounded-[1.75rem] bg-[#24132F] lg:rounded-[2.5rem]">
          <img src={CLOSING_PHOTO} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-40" />
          <div aria-hidden className="absolute inset-0 from-[#24132F] via-[#24132F]/85 to-[#24132F]/45 ltr:bg-gradient-to-r rtl:bg-gradient-to-l" />
          {/* على الشاشات الضيقة يمتد النص على كامل العرض فيحتاج تعتيماً متساوياً */}
          <div aria-hidden className="absolute inset-0 bg-[#24132F]/55 lg:hidden" />

          <div className="relative grid items-center gap-12 px-6 py-14 sm:px-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:px-16 lg:py-20">
            <div>
              <h2 className={`font-landing font-extrabold text-white ${TITLE[lang]}`}>
                {before}
                <span className="font-ruqaa font-bold text-[#E2B36B]">{guestName}</span>
                {after}
                <span className="block text-white/50">{closing.subtitle}</span>
              </h2>
              <p className="mt-6 max-w-xl text-lg leading-[1.85] text-white/75">{closing.body}</p>
              <div className="mt-9 flex">
                <Link to="/register?as=host" className={`${BTN_GOLD} w-full sm:w-auto`}>
                  {closing.cta}
                </Link>
              </div>
            </div>

            <div className="mx-auto w-full max-w-[15rem] lg:max-w-[16.5rem] ltr:-rotate-[4deg] rtl:rotate-[4deg]" aria-hidden>
              <InvitationCard occasion={occasion} style={style} name={<CardName name={guestName} accent={style.accent} />} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default CTASection;
