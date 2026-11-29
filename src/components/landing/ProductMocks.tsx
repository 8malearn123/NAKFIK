import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CheckCheck, Lock } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import { cn } from "@/lib/utils";
import CountUp from "./CountUp";
import { DEMO_TALLY, inviteLink, inviteMessage, type InvitationDemo } from "./invitationDemo";
import type { MessageStage } from "./useMessageStage";

// نماذج من شاشات المنصة تتكرر في أقسام الصفحة الرئيسية: محادثة واتساب، لوحة الردود، وإطار جوال الضيف.
// كلها تقرأ حالة الدعوة التجريبية نفسها (اسم الضيف، المناسبة، الرد)، وتُعرض بخط الشاشات الداخلية.

const EASE = [0.22, 1, 0.36, 1] as const;

export type GuestStatus = "confirmed" | "opened" | "sent" | "declined";

const STATUS_STYLE: Record<GuestStatus, string> = {
  confirmed: "bg-[#006962]/10 text-[#006962]",
  opened: "bg-[#CC8E3D]/15 text-[#8A5A16]",
  sent: "bg-[#F1EFF4] text-lp-muted",
  declined: "bg-[#A03C4A]/10 text-[#A03C4A]",
};

export const StatusPill = ({ status, label }: { status: GuestStatus; label: string }) => (
  <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold leading-none", STATUS_STYLE[status])}>{label}</span>
);

type ChatProps = { demo: InvitationDemo; stage: MessageStage; className?: string };

// محادثة واتساب من جوال المضيف: الرسالة الجاهزة باسم الضيف ورابطه الخاص
export const ChatCard = ({ demo, stage, className }: ChatProps) => {
  const reduce = useReducedMotion();
  const { copy, guestName } = demo;
  const initial = [...guestName.trim()][0] ?? "";
  return (
    <div className={cn("overflow-hidden rounded-[1.25rem] bg-[#EFEAE2] font-app text-[#111B21]", className)}>
      <div className="flex items-center gap-2.5 bg-white px-3.5 py-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#DFE5E7] text-sm font-bold text-[#54656F]">
          {initial}
        </span>
        <span className="min-w-0 truncate text-sm font-semibold">{guestName}</span>
      </div>
      <div className="flex min-h-[11rem] flex-col justify-end p-3">
        {stage === "typing" ? (
          <div className="ms-auto flex w-fit items-center gap-1 rounded-xl rounded-se-none bg-[#D9FDD3] px-3.5 py-3 shadow-sm">
            {[0, 1, 2].map((dot) => (
              <motion.span
                key={dot}
                className="h-1.5 w-1.5 rounded-full bg-[#667781]"
                animate={{ opacity: [0.3, 1, 0.3], y: [0, -2, 0] }}
                transition={{ duration: 0.9, delay: dot * 0.15, repeat: Infinity }}
              />
            ))}
          </div>
        ) : (
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.4, ease: EASE }}
            className="ms-auto max-w-[94%] rounded-xl rounded-se-none bg-[#D9FDD3] px-3 pb-1.5 pt-2 text-[13px] leading-[1.75] shadow-sm"
          >
            <p className="whitespace-pre-line">{inviteMessage(demo)}</p>
            <p className="mt-1.5">
              {copy.journey.linkLabel}:{" "}
              <span dir="ltr" className="text-[#027EB5] underline">
                {inviteLink()}
              </span>
            </p>
            <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-[#667781]">
              {copy.journey.sentAt}
              <CheckCheck
                className={cn("h-3.5 w-3.5 transition-colors duration-500", stage === "read" ? "text-[#53BDEB]" : "text-[#8696A0]")}
                aria-hidden
              />
            </p>
          </motion.div>
        )}
      </div>
    </div>
  );
};

type RepliesProps = { demo: InvitationDemo; live?: boolean; className?: string };

