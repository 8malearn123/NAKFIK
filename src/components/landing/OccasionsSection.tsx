import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { CardName, InvitationCard } from "./InvitationCard";
import SectionHeader from "./SectionHeader";
import { OCCASION_PHOTOS } from "./photos";
import { OCCASION_STYLES, type InvitationDemo } from "./invitationDemo";
import { EASE, SECTION } from "./ui";

// معرض المناسبات: صور حقيقية تتمدد عند اختيارها فتظهر فوقها بطاقة الدعوة بقالب تلك المناسبة
// وباسم الضيف الذي كتبه الزائر. الاختيار يغيّر المناسبة في الصفحة كلها (الواجهة، الخطوات، الخاتمة).

type Props = { demo: InvitationDemo };

const OccasionsSection = ({ demo }: Props) => {
  const reduce = useReducedMotion();
  const { copy, occasions, occasion, setOccasion, guestName } = demo;
  const { gallery } = copy;

  return (
    <section id="occasions" className={cn(SECTION, "bg-white")}>
      <div className="lp-container">
        <SectionHeader title={gallery.title} lede={gallery.lede} />

        {/* صف على الشاشات العريضة وعمود على الجوال، والمختارة تأخذ المساحة الأكبر في الحالتين */}
        <ul className="flex h-[44rem] flex-col gap-3 lg:h-[32rem] lg:flex-row">
          {occasions.map((o) => {
            const active = o.key === occasion.key;
            const item = gallery.items[o.key as keyof typeof gallery.items];
            return (
              <li
                key={o.key}
                className={cn(
                  "relative min-h-0 min-w-0 basis-0 overflow-hidden rounded-[1.5rem] bg-[#24132F] transition-[flex-grow] duration-700 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                  active ? "grow-[5]" : "grow",
                )}
              >
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => setOccasion(o.key)}
                  className="group absolute inset-0 block w-full rounded-[1.5rem] text-start focus-visible:outline-none"
                >
                  <img
                    src={OCCASION_PHOTOS[o.key]}
                    alt={item.alt}
                    loading="lazy"
                    className={cn(
                      "absolute inset-0 h-full w-full object-cover transition-opacity duration-500",
                      active ? "opacity-100" : "opacity-70 group-hover:opacity-90",
                    )}
                  />
                  <span className="absolute inset-0 bg-gradient-to-t from-[#24132F]/95 via-[#24132F]/35 via-55% to-[#24132F]/5" />

                  <AnimatePresence initial={false}>
                    {active && (
                      // الحركة على غلاف يملأ الصورة، والموضع على العنصر الداخلي، حتى لا تلغي الحركة إزاحة التوسيط
                      <motion.span
                        key="card"
                        aria-hidden
                        className="absolute inset-0 block"
                        initial={reduce ? false : { opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, transition: { duration: 0.15 } }}
                        transition={{ duration: 0.5, delay: reduce ? 0 : 0.3, ease: EASE }}
                      >
                        <span className="absolute end-4 top-4 block w-[8.25rem] sm:w-[9.5rem] lg:end-10 lg:top-1/2 lg:w-[13rem] lg:-translate-y-1/2">
                          <InvitationCard
                            occasion={o}
                            style={OCCASION_STYLES[o.key]}
                            name={<CardName name={guestName} accent={OCCASION_STYLES[o.key].accent} />}
                          />
                        </span>
                      </motion.span>
                    )}
                  </AnimatePresence>

                  <span
                    className={cn(
                      "absolute inset-x-0 bottom-0 flex flex-col text-white",
                      active ? "p-5 lg:max-w-[52%] lg:p-8" : "h-full justify-center p-5 lg:h-auto lg:justify-end lg:px-4 lg:py-5",
                    )}
                  >
                    {active && (
                      <span className="mb-3 w-fit rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-[#492C5A]">{gallery.shown}</span>
                    )}
                    <span
                      className={cn(
                        "block font-landing font-extrabold leading-tight",
                        active
                          ? "text-[2rem] lg:text-[2.5rem]"
                          : // الكلمة اللاتينية أعرض من الصورة المطوية، فتُكتب صاعدةً بمحاذاة حافتها. العربية أقصر وتبقى أفقية.
                            "text-xl lg:text-[1.375rem] ltr:lg:rotate-180 ltr:lg:self-start ltr:lg:[writing-mode:vertical-rl]",
                      )}
                    >
                      {o.label}
                    </span>
                    {active && <span className="mt-2 block text-base leading-relaxed text-white/80">{item.blurb}</span>}
                  </span>
                  {/* حلقة التركيز عنصر مستقل فوق الصورة: لو رُسمت على الزر نفسه لغطّتها الصورة */}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded-[1.5rem] group-focus-visible:shadow-[inset_0_0_0_3px_#fff,inset_0_0_0_6px_#492C5A]"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};

export default OccasionsSection;
