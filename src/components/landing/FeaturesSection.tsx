import { useRef, useState, type ReactNode } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { CalendarClock, Check, Minus, Plus, Upload } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import { cn } from "@/lib/utils";
import CountUp from "./CountUp";
import SectionHeader from "./SectionHeader";
import { DOOR_PHOTO } from "./photos";
import { DEMO_TALLY, type InvitationDemo } from "./invitationDemo";
import { EASE, SECTION } from "./ui";

// «نكفيك» فعلاً لا اسماً: كل بطاقة همّ من هموم المضيف، ومعها الجزء من المنصة الذي يتولاه
// (الردود، المرافقون، تغيير الموعد، التذكير، البوابة، القوائم).

type Props = { demo: InvitationDemo };
type VisualProps = { demo: InvitationDemo; live: boolean };

const TILE = "relative flex flex-col overflow-hidden rounded-[1.5rem] bg-white p-6 shadow-soft sm:p-7";
const INSET = "rounded-2xl bg-lp-canvas";

type TileProps = {
  title: string;
  body: string;
  // النص بجانب الرسم على الشاشات العريضة بدل أن يكون فوقه
  wide?: boolean;
  className?: string;
  children: (live: boolean) => ReactNode;
};

const Tile = ({ title, body, wide, className, children }: TileProps) => {
  const ref = useRef<HTMLLIElement>(null);
  // الرسوم (الحلقة والعدادات) تبدأ حركتها حين تظهر البطاقة
  const live = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  return (
    <li ref={ref} className={cn(TILE, wide && "sm:flex-row sm:items-center sm:gap-8", className)}>
      <div className={cn(wide && "sm:w-[42%] sm:shrink-0")}>
        <h3 className="font-landing text-[1.375rem] font-bold leading-snug text-lp-heading">{title}</h3>
        <p className="mt-2 text-[15px] leading-[1.85] text-lp-muted">{body}</p>
      </div>
      <div className={cn("mt-auto pt-6", wide && "sm:mt-0 sm:flex-1 sm:pt-0")}>{children(live)}</div>
    </li>
  );
};

