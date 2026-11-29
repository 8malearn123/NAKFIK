import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { Check, PenLine, X } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import { cn } from "@/lib/utils";
import { CardName, EntryCard, InvitationCard } from "./InvitationCard";
import { ChatCard, PhoneFrame, RepliesPanel } from "./ProductMocks";
import useMessageStage from "./useMessageStage";
import { STAGE_PHOTO } from "./photos";
import { DEMO_TALLY, tint, type InvitationDemo, type Rsvp } from "./invitationDemo";
import { EASE } from "./ui";

// منصة العرض في واجهة الصفحة: رحلة الدعوة كلها في مشهد واحد حي.
// الزائر يكتب اسم ضيفه فيظهر في رسالة واتساب وعلى البطاقة وفي لوحة الردود،
// ثم يضغط «سأحضر» في جوال الضيف فيتغير عدد المؤكدين عند المضيف في لحظتها.

type Props = { demo: InvitationDemo };

const HIDDEN_FACE: CSSProperties = { backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" };
// ظل العناصر الطافية فوق الخلفية الداكنة
const FLOAT = "shadow-[0_2px_6px_rgb(0_0_0/0.18),0_30px_60px_-22px_rgb(0_0_0/0.65)]";

// عنوان كل لوحة في المشهد. رقمه من عدّاد CSS لا من الكود: اللوحة المخفية على الشاشات الصغيرة
// لا تُحسب، فيبقى الترقيم متصلاً (1، 2) بدل أن يبدأ من 2.
const Caption = ({ center, children }: { center?: boolean; children: ReactNode }) => (
  <p className={cn("mb-4 flex items-center gap-2.5 text-sm font-medium text-white/85 [counter-increment:stage]", center && "justify-center")}>
    <span
      aria-hidden
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/30 text-xs font-semibold text-white before:content-[counter(stage)]"
    />
    {children}
  </p>
);

// صفحة الدعوة في جوال الضيف: البطاقة باسمه، ثم سؤال الحضور. «سأحضر» تقلب البطاقة إلى رمز الدخول.
const GuestPhone = ({ demo, nudge, onAnswer }: Props & { nudge: boolean; onAnswer: (reply: Rsvp) => void }) => {
  const reduce = useReducedMotion();
  const { copy, lang, occasion, style, rsvp, guestName } = demo;
  const { hero } = copy;
  const confirmed = rsvp === "confirmed";

  // الزر المضغوط يختفي بعد الرد (أزرار الرد ↔ «جرّب رداً آخر»)، فيُنقل التركيز إلى الزر الذي حلّ مكانه
  // حتى لا يضيع على مستخدم لوحة المفاتيح. يحدث فقط بعد ضغطة هنا، لا حين يتغير الرد من قسم آخر.
  const yesButton = useRef<HTMLButtonElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const handOff = useRef(false);
  const answer = (reply: Rsvp) => {
    handOff.current = true;
    onAnswer(reply);
  };
  useEffect(() => {
    if (!handOff.current) return;
    handOff.current = false;
    (rsvp === "pending" ? yesButton : retryButton).current?.focus({ preventScroll: true });
  }, [rsvp]);
  // حركة كتابة الاسم تظهر عند تحميل الصفحة فقط، لا عند تبديل المناسبة
  const firstPaint = useRef(!reduce);
  useEffect(() => {
    firstPaint.current = false;
  }, []);

  // قلب البطاقة إلى رمز الدخول. Safari لا يخفي ظهر الوجه بـbackface-visibility حين يكون للوجه طبقات داخلية،
  // فيظهر الوجهان معاً. لذلك يُبدَّل الوجه الظاهر صراحةً عند منتصف الدورة (90°)، وهذا يعمل في كل المتصفحات.
  const turn = useSpring(confirmed ? 180 : 0, { stiffness: 110, damping: 17 });
  useEffect(() => {
    const target = confirmed ? 180 : 0;
    if (reduce) turn.jump(target);
    else turn.set(target);
  }, [confirmed, reduce, turn]);
  const frontOpacity = useTransform(turn, (angle) => (angle < 90 ? 1 : 0));
  const backOpacity = useTransform(turn, (angle) => (angle < 90 ? 0 : 1));

  // خلفية صفحة الدعوة: لون المناسبة مخففاً
  const pageTint = `linear-gradient(180deg, ${tint(style.theme, 0.2)}, ${tint(style.theme, 0.07)})`;

  return (
    <PhoneFrame url background={pageTint} className="mx-auto">
      <div className="mx-auto mt-3 w-[81%]">
        {/* المنظور على الأب المباشر للبطاقة الدوّارة، وإلا دارت بلا عمق */}
        <motion.div
          key={occasion.key}
          style={{ perspective: 1200 }}
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: EASE }}
        >
          <motion.div className="relative" style={{ rotateY: turn, transformStyle: "preserve-3d" }}>
            <motion.div style={{ ...HIDDEN_FACE, opacity: frontOpacity }} aria-hidden={confirmed}>
              <InvitationCard
                occasion={occasion}
                style={style}
                name={
                  <CardName
                    name={guestName}
                    accent={style.accent}
                    writeIn={firstPaint.current ? { rtl: lang === "ar", delay: 1.1 } : undefined}
                  />
                }
              />
            </motion.div>
            <motion.div className="absolute inset-0" style={{ ...HIDDEN_FACE, rotateY: 180, opacity: backOpacity }} aria-hidden={!confirmed}>
              <EntryCard demo={demo} />
            </motion.div>
          </motion.div>
        </motion.div>
      </div>

      <div aria-live="polite" className="mx-3 mt-3.5 flex min-h-[6.25rem] flex-col justify-center rounded-2xl bg-white p-3 shadow-soft">
        {rsvp === "pending" ? (
          <>
            <p className="text-center text-[13px] font-bold" style={{ color: style.theme }}>
              {hero.ask}
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                ref={yesButton}
                type="button"
                onClick={() => answer("confirmed")}
                className="lp-focus relative inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl text-[13px] font-bold text-white transition-opacity hover:opacity-90"
                style={{ background: style.theme }}
              >
                {/* نبضة تدعو الزائر للتجربة، وتتوقف بعد أول رد */}
                {nudge && !reduce && (
                  <motion.span
                    aria-hidden
                    className="absolute inset-0 rounded-xl"
                    animate={{ boxShadow: [`0 0 0 0px ${style.theme}80`, `0 0 0 10px ${style.theme}00`] }}
                    transition={{ duration: 1.7, repeat: Infinity, ease: "easeOut", delay: 2.4 }}
                  />
                )}
                <Check className="h-4 w-4" aria-hidden />
                {hero.yes}
              </button>
              <button
                type="button"
                onClick={() => answer("declined")}
                className="lp-focus inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-lp-heading/15 text-[13px] font-bold text-lp-ink/80 transition-colors hover:bg-lp-canvas"
              >
                <X className="h-4 w-4" aria-hidden />
                {hero.no}
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-2.5">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold",
                confirmed ? "bg-[#006962]/10 text-[#006962]" : "bg-lp-canvas text-lp-ink/70",
              )}
            >
              <Check className="h-4 w-4" aria-hidden />
              {confirmed ? hero.confirmed : hero.declined}
            </span>
            <button
              ref={retryButton}
              type="button"
              onClick={() => answer("pending")}
              className="lp-focus rounded text-xs font-semibold text-lp-muted underline underline-offset-4 hover:text-lp-ink"
            >
              {hero.retry}
            </button>
          </div>
        )}
      </div>
    </PhoneFrame>
  );
};

