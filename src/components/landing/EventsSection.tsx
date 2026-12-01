import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import BrandMark from "@/components/BrandMark";
import { cn } from "@/lib/utils";
import SectionHeader from "./SectionHeader";
import { fillTemplate, type InvitationDemo } from "./invitationDemo";
import { BTN_PRIMARY, BTN_SECONDARY, SECTION } from "./ui";

// الفعاليات العامة (تظهر حين تكون مفعّلة في phase.ts): المنصة نفسها لمن ينظّم فعالية مفتوحة،
// مع تذكرة تجريبية باسم الضيف الذي كتبه الزائر.

type Props = { demo: InvitationDemo };

// ثقبا التذكرة عند خط القص، بلون اللوحة خلفها
const Notch = ({ className }: { className: string }) => (
  <span aria-hidden className={cn("absolute h-6 w-6 rounded-full bg-[#F1ECF5]", className)} />
);

const TicketMock = ({ demo }: Props) => {
  const { copy, occasions, guestName } = demo;
  const t = copy.events.ticket;
  const event = occasions.find((o) => o.key === "forum") ?? occasions[0];
  return (
    <div className="relative mx-auto w-full max-w-[30rem] font-app" aria-hidden>
      {/* تذكرة ثانية خلفها توحي برزمة تذاكر */}
      <div className="absolute inset-x-6 -top-3 bottom-6 rounded-[1.5rem] bg-white/60 shadow-soft" />
      <div className="relative flex overflow-hidden rounded-[1.5rem] bg-white shadow-soft-lg">
        <div className="min-w-0 flex-1 p-5 sm:p-6">
          <p className="flex items-center gap-2 text-xs font-semibold text-lp-muted">
            <BrandMark className="h-4 w-4" />
            {t.admit}
          </p>
          <p className="mt-3 text-xl font-bold leading-snug text-lp-ink sm:text-2xl">{event.title}</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-lp-muted">
            {fillTemplate(copy.dates.withTime, { date: event.date, time: event.time })}
            <br />
            {event.venue}
          </p>
          <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-dashed border-lp-heading/15 pt-4 text-[13px]">
            <div>
              <dt className="text-xs text-lp-muted">{t.name}</dt>
              <dd className="mt-0.5 truncate font-bold text-lp-ink">{guestName}</dd>
            </div>
            <div>
              <dt className="text-xs text-lp-muted">{t.type}</dt>
              <dd className="mt-0.5 truncate font-bold text-lp-ink">{t.typeValue}</dd>
            </div>
          </dl>
        </div>
        <div className="relative flex w-[34%] shrink-0 flex-col items-center justify-center gap-2.5 border-s border-dashed border-lp-heading/20 bg-[#24132F] p-4 text-center">
          <Notch className="-top-3 start-0 -translate-x-1/2 rtl:translate-x-1/2" />
          <Notch className="-bottom-3 start-0 -translate-x-1/2 rtl:translate-x-1/2" />
          <span className="rounded-xl bg-white p-2">
            <QRCodeSVG value={`${window.location.origin}/events`} fgColor="#24132F" className="h-auto w-full max-w-[6.5rem]" />
          </span>
          <span className="text-[11px] leading-snug text-white/70">{t.scan}</span>
        </div>
      </div>
    </div>
  );
};

const EventsSection = ({ demo }: Props) => {
  const { events } = demo.copy;
  return (
    <section id="public-events" className={cn(SECTION, "bg-white")}>
      <div className="lp-container grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-16">
        <div>
          <SectionHeader title={events.title} lede={events.lede} className="mb-8 lg:mb-9" />
          <ul className="space-y-5">
            {events.points.map((point) => (
              <li key={point.title} className="flex gap-3.5">
                <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F1ECF5] text-[#492C5A]">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
                </span>
                <span>
                  <span className="block text-lg font-bold text-lp-heading">{point.title}</span>
                  <span className="mt-0.5 block text-[15px] leading-[1.85] text-lp-muted">{point.body}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link to="/events" className={BTN_PRIMARY}>
              {events.browse}
            </Link>
            <Link to="/register?as=organizer" className={BTN_SECONDARY}>
              {events.create}
            </Link>
          </div>
        </div>

        <div className="rounded-[2rem] bg-[#F1ECF5] px-5 py-12 sm:px-10 sm:py-16">
          <TicketMock demo={demo} />
        </div>
      </div>
    </section>
  );
};

export default EventsSection;
