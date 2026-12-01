import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { Check, Send, TriangleAlert, Upload } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { cn } from "@/lib/utils";
import { CardName, InvitationCard } from "./InvitationCard";
import { ChatCard, PhoneFrame, RepliesPanel, StatusPill } from "./ProductMocks";
import useMessageStage from "./useMessageStage";
import SectionHeader from "./SectionHeader";
import { OCCASION_STYLES, fillTemplate, type InvitationDemo } from "./invitationDemo";
import { BTN_SECONDARY, EASE, SECTION } from "./ui";
import useMediaQuery from "./useMediaQuery";

// «من البطاقة إلى الباب»: الخطوات الأربع بترتيبها، وكل خطوة تعرض شاشتها من المنصة
// لنفس الضيف الذي كتب الزائر اسمه في الواجهة. على الشاشات العريضة تتنقل الخطوات تلقائياً
// حتى يختار الزائر خطوة بنفسه، وعلى الجوال تُعرض كلها متتابعة.

type Props = { demo: InvitationDemo };
type VisualProps = Props & { live: boolean };

// ألوان نقاط السلسلة في شعار نكفيك، بترتيبها
const TONES = [
  { badge: "bg-[#A03C4A] text-white", bar: "bg-[#A03C4A]", tint: "#F9EFF0" },
  { badge: "bg-[#CC8E3D] text-[#24132F]", bar: "bg-[#CC8E3D]", tint: "#FAF3E7" },
  { badge: "bg-[#006962] text-white", bar: "bg-[#006962]", tint: "#EAF4F3" },
  { badge: "bg-[#492C5A] text-white", bar: "bg-[#492C5A]", tint: "#F1ECF5" },
];
// مدة عرض كل خطوة قبل الانتقال التلقائي
const STEP_SECONDS = 7;
const WINDOW = "rounded-[1.25rem] bg-white font-app text-lp-ink shadow-soft-lg";