// لوحة الردود كما يراها المضيف: الأعداد الثلاثة وحالة كل ضيف، وصف الضيف التجريبي يتبع رده
export const RepliesPanel = ({ demo, live = true, className }: RepliesProps) => {
  const reduce = useReducedMotion();
  const { copy, rsvp, guestName, occasion } = demo;
  const j = copy.journey;
  const answered = rsvp !== "pending";
  const tally = [
    { label: j.tally.confirmed, value: DEMO_TALLY.confirmed + (rsvp === "confirmed" ? 1 : 0), dot: "bg-[#006962]" },
    { label: j.tally.waiting, value: DEMO_TALLY.waiting - (answered ? 1 : 0), dot: "bg-[#CC8E3D]" },
    { label: j.tally.declined, value: DEMO_TALLY.declined + (rsvp === "declined" ? 1 : 0), dot: "bg-[#A03C4A]" },
  ];
  const total = tally.reduce((sum, t) => sum + t.value, 0);
  const mine: GuestStatus = rsvp === "confirmed" ? "confirmed" : rsvp === "declined" ? "declined" : "opened";
  const rows: { name: string; status: GuestStatus; extra?: string; mine?: boolean }[] = [
    { name: guestName, status: mine, mine: true },
    { name: j.guests[0], status: "confirmed", extra: j.twoCompanions },
    { name: j.guests[1], status: "sent" },
    { name: j.guests[2], status: "declined" },
  ];

  return (
    <div className={cn("rounded-[1.25rem] bg-white p-4 font-app text-lp-ink", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="flex shrink-0 items-center gap-2 text-[13px] font-bold">
          <BrandMark className="h-4 w-4" />
          {copy.hero.repliesTitle}
        </p>
        <span className="min-w-0 truncate rounded-full bg-[#F1ECF5] px-2.5 py-1 text-[11px] font-semibold text-[#492C5A]">
          {occasion.shareTitle}
        </span>
      </div>

      <dl className="mt-3.5 grid grid-cols-3 gap-2">
        {tally.map((t) => (
          <div key={t.label} className="flex flex-col-reverse rounded-xl bg-lp-canvas px-3 py-2.5">
            <dt className="mt-1.5 flex items-center gap-1.5 text-[11px] text-lp-muted">
              <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} />
              {t.label}
            </dt>
            <dd className="text-[1.375rem] font-bold leading-none tabular-nums">
              <CountUp value={t.value} live={live} />
            </dd>
          </div>
        ))}
      </dl>

      {/* شريط نسب الردود */}
      <div className="mt-2.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {tally.map((t) => (
          <motion.span
            key={t.label}
            className={cn("h-full rounded-full", t.dot)}
            initial={false}
            animate={{ flexGrow: t.value / total }}
            transition={{ duration: reduce ? 0 : 0.6, ease: EASE }}
            style={{ flexBasis: 0 }}
          />
        ))}
      </div>

      <ul className="mt-2 divide-y divide-lp-line">
        {rows.map((row) => (
          <li key={row.mine ? "mine" : row.name} className="relative flex items-center justify-between gap-2 py-2.5 text-[13px]">
            {/* ومضة على صف الضيف لحظة وصول رده */}
            {row.mine && answered && !reduce && (
              <motion.span
                key={rsvp}
                aria-hidden
                className="absolute -inset-x-2 inset-y-0 rounded-lg bg-[#CC8E3D]/20"
                initial={{ opacity: 1 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 1.6, delay: 0.3 }}
              />
            )}
            <span className="relative min-w-0 truncate font-semibold">{row.name}</span>
            <span className="relative flex shrink-0 items-center gap-1.5">
              {row.extra && <span className="text-[11px] text-lp-muted">{row.extra}</span>}
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={row.status}
                  className="flex"
                  initial={reduce ? false : { opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? undefined : { opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.2 }}
                >
                  <StatusPill status={row.status} label={j.status[row.status]} />
                </motion.span>
              </AnimatePresence>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

// شريط حالة الجوال
const StatusBar = ({ dark }: { dark?: boolean }) => (
  <div
    dir="ltr"
    className={cn("flex h-9 shrink-0 items-end justify-between px-6 pb-1 text-[11px] font-semibold", dark ? "text-white" : "text-[#111B21]")}
    aria-hidden
  >
    <span>9:41</span>
    <span className="flex items-end gap-[3px]">
      {[5, 7, 9].map((h) => (
        <span key={h} className="w-[3px] rounded-full bg-current" style={{ height: h }} />
      ))}
      <span className="ms-1 h-[10px] w-[19px] rounded-[3px] border border-current p-px">
        <span className="block h-full w-3/4 rounded-[1.5px] bg-current" />
      </span>
    </span>
  </div>
);

type PhoneProps = {
  children: ReactNode;
  // خلفية الشاشة
  background?: string;
  dark?: boolean;
  // شريط عنوان المتصفح: الدعوة رابط يُفتح في المتصفح، لا تطبيق
  url?: boolean;
  // ظل أخف حين يوضع الجوال فوق لوحة فاتحة
  onLight?: boolean;
  className?: string;
};

// إطار جوال بعرض ثابت تقريباً، ومحتواه شاشة من المنصة
export const PhoneFrame = ({ children, background = "#fff", dark, url, onLight, className }: PhoneProps) => (
  <div className={cn("relative w-[15.5rem] shrink-0 min-[360px]:w-[16.5rem] sm:w-[17.5rem]", className)}>
    <div
      className={cn(
        "rounded-[2.9rem] bg-[#120C17] p-[0.55rem]",
        onLight
          ? "shadow-[0_30px_60px_-24px_rgb(36_19_47/0.5)]"
          : "shadow-[0_0_0_1px_rgb(255_255_255/0.14),0_36px_70px_-22px_rgb(0_0_0/0.75)]",
      )}
    >
      <div className="relative flex aspect-[9/18.4] flex-col overflow-hidden rounded-[2.4rem] font-app" style={{ background }}>
        <span aria-hidden className="absolute left-1/2 top-2 z-20 h-[1.35rem] w-[5.25rem] -translate-x-1/2 rounded-full bg-[#120C17]" />
        <StatusBar dark={dark} />
        {url && (
          <p
            dir="ltr"
            aria-hidden
            className={cn(
              "mx-3.5 mt-1 flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-full text-[11px]",
              dark ? "bg-white/10 text-white/70" : "bg-black/[0.06] text-black/60",
            )}
          >
            <Lock className="h-3 w-3" />
            {inviteLink()}
          </p>
        )}
        {children}
        <span aria-hidden className={cn("absolute bottom-1.5 left-1/2 h-1 w-24 -translate-x-1/2 rounded-full", dark ? "bg-white/40" : "bg-black/25")} />
      </div>
    </div>
  </div>
);