// حلقة الردود: مؤكد/بانتظار/اعتذر تُرسم عند ظهورها
const RepliesVisual = ({ demo, live }: VisualProps) => {
  const reduce = useReducedMotion();
  const { copy, rsvp } = demo;
  const j = copy.journey;
  const answered = rsvp !== "pending";
  const parts = [
    { label: j.tally.confirmed, value: DEMO_TALLY.confirmed + (rsvp === "confirmed" ? 1 : 0), color: "#006962" },
    { label: j.tally.waiting, value: DEMO_TALLY.waiting - (answered ? 1 : 0), color: "#CC8E3D" },
    { label: j.tally.declined, value: DEMO_TALLY.declined + (rsvp === "declined" ? 1 : 0), color: "#A03C4A" },
  ];
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const gap = 0.014;
  let start = 0;
  return (
    // على أضيق الجوالات لا تتسع الحلقة وقائمتها جنباً إلى جنب، فتُرصّان رأسياً
    <div className="flex flex-col items-center gap-5 min-[380px]:flex-row min-[380px]:gap-6 sm:gap-8">
      <div className="relative h-32 w-32 shrink-0 sm:h-36 sm:w-36">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="60" cy="60" r="50" fill="none" stroke="#F1EFF4" strokeWidth="11" />
          {parts.map((p, i) => {
            const share = p.value / total;
            const from = start;
            start += share;
            return (
              <motion.circle
                key={p.label}
                cx="60"
                cy="60"
                r="50"
                fill="none"
                stroke={p.color}
                strokeWidth="11"
                strokeLinecap="round"
                initial={reduce ? false : { pathLength: 0, pathOffset: from }}
                animate={live || reduce ? { pathLength: Math.max(share - gap, 0.01), pathOffset: from } : undefined}
                transition={{ duration: 1.1, delay: 0.2 + i * 0.22, ease: EASE }}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center font-app">
          <span className="text-[1.75rem] font-bold leading-none text-lp-ink tabular-nums">
            <CountUp value={total} live={live} />
          </span>
          <span className="mt-1 text-xs text-lp-muted">{copy.covered.ui.invited}</span>
        </div>
      </div>
      <dl className="w-full font-app min-[380px]:w-auto min-[380px]:flex-1">
        {parts.map((p) => (
          <div key={p.label} className="flex items-center justify-between gap-4 border-b border-lp-line py-2.5 last:border-0">
            <dt className="flex items-center gap-2.5 text-sm text-lp-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
              {p.label}
            </dt>
            <dd className="text-lg font-bold text-lp-ink tabular-nums">
              <CountUp value={p.value} live={live} />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

// المرافقون: عدّاد يعمل فعلاً حتى الحد الأقصى
const CompanionsVisual = ({ demo }: VisualProps) => {
  const reduce = useReducedMotion();
  const ui = demo.copy.covered.ui;
  const [count, setCount] = useState(2);
  const initial = [...demo.guestName.trim()][0] ?? "؟";
  const STEP_BUTTON =
    "lp-focus flex h-10 w-10 items-center justify-center rounded-full transition-colors disabled:opacity-40";
  return (
    <div className={cn(INSET, "p-4 font-app")}>
      <p className="text-xs text-lp-muted">{ui.companions}</p>
      {/* الصور الرمزية أصغر على الجوال حتى يتسع الصف لثلاثة مرافقين مع العدّاد، وينزل العدّاد سطراً إن ضاق أكثر */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex -space-x-2 rtl:space-x-reverse" aria-hidden>
          <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full bg-[#492C5A] text-sm font-bold text-white ring-[3px] ring-lp-canvas sm:h-10 sm:w-10 sm:text-base">
            {initial}
          </span>
          {Array.from({ length: count }, (_, i) => (
            <motion.span
              key={i}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#D9CBE3] text-[#492C5A] ring-[3px] ring-lp-canvas sm:h-10 sm:w-10"
              initial={reduce ? false : { scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 320, damping: 20 }}
            >
              <Plus className="h-4 w-4" />
            </motion.span>
          ))}
        </div>
        <div className="flex items-center gap-1.5 rounded-full bg-white p-1 shadow-soft">
          <button
            type="button"
            aria-label={ui.decrease}
            disabled={count === 0}
            onClick={() => setCount((c) => Math.max(0, c - 1))}
            className={cn(STEP_BUTTON, "text-lp-ink hover:bg-lp-canvas")}
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="w-5 text-center text-lg font-bold text-lp-ink tabular-nums" aria-live="polite">
            {count}
          </span>
          <button
            type="button"
            aria-label={ui.increase}
            disabled={count === 3}
            onClick={() => setCount((c) => Math.min(3, c + 1))}
            className={cn(STEP_BUTTON, "bg-[#492C5A] text-white hover:bg-[#3A2249]")}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

// تغيير الموعد: نفس التنبيه الذي يظهر في دعوة كل ضيف
const ScheduleVisual = ({ demo, live }: VisualProps) => {
  const reduce = useReducedMotion();
  const ui = demo.copy.covered.ui;
  return (
    <div className="rounded-2xl border border-[#CC8E3D]/35 bg-[#FBF4E8] p-4 font-app">
      <p className="flex items-center gap-2 text-sm font-bold text-[#8A5A16]">
        <CalendarClock className="h-4 w-4 shrink-0" aria-hidden />
        {ui.changeAlert}
      </p>
      <p className="relative mt-3 w-fit text-xs text-lp-muted">
        {demo.reschedule.from}
        <motion.span
          aria-hidden
          className="absolute inset-x-0 top-1/2 h-px bg-lp-ink/60"
          style={{ originX: demo.lang === "ar" ? 1 : 0 }}
          initial={reduce ? false : { scaleX: 0 }}
          animate={live || reduce ? { scaleX: 1 } : undefined}
          transition={{ duration: 0.5, delay: 0.4, ease: EASE }}
        />
      </p>
      <motion.p
        className="mt-1.5 text-sm font-bold text-lp-ink"
        initial={reduce ? false : { opacity: 0 }}
        animate={live || reduce ? { opacity: 1 } : undefined}
        transition={{ duration: 0.45, delay: 0.85 }}
      >
        {demo.reschedule.to}
      </motion.p>
    </div>
  );
};

// التذكير: إشعار على جوال الضيف، وتوقيته يختاره المضيف
const ReminderVisual = ({ demo }: VisualProps) => {
  const ui = demo.copy.covered.ui;
  return (
    <div className={cn(INSET, "space-y-3 p-4 font-app")}>
      <div className="rounded-2xl bg-white p-3.5 text-lp-ink shadow-soft">
        <p className="flex items-center gap-2 text-[11px] text-lp-muted">
          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#F1ECF5]">
            <BrandMark className="h-3.5 w-3.5" />
          </span>
          {ui.appName}
          <span className="ms-auto">{ui.now}</span>
        </p>
        <p className="mt-1.5 text-[13px] leading-relaxed">{ui.reminder}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {ui.reminderTimes.map((time, i) => (
          <span
            key={time}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold leading-none",
              i === 1 ? "bg-[#492C5A] text-white" : "bg-white text-lp-muted shadow-soft",
            )}
          >
            {time}
          </span>
        ))}
      </div>
    </div>
  );
};

// القوائم المحفوظة وتصنيف الضيوف
const ListsVisual = ({ demo }: VisualProps) => {
  const { copy, guestName } = demo;
  const ui = copy.covered.ui;
  const guests = copy.journey.guests;
  const tierCls = {
    vvip: "bg-[#CC8E3D]/15 text-[#8A5A16]",
    vip: "bg-[#F1ECF5] text-[#492C5A]",
    regular: "bg-white text-lp-muted",
  };
  const rows: { name: string; tier: keyof typeof tierCls }[] = [
    { name: guestName, tier: "vvip" },
    { name: guests[0], tier: "vip" },
    { name: guests[1], tier: "regular" },
  ];
  return (
    <div className="grid gap-3 font-app sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <ul className={cn(INSET, "divide-y divide-lp-line px-4")}>
        {rows.map((row) => (
          <li key={row.tier} className="flex items-center justify-between gap-3 py-3 text-sm">
            <span className="truncate font-semibold text-lp-ink">{row.name}</span>
            <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold leading-none", tierCls[row.tier])}>
              {ui.tiers[row.tier]}
            </span>
          </li>
        ))}
      </ul>
      <div className={cn(INSET, "flex flex-col p-4")}>
        <p className="text-xs text-lp-muted">{ui.savedLists}</p>
        {ui.lists.map((list) => (
          <p key={list.name} className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="font-semibold text-lp-ink">{list.name}</span>
            <span className="text-xs text-lp-muted">{list.count}</span>
          </p>
        ))}
        <span className="mt-auto pt-4">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#492C5A] shadow-soft">
            <Upload className="h-3.5 w-3.5" aria-hidden />
            {ui.importCsv}
          </span>
        </span>
      </div>
    </div>
  );
};

// البوابة: صورة حقيقية لمدخل، وفوقها لحظة تسجيل دخول الضيف
const DoorTile = ({ demo, title, body, className }: Props & { title: string; body: string; className?: string }) => {
  const { copy, guestName, rsvp } = demo;
  const j = copy.journey;
  // من اعتذر لا يُسجَّل دخوله — يظهر بدلاً منه ضيف آخر مؤكد
  const guest = rsvp === "declined" ? j.guests[0] : guestName;
  return (
    <li className={cn("relative flex min-h-[26rem] flex-col justify-end overflow-hidden rounded-[1.5rem] bg-[#24132F] p-6 sm:p-7", className)}>
      <img src={DOOR_PHOTO} alt={copy.covered.ui.doorAlt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#24132F] via-[#24132F]/55 via-45% to-[#24132F]/5" />
      <div className="absolute inset-x-4 top-4 flex items-center gap-3 rounded-2xl bg-white/95 p-3 font-app shadow-soft-lg backdrop-blur sm:inset-x-5 sm:top-5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#006962] text-white">
          <Check className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-lp-ink">{guest}</span>
          <span className="block truncate text-xs text-[#006962]">{j.checkedIn}</span>
        </span>
        <span className="shrink-0 text-xs text-lp-muted">{j.scannedAt}</span>
      </div>
      <div className="relative">
        <h3 className="font-landing text-[1.375rem] font-bold leading-snug text-white">{title}</h3>
        <p className="mt-2 text-[15px] leading-[1.85] text-white/75">{body}</p>
      </div>
    </li>
  );
};

const FeaturesSection = ({ demo }: Props) => {
  const { title, subtitle, items } = demo.copy.covered;
  const [replies, companions, schedule, reminders, door, lists] = items;

  return (
    <section id="features" className={SECTION}>
      <div className="lp-container">
        <SectionHeader title={title} lede={subtitle} />

        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-6 lg:gap-5">
          <Tile title={replies.title} body={replies.body} wide className="md:col-span-2 lg:col-span-4">
            {(live) => <RepliesVisual demo={demo} live={live} />}
          </Tile>
          <DoorTile demo={demo} title={door.title} body={door.body} className="md:row-span-2 lg:col-span-2" />
          <Tile title={companions.title} body={companions.body} className="lg:col-span-2">
            {(live) => <CompanionsVisual demo={demo} live={live} />}
          </Tile>
          <Tile title={schedule.title} body={schedule.body} className="lg:col-span-2">
            {(live) => <ScheduleVisual demo={demo} live={live} />}
          </Tile>
          <Tile title={reminders.title} body={reminders.body} className="lg:col-span-3">
            {(live) => <ReminderVisual demo={demo} live={live} />}
          </Tile>
          <Tile title={lists.title} body={lists.body} className="lg:col-span-3">
            {(live) => <ListsVisual demo={demo} live={live} />}
          </Tile>
        </ul>
      </div>
    </section>
  );
};

export default FeaturesSection;