// ١ صمّم: معاينة البطاقة بجانب القوالب، واختيار قالب يغيّر المناسبة في الصفحة كلها
const DesignVisual = ({ demo }: VisualProps) => {
  const { copy, occasions, occasion, style, guestName, setOccasion } = demo;
  const j = copy.journey;
  return (
    <div className="grid w-full max-w-[31rem] items-center gap-5 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:gap-6">
      <div className="mx-auto w-full max-w-[12rem]" aria-hidden>
        <InvitationCard occasion={occasion} style={style} name={<CardName name={guestName} accent={style.accent} />} />
      </div>
      <div className={cn(WINDOW, "p-4")}>
        <p className="text-[13px] font-bold">{j.templatesLabel}</p>
        <div className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-3" role="group" aria-label={j.templatesLabel}>
          {occasions.map((o) => {
            const s = OCCASION_STYLES[o.key];
            const active = o.key === occasion.key;
            return (
              <button
                key={o.key}
                type="button"
                aria-pressed={active}
                onClick={() => setOccasion(o.key)}
                // التركيز بإطار outline لا بحلقة، حتى يظهر فوق حلقة القالب المختار ولا يختلط بها
                className={cn(
                  "relative aspect-[3/4] overflow-hidden rounded-lg transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[5px] focus-visible:outline-[#492C5A]",
                  active ? "ring-2 ring-[#492C5A] ring-offset-2" : "hover:-translate-y-0.5",
                )}
                style={{ background: `linear-gradient(160deg, ${s.theme}, ${s.deep})` }}
              >
                <span className="absolute inset-1 rounded-[5px] border" style={{ borderColor: `${s.accent}88` }} />
                <span className="absolute inset-x-[22%] top-[38%] h-[3px] rounded-full" style={{ background: s.accent }} />
                <span className="absolute inset-x-[28%] top-[50%] h-0.5 rounded-full bg-white/60" />
                <span className="absolute inset-x-[34%] top-[58%] h-0.5 rounded-full bg-white/35" />
                <span className="sr-only">{o.label}</span>
              </button>
            );
          })}
          <span className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#492C5A]/30 text-center text-[10px] font-semibold leading-tight text-[#492C5A]/80">
            <Upload className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:block">{j.uploadOwn}</span>
          </span>
        </div>
        <dl className="mt-3.5 space-y-2 border-t border-lp-line pt-3 text-xs">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-lp-muted">{j.font}</dt>
            <dd className="font-semibold">{style.headingFont}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-lp-muted">{j.ornament}</dt>
            <dd className="font-semibold">{j.ornaments[style.ornament as keyof typeof j.ornaments]}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-lp-muted">{j.colors}</dt>
            <dd className="flex gap-1.5">
              {[style.theme, style.deep, style.accent].map((color) => (
                <span key={color} className="h-4 w-4 rounded-full ring-1 ring-black/10" style={{ background: color }} />
              ))}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
};

// ٢ أرسل: قائمة الضيوف وزر الإرسال لكل ضيف، ورسالته الجاهزة في واتساب
const SendVisual = ({ demo, live }: VisualProps) => {
  const { copy, guestName } = demo;
  const j = copy.journey;
  const tiers = copy.covered.ui.tiers;
  const stage = useMessageStage(live, true);
  const sent = stage !== "typing";
  const rows = [
    { name: guestName, tier: tiers.vvip, mine: true },
    { name: j.guests[0], tier: tiers.vip },
    { name: j.guests[1], tier: tiers.regular },
  ];
  return (
    <div className="relative w-full max-w-[29rem] sm:pb-56" aria-hidden>
      <div className={cn(WINDOW, "p-4 sm:w-[82%]")}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-bold">{j.guestList}</p>
          <span className="rounded-full bg-[#F1ECF5] px-2.5 py-1 text-[11px] font-semibold text-[#492C5A]">{j.sendAll}</span>
        </div>
        <ul className="mt-2 divide-y divide-lp-line">
          {rows.map((row) => (
            <li key={row.mine ? "mine" : row.name} className="flex items-center justify-between gap-2 py-2.5 text-[13px]">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate font-semibold">{row.name}</span>
                <span className="shrink-0 rounded-full bg-lp-canvas px-2 py-0.5 text-[10px] font-semibold text-lp-muted">{row.tier}</span>
              </span>
              {row.mine && sent ? (
                <StatusPill status="sent" label={j.status.sent} />
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#16803F] px-2.5 py-1 text-[11px] font-bold leading-none text-white">
                  <Send className="h-3 w-3 rtl:-scale-x-100" />
                  {j.send}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <ChatCard demo={demo} stage={stage} className="mt-4 shadow-soft-lg sm:absolute sm:bottom-0 sm:end-0 sm:mt-0 sm:w-[64%]" />
    </div>
  );
};

// ٣ تابع: لوحة الردود، وصف الضيف التجريبي يتبع ما اختاره الزائر في الواجهة
const TrackVisual = ({ demo, live }: VisualProps) => (
  <div className="w-full max-w-[26rem]" aria-hidden>
    <RepliesPanel demo={demo} live={live} className="shadow-soft-lg" />
  </div>
);

// ٤ استقبل: جوال فريق الاستقبال يمسح الرمز من المتصفح، ثم يؤكد الدخول وينبّه إن استُخدم الرمز من قبل
const WelcomeVisual = ({ demo, live }: VisualProps) => {
  const reduce = useReducedMotion();
  const { copy, rsvp, guestName, occasion, style } = demo;
  const j = copy.journey;
  // من اعتذر لا يُمسح رمزه — يظهر بدلاً منه ضيف آخر مؤكد
  const scannedGuest = rsvp === "declined" ? j.guests[0] : guestName;
  const [done, setDone] = useState(Boolean(reduce));
  useEffect(() => {
    if (!live || reduce) return;
    const timer = setTimeout(() => setDone(true), 1500);
    return () => clearTimeout(timer);
  }, [live, reduce]);

  return (
    // الجوال أطول من اللوحة: يُلصق بقاعدتها (بإلغاء حشوتها السفلية) ويتجاوزها، فيقصّه طرف اللوحة نفسه
    <div className="relative -mb-5 flex w-full max-w-[30rem] justify-center self-end sm:-mb-8 xl:-mb-10" aria-hidden>
      <div className="h-[27.5rem]">
        <PhoneFrame dark onLight background="#17101D">
          <div className="flex items-center justify-between px-5 pt-3 text-xs text-white/65">
            <span>{j.gate}</span>
            <span className="rounded-full bg-white/10 px-2.5 py-1 font-bold leading-none text-white/85">{j.entry}</span>
          </div>
          <div className="relative mx-auto mt-4 w-[62%] overflow-hidden rounded-2xl bg-white p-3.5">
            <QRCodeSVG value={`${window.location.origin}/`} fgColor={style.deep} className="h-auto w-full" />
            {live && !done && (
              <motion.span
                className="absolute inset-x-0 h-1 bg-[linear-gradient(90deg,transparent,#15867C,transparent)] shadow-[0_0_12px_#15867C]"
                initial={{ top: "6%" }}
                animate={{ top: ["6%", "92%", "6%"] }}
                transition={{ duration: 1.3, ease: "easeInOut" }}
              />
            )}
          </div>
          <div className="mx-3.5 mt-4 rounded-2xl bg-white/[0.07] px-4 py-3.5 text-center">
            {done ? (
              <motion.div
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EASE }}
                className="flex flex-col items-center"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#15867C] text-white">
                  <Check className="h-5 w-5" />
                </span>
                <span className="mt-2 text-[13px] font-bold text-[#6FD3C7]">{j.checkedIn}</span>
                <span className="mt-0.5 font-ruqaa text-xl font-bold leading-snug text-white">{scannedGuest}</span>
                <span className="text-[11px] text-white/55">{occasion.shareTitle}</span>
              </motion.div>
            ) : (
              <p className="py-7 text-[13px] text-white/60">{j.scanning}</p>
            )}
          </div>
        </PhoneFrame>
      </div>

      {/* تنبيه الرمز المكرر */}
      {rsvp !== "declined" && (
        <motion.p
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={done ? { opacity: 1, y: 0 } : undefined}
          transition={{ duration: 0.4, delay: 0.5, ease: EASE }}
          className={cn(
            WINDOW,
            "absolute bottom-12 end-0 hidden max-w-[13rem] items-start gap-2 p-3 text-xs leading-relaxed sm:flex",
          )}
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#B4731B]" />
          <span>
            <b className="block">{j.guests[0]}</b>
            <span className="text-lp-muted">{j.already}</span>
          </span>
        </motion.p>
      )}
    </div>
  );
};

const VISUALS = [DesignVisual, SendVisual, TrackVisual, WelcomeVisual];

const Badge = ({ index, active }: { index: number; active: boolean }) => (
  <span
    className={cn(
      "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors duration-300",
      active ? TONES[index].badge : "bg-lp-heading/[0.07] text-lp-muted",
    )}
  >
    {index + 1}
  </span>
);

// الشاشات العريضة: قائمة الخطوات بجانب لوحة عرض واحدة
const Stepper = ({ demo }: Props) => {
  const reduce = useReducedMotion();
  const { steps } = demo.copy.journey;
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-20% 0px -20% 0px" });
  const [index, setIndex] = useState(0);
  // الانتقال التلقائي يتوقف نهائياً بعد أول ضغطة من الزائر داخل القسم (خطوة أو قالب)،
  // ومؤقتاً ما دام المؤشر فوقه أو التركيز داخله. الحالتان مستقلتان حتى لا تلغي مغادرة إحداهما توقف الأخرى،
  // وإلا تبدّلت اللوحة تحت عنصر عليه التركيز.
  const [auto, setAuto] = useState(true);
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const held = hovered || focusWithin;
  const running = auto && inView && !reduce;
  const Visual = VISUALS[index];

  const select = (next: number) => {
    setAuto(false);
    setIndex(next);
  };
  // السهمان ينقلان من الخطوة التي عليها التركيز (لا من المعروضة، فقد تكون تقدّمت تلقائياً)
  const onKeys = (e: KeyboardEvent<HTMLOListElement>) => {
    const move = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!move) return;
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-step]")];
    const from = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (from < 0) return;
    e.preventDefault();
    const next = (from + move + buttons.length) % buttons.length;
    select(next);
    buttons[next].focus();
  };

  return (
    <div
      ref={ref}
      className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:gap-16"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocusWithin(true)}
      onBlur={(e) => {
        // التركيز ينتقل بين عناصر القسم نفسه: لم يغادره بعد
        if (!e.currentTarget.contains(e.relatedTarget)) setFocusWithin(false);
      }}
      onClickCapture={() => setAuto(false)}
    >
      {/* القائمة تبدأ من أعلى اللوحة، فتوسّع خطوة لا يحرّك ما فوقها، والزر في أسفل العمود بمحاذاة قاعدة اللوحة */}
      <div className="flex flex-col">
        <ol className="flex flex-col gap-2" onKeyDown={onKeys}>
          {steps.map((step, i) => {
            const active = i === index;
            return (
              <li key={step.title}>
                <button
                  type="button"
                  data-step
                  aria-current={active ? "step" : undefined}
                  onClick={() => select(i)}
                  className={cn(
                    "lp-focus relative block w-full overflow-hidden rounded-[1.25rem] px-5 py-4 text-start transition-[background-color,box-shadow] duration-300",
                    active ? "bg-white shadow-soft" : "hover:bg-white/70",
                  )}
                >
                  <span className="flex items-center gap-3.5">
                    <Badge index={i} active={active} />
                    <span
                      className={cn(
                        "font-landing text-[1.375rem] font-bold leading-snug transition-colors duration-300",
                        active ? "text-lp-heading" : "text-lp-ink/55",
                      )}
                    >
                      {step.title}
                    </span>
                  </span>
                  <motion.span
                    className="block overflow-hidden"
                    initial={false}
                    animate={{ height: active ? "auto" : 0, opacity: active ? 1 : 0 }}
                    transition={{ duration: reduce ? 0 : 0.35, ease: EASE }}
                  >
                    <span className="block pb-1 pe-2 ps-[2.875rem] pt-2 text-base leading-[1.85] text-lp-muted">{step.body}</span>
                  </motion.span>
                  {active && running && (
                    <span
                      key={i}
                      aria-hidden
                      onAnimationEnd={() => setIndex((current) => (current + 1) % steps.length)}
                      className={cn("absolute inset-x-0 bottom-0 h-[3px] ltr:origin-left rtl:origin-right", TONES[i].bar)}
                      style={{
                        animation: `lp-progress ${STEP_SECONDS}s linear forwards`,
                        animationPlayState: held ? "paused" : "running",
                      }}
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="mt-auto pt-8">
          <Link to="/register?as=host" className={BTN_SECONDARY}>
            {demo.copy.journey.cta}
          </Link>
        </div>
      </div>

      <div
        className="relative h-[34rem] overflow-hidden rounded-[2rem] transition-colors duration-500"
        style={{ backgroundColor: TONES[index].tint }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={index}
            className="absolute inset-0 flex items-center justify-center p-8 xl:p-10"
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -10 }}
            transition={{ duration: 0.3, ease: EASE }}
          >
            <Visual demo={demo} live={inView} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

// الجوال: كل خطوة بنصها وشاشتها تحتها، وحركة الشاشة تبدأ حين تظهر
const StackedStep = ({ demo, index }: Props & { index: number }) => {
  const ref = useRef<HTMLDivElement>(null);
  const live = useInView(ref, { once: true, margin: "0px 0px -20% 0px" });
  const step = demo.copy.journey.steps[index];
  const Visual = VISUALS[index];
  return (
    <li>
      <div className="flex items-center gap-3.5">
        <Badge index={index} active />
        <h3 className="font-landing text-2xl font-bold text-lp-heading">{step.title}</h3>
      </div>
      <p className="mt-3 text-base leading-[1.85] text-lp-muted">{step.body}</p>
      <div
        ref={ref}
        className="mt-5 flex justify-center overflow-hidden rounded-[1.5rem] p-5 sm:p-8"
        style={{ backgroundColor: TONES[index].tint }}
      >
        <Visual demo={demo} live={live} />
      </div>
    </li>
  );
};

const HowSection = ({ demo }: Props) => {
  const j = demo.copy.journey;
  const wide = useMediaQuery("(min-width: 1024px)");
  return (
    <section id="how" className={SECTION}>
      <div className="lp-container">
        <SectionHeader title={j.title} lede={fillTemplate(j.lede, { name: demo.guestName })} />
        {wide ? (
          <Stepper demo={demo} />
        ) : (
          <>
            <ol className="space-y-14">
              {j.steps.map((step, i) => (
                <StackedStep key={step.title} demo={demo} index={i} />
              ))}
            </ol>
            <Link to="/register?as=host" className={`${BTN_SECONDARY} mt-10 w-full sm:w-auto`}>
              {j.cta}
            </Link>
          </>
        )}
      </div>
    </section>
  );
};

export default HowSection;
