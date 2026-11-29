import type { CSSProperties, ReactNode } from "react";
import { motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import { OrnamentBorder } from "@/components/design/Ornaments";
import { cn } from "@/lib/utils";
import type { InvitationDemo, Occasion, OccasionStyle } from "./invitationDemo";

// بطاقة الدعوة كما تخرج من قوالب المنصة (الألوان والخطوط والزخرفة من القالب الافتراضي لكل مناسبة)،
// ووجهها الآخر: رمز الدخول. المقاسات داخل البطاقة بوحدة cqw لتتناسب مع عرضها في أي مكان تُعرض فيه.

const CARD_SHADOW =
  "0 1px 2px rgb(36 19 47 / 0.14), 0 12px 24px -10px rgb(36 19 47 / 0.35), 0 32px 56px -28px rgb(36 19 47 / 0.5)";

const surface = (s: OccasionStyle, flat?: boolean): CSSProperties => ({
  background: `linear-gradient(160deg, ${s.theme}, ${s.deep})`,
  boxShadow: flat ? undefined : CARD_SHADOW,
  containerType: "inline-size",
});

const CARD_SHAPE = "relative aspect-[3/4] w-full overflow-hidden rounded-[5.9%/4.4%] text-white";

// الإطار المزدوج نفسه في تخطيط "framed" بقوالب الدعوات
const Frame = ({ accent }: { accent: string }) => (
  <>
    <div className="pointer-events-none absolute inset-[3.5cqw] rounded-[3cqw] border" style={{ borderColor: `${accent}aa` }} />
    <div className="pointer-events-none absolute inset-[5.6cqw] rounded-[2.2cqw] border" style={{ borderColor: `${accent}55` }} />
  </>
);

// حجم خط الاسم يصغر مع الأسماء الطويلة حتى يبقى على سطر واحد — والحروف اللاتينية أعرض من العربية
const nameSize = (name: string) => {
  const length = [...name].length;
  const steps = /[A-Za-z]/.test(name) ? [9, 7.4, 5.8, 4] : [10, 10, 8.4, 7];
  return `${steps[length > 20 ? 3 : length > 14 ? 2 : length > 10 ? 1 : 0]}cqw`;
};

type NameProps = {
  name: string;
  accent: string;
  // يُكتب الاسم بحركة حبر من بداية السطر (مرة واحدة عند ظهور البطاقة)
  writeIn?: { rtl: boolean; delay: number };
};

// اسم الضيف بخط الرقعة فوق السطر المنقّط، كما يُكتب على بطاقات الدعوة
export const CardName = ({ name, accent, writeIn }: NameProps) => (
  <p className="relative px-[7cqw] pb-[1cqw]">
    <motion.span
      className="block whitespace-nowrap font-ruqaa font-bold leading-[1.55]"
      style={{ fontSize: nameSize(name), color: accent }}
      initial={writeIn ? { clipPath: writeIn.rtl ? "inset(0% 0% 0% 100%)" : "inset(0% 100% 0% 0%)" } : false}
      animate={{ clipPath: "inset(0% 0% 0% 0%)" }}
      transition={{ delay: writeIn?.delay ?? 0, duration: 1.3, ease: [0.65, 0, 0.35, 1] }}
    >
      {name}
    </motion.span>
    <span aria-hidden className="absolute inset-x-[2cqw] bottom-0 border-b-2 border-dotted opacity-60" style={{ borderColor: accent }} />
  </p>
);

type CardProps = {
  occasion: Occasion;
  style: OccasionStyle;
  name: ReactNode;
  // بلا ظل: حين تُعرض البطاقة داخل إطار له ظله
  flat?: boolean;
  className?: string;
};

export const InvitationCard = ({ occasion, style, name, flat, className }: CardProps) => (
  <div className={cn(CARD_SHAPE, className)} style={surface(style, flat)}>
    <OrnamentBorder style={style.ornament} color={style.accent} />
    <Frame accent={style.accent} />
    <div className="relative z-10 flex h-full flex-col items-center justify-center px-[11cqw] text-center font-cairo">
      <p className="text-[3.9cqw] leading-relaxed" style={{ color: style.accent }}>{occasion.lead}</p>
      <div className="my-[1.6cqw] w-full">{name}</div>
      <p className="text-[3.9cqw] leading-relaxed text-white/80">{occasion.connector}</p>
      <p className="mt-[1cqw] text-[9cqw] font-bold leading-snug" style={{ fontFamily: style.headingFont }}>
        {occasion.title}
      </p>
      <span className="my-[4.5cqw] h-px w-[16cqw]" style={{ background: style.accent }} />
      <p className="text-[3.9cqw] leading-relaxed text-white/85">{occasion.message}</p>
      <div className="mt-[4.5cqw] text-[3.5cqw] leading-[1.8] text-white/70">
        <p>{occasion.date}</p>
        <p>{occasion.time}</p>
        <p>{occasion.venue}</p>
      </div>
    </div>
  </div>
);

// وجه رمز الدخول — overlay يُرسم فوق مربع الرمز نفسه (خط المسح وعلامة الدخول)
export const EntryCard = ({ demo, overlay, flat }: { demo: InvitationDemo; overlay?: ReactNode; flat?: boolean }) => {
  const { style, copy, guestName, occasion } = demo;
  return (
    <div className={CARD_SHAPE} style={surface(style, flat)}>
      <Frame accent={style.accent} />
      <div className="relative z-10 flex h-full flex-col items-center justify-center px-[11cqw] text-center font-cairo">
        <p className="text-[3.9cqw]" style={{ color: style.accent }}>{copy.hero.entryCode}</p>
        <div className="relative mt-[3.5cqw] overflow-hidden rounded-[4cqw] bg-white p-[3.5cqw]">
          <QRCodeSVG value={`${window.location.origin}/`} fgColor={style.deep} style={{ width: "38cqw", height: "38cqw" }} />
          {overlay}
        </div>
        <p className="mt-[5cqw] whitespace-nowrap font-ruqaa font-bold leading-tight" style={{ fontSize: nameSize(guestName) }}>
          {guestName}
        </p>
        <p className="mt-[2cqw] text-[3.6cqw] text-white/75">{occasion.shareTitle}</p>
        <p className="mt-[6cqw] text-[3.5cqw] text-white/65">{copy.hero.showAtDoor}</p>
      </div>
    </div>
  );
};