const HeroStage = ({ demo }: Props) => {
  const reduce = useReducedMotion();
  const { copy, nameValue, setName, rsvp, setRsvp, guestName } = demo;
  const { hero } = copy;
  const chatStage = useMessageStage(true, false);
  // النبضة على «سأحضر» تتوقف بعد أول تفاعل
  const [nudge, setNudge] = useState(true);
  const answer = (reply: Rsvp) => {
    setNudge(false);
    setRsvp(reply);
  };

  const enter = (delay: number) => ({
    initial: reduce ? false : ({ opacity: 0, y: 28 } as const),
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.8, delay, ease: EASE },
  });

  return (
    <div className="relative">
      {/* الخلفية: قاعة بثرياتها ليلة المناسبة، بلون الهوية الليلي، وتعبرها الضربة الذهبية من الشعار بزاويتها */}
      <div aria-hidden className="absolute inset-0 overflow-hidden rounded-[1.75rem] bg-[#24132F] lg:rounded-[2.5rem]">
        <img src={STAGE_PHOTO} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
        <div className="absolute inset-0 bg-[radial-gradient(110%_80%_at_50%_0%,rgb(36_19_47/0.45),rgb(36_19_47/0.9)_62%,rgb(36_19_47/0.97))]" />
        <div className="absolute left-1/2 top-[46%] h-44 w-[130%] -translate-x-1/2 -translate-y-1/2 -rotate-[31deg] bg-[linear-gradient(90deg,transparent_8%,rgb(204_142_61/0.26)_38%,rgb(204_142_61/0.34)_60%,transparent_92%)] blur-3xl" />
      </div>

      <div className="relative px-4 pb-10 pt-6 sm:px-8 lg:px-12 lg:pb-14 lg:pt-9">
        <motion.label
          {...enter(0.1)}
          className="mx-auto flex w-full max-w-[21.5rem] items-center gap-3 rounded-full border border-white/15 bg-white/[0.09] py-1.5 pe-1.5 ps-4 backdrop-blur-md sm:max-w-[24rem] sm:ps-5"
        >
          <span className="shrink-0 text-[13px] font-medium text-white/90 sm:text-sm">{hero.tryLabel}</span>
          {/* الحقل يأخذ ما بقي من عرض الكبسولة، فلا يخرج عنها على الشاشات الضيقة */}
          <span className="relative block min-w-0 flex-1">
            <input
              value={nameValue}
              onChange={(e) => setName(e.target.value)}
              maxLength={28}
              placeholder={hero.nameLabel}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="done"
              // 16px على الجوال حتى لا يكبّر Safari الصفحة عند الكتابة
              className="lp-focus-dark h-10 w-full rounded-full bg-white px-4 text-base font-semibold text-lp-ink placeholder:font-normal placeholder:text-lp-muted sm:pe-9 sm:text-sm"
            />
            {/* على الجوال يُترك عرض الحقل كله للاسم */}
            <PenLine aria-hidden className="pointer-events-none absolute end-3 top-1/2 hidden h-4 w-4 -translate-y-1/2 text-lp-muted sm:block" />
          </span>
        </motion.label>

        <div className="mt-9 grid items-start justify-center gap-x-8 gap-y-10 [counter-reset:stage] md:grid-cols-[minmax(0,21rem)_auto] lg:mt-10 lg:grid-cols-[minmax(0,21rem)_auto_minmax(0,21rem)] lg:gap-x-10 xl:gap-x-14">
          {/* على الشاشات المتوسطة: الرسالة ثم الردود في عمود البداية والجوال بجانبهما، فتبدأ القراءة من الخطوة 1 */}
          {/* نماذج الشاشات للعرض فقط فتُخفى عن قارئ الشاشة، وعناوينها تبقى مقروءة */}
          <motion.div {...enter(0.25)} className="hidden md:col-start-1 md:row-start-1 md:block lg:mt-5">
            <Caption>{hero.steps[0]}</Caption>
            <div aria-hidden>
              <ChatCard demo={demo} stage={chatStage} className={FLOAT} />
            </div>
          </motion.div>

          <motion.div {...enter(0.4)} className="relative md:col-start-2 md:row-span-2 md:row-start-1 lg:row-span-1">
            <Caption center>{hero.steps[1]}</Caption>
            <GuestPhone demo={demo} nudge={nudge} onAnswer={answer} />

            {/* على الجوال لوحة المضيف تحت الشاشة، فيظهر الرد إشعاراً فوق الجوال */}
            <AnimatePresence>
              {rsvp !== "pending" && (
                <motion.div
                  key={rsvp}
                  aria-hidden
                  initial={reduce ? false : { opacity: 0, y: -10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ delay: reduce ? 0 : 0.35, duration: 0.35, ease: EASE }}
                  className={cn("absolute -end-1 top-12 z-30 w-52 rounded-2xl bg-white p-3.5 text-start font-app md:hidden", FLOAT)}
                >
                  <p className="flex items-center gap-1.5 text-[11px] text-lp-muted">
                    <BrandMark className="h-3.5 w-3.5" />
                    {hero.hostNotice}
                  </p>
                  <p className="mt-1 truncate text-sm font-bold text-lp-ink">{guestName}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-bold leading-none",
                        rsvp === "confirmed" ? "bg-[#006962]/10 text-[#006962]" : "bg-[#A03C4A]/10 text-[#A03C4A]",
                      )}
                    >
                      {rsvp === "confirmed" ? hero.hostConfirmed : hero.hostDeclined}
                    </span>
                    {rsvp === "confirmed" && (
                      <span className="text-xs text-lp-muted">
                        <b className="text-base text-lp-ink">{DEMO_TALLY.confirmed + 1}</b> {hero.confirmedCount}
                      </span>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          <motion.div {...enter(0.55)} className="md:col-start-1 md:row-start-2 lg:col-start-3 lg:row-start-1 lg:mt-28">
            <Caption>{hero.steps[2]}</Caption>
            <div aria-hidden>
              <RepliesPanel demo={demo} className={FLOAT} />
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export default HeroStage;
