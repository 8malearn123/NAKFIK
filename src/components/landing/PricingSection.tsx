import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { translateContent } from "@/lib/contentTranslations";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";
import { cn } from "@/lib/utils";
import SectionHeader from "./SectionHeader";
import { BTN_GOLD, BTN_SECONDARY, SECTION } from "./ui";

interface Plan {
  id: string;
  name_ar: string;
  name_en: string | null;
  description_ar: string | null;
  description_en: string | null;
  price: number;
  max_events: number | null;
  validity_months: number;
  max_attendees_per_event: number | null;
  max_total_attendees: number | null;
  whatsapp_quota: number | null;
  features: string[];
  display_order: number;
  target_type: string;
}

// باقات تقديرية تظهر ما دامت قاعدة البيانات لم تُرجع باقات (قبل إضافتها أو عند تعذّر الاتصال)،
// وتحل محلها الباقات الفعلية تلقائياً فور وصولها. ميزاتها مترجمة في contentTranslations.
const ESTIMATED_PLANS: Plan[] = [
  {
    id: "estimate-small",
    name_ar: "مناسبة صغيرة",
    name_en: "Small occasion",
    description_ar: "لمناسبة عائلية أو لقاء خاص بعدد محدود من الضيوف",
    description_en: "For a family occasion or a private gathering with a short guest list",
    price: 199,
    max_events: 1,
    validity_months: 3,
    max_attendees_per_event: 100,
    max_total_attendees: null,
    whatsapp_quota: 100,
    features: ["تصميم بطاقة الدعوة", "رابط خاص لكل ضيف", "تأكيد الحضور والمرافقين", "رمز دخول QR"],
    display_order: 1,
    target_type: "organizer",
  },
  {
    id: "estimate-large",
    name_ar: "مناسبة كبيرة",
    name_en: "Large occasion",
    description_ar: "لحفلات الزفاف والمناسبات الكبيرة بكل تفاصيلها",
    description_en: "For weddings and large occasions, with every detail covered",
    price: 499,
    max_events: 1,
    validity_months: 3,
    max_attendees_per_event: 500,
    max_total_attendees: null,
    whatsapp_quota: 500,
    features: ["كل مميزات المناسبة الصغيرة", "تذكير قبل الموعد", "بوابات دخول وخروج", "تصنيف الضيوف VIP", "تقارير الحضور"],
    display_order: 2,
    target_type: "organizer",
  },
  {
    id: "estimate-organizer",
    name_ar: "باقة المنظّم",
    name_en: "Organizer",
    description_ar: "لمن ينظّم مناسبات متكررة طوال العام",
    description_en: "For organizers running occasions all year round",
    price: 1499,
    max_events: 10,
    validity_months: 12,
    max_attendees_per_event: 1000,
    max_total_attendees: null,
    whatsapp_quota: 5000,
    features: ["كل مميزات المناسبة الكبيرة", "فريق عمل بصلاحيات", "قوائم ضيوف محفوظة", "تصدير التقارير", "دعم أولوية"],
    display_order: 3,
    target_type: "organizer",
  },
];

// العدد مع معدوده بقواعد العربية: واحد، مثنى، جمع (3-10)، مفرد منصوب (11-99)، مفرد (المئات فأكثر)
type ArabicNoun = { one: string; two: string; few: string; many: string; hundreds: string };
// صيغة المعدود وحده بعد رقم مكتوب (للأرقام الكبيرة في بطاقة الباقة)
const wordAr = (n: number, noun: ArabicNoun) => {
  const tail = n % 100;
  return tail >= 3 && tail <= 10 ? noun.few : tail >= 11 ? noun.many : noun.hundreds;
};
const countAr = (n: number, noun: ArabicNoun) => {
  if (n === 1) return noun.one;
  if (n === 2) return noun.two;
  return `${n.toLocaleString("en-US")} ${wordAr(n, noun)}`;
};
type EnglishNoun = { one: string; many: string };
const countEn = (n: number, noun: EnglishNoun) => `${n.toLocaleString("en-US")} ${n === 1 ? noun.one : noun.many}`;

const MONTH: ArabicNoun = { one: "شهر واحد", two: "شهرين", few: "أشهر", many: "شهراً", hundreds: "شهر" };
const MESSAGE: ArabicNoun = { one: "رسالة واحدة", two: "رسالتين", few: "رسائل", many: "رسالة", hundreds: "رسالة" };
// المرحلة الأولى دعوات خاصة: "مناسبة" و"ضيف"، وعند فتح الفعاليات العامة: "فعالية" و"مسجل"
const EVENT: ArabicNoun = PUBLIC_EVENTS_ENABLED
  ? { one: "فعالية واحدة", two: "فعاليتين", few: "فعاليات", many: "فعالية", hundreds: "فعالية" }
  : { one: "مناسبة واحدة", two: "مناسبتين", few: "مناسبات", many: "مناسبة", hundreds: "مناسبة" };
const PERSON: ArabicNoun = PUBLIC_EVENTS_ENABLED
  ? { one: "مسجل واحد", two: "مسجلَين", few: "مسجلين", many: "مسجلاً", hundreds: "مسجل" }
  : { one: "ضيف واحد", two: "ضيفين", few: "ضيوف", many: "ضيفاً", hundreds: "ضيف" };
const EVENT_EN: EnglishNoun = PUBLIC_EVENTS_ENABLED ? { one: "event", many: "events" } : { one: "occasion", many: "occasions" };
const PERSON_EN: EnglishNoun = PUBLIC_EVENTS_ENABLED ? { one: "attendee", many: "attendees" } : { one: "guest", many: "guests" };
const MONTH_EN: EnglishNoun = { one: "month", many: "months" };
const MESSAGE_EN: EnglishNoun = { one: "WhatsApp message", many: "WhatsApp messages" };

type Spec = { value: string; label: string };

const PricingSection = () => {
  const { t, lang } = useLanguage();
  const [plans, setPlans] = useState<Plan[]>(ESTIMATED_PLANS);
  const [estimated, setEstimated] = useState(true);
  const [tab, setTab] = useState<"organizer" | "venue_owner">("organizer");
  const isAr = lang === "ar";
  const currency = isAr ? "ر.س" : "SAR";

  useEffect(() => {
    supabase
      .from("subscription_plans")
      .select("*")
      .eq("is_active", true)
      .order("target_type")
      .order("display_order")
      .then(({ data }) => {
        if (!data?.length) return;
        setPlans(
          data.map((p) => ({
            ...p,
            price: Number(p.price ?? p.price_per_event ?? p.price_monthly ?? 0),
            validity_months: p.validity_months || 1,
            display_order: p.display_order ?? 0,
            features: Array.isArray(p.features) ? (p.features as string[]) : [],
          }))
        );
        setEstimated(false);
      });
  }, []);

  const visiblePlans = plans.filter((p) => p.target_type === tab);
  const hasVenuePlans = plans.some((p) => p.target_type === "venue_owner");
  const popularIdx = visiblePlans.length > 1 ? Math.floor(visiblePlans.length / 2) : -1;

  // ما تشمله الباقة بجملة واحدة، وأهم رقمين فيها بخط كبير للمقارنة السريعة
  const describe = (plan: Plan) => {
    const events =
      plan.max_events != null
        ? isAr
          ? countAr(plan.max_events, EVENT)
          : countEn(plan.max_events, EVENT_EN)
        : isAr
          ? `${EVENT.few} غير محدودة`
          : `Unlimited ${EVENT_EN.many}`;
    const months = isAr ? countAr(plan.validity_months, MONTH) : countEn(plan.validity_months, MONTH_EN);
    const summary = isAr ? `${events} صالحة لمدة ${months}` : `${events}, valid for ${months}`;

    const guests = plan.max_attendees_per_event ?? plan.max_total_attendees;
    const perEvent = plan.max_attendees_per_event != null;
    const specs: Spec[] = [
      {
        value: guests != null ? guests.toLocaleString("en-US") : isAr ? "بلا حد" : "No limit",
        label: isAr
          ? `${guests != null ? wordAr(guests, PERSON) : PERSON.few} ${perEvent ? (PUBLIC_EVENTS_ENABLED ? "لكل فعالية" : "لكل مناسبة") : "إجمالاً"}`
          : `${guests === 1 ? PERSON_EN.one : PERSON_EN.many} ${perEvent ? `per ${EVENT_EN.one}` : "in total"}`,
      },
    ];
    if (plan.whatsapp_quota) {
      specs.push({
        value: plan.whatsapp_quota.toLocaleString("en-US"),
        label: isAr ? `${wordAr(plan.whatsapp_quota, MESSAGE)} واتساب` : plan.whatsapp_quota === 1 ? MESSAGE_EN.one : MESSAGE_EN.many,
      });
    }
    return { summary, specs };
  };

  return (
    <section id="pricing" className={SECTION}>
      <div className="lp-container">
        <SectionHeader title={t("pricingSection.title")} lede={t("pricingSection.subtitle")} />

        {hasVenuePlans && (
          <div className="mb-10 flex">
            <div className="inline-flex items-center rounded-full bg-white p-1 shadow-soft" role="group">
              {(["organizer", "venue_owner"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={tab === key}
                  onClick={() => setTab(key)}
                  className={cn(
                    "lp-focus h-11 rounded-full px-5 text-sm font-semibold transition-colors",
                    tab === key ? "bg-[#492C5A] text-white" : "text-lp-muted hover:text-lp-ink",
                  )}
                >
                  {key === "organizer" ? (isAr ? "للمنظّمين" : "For Organizers") : isAr ? "لأصحاب الأماكن" : "For Venues"}
                </button>
              ))}
            </div>
          </div>
        )}

        {visiblePlans.length === 0 ? (
          <p className="py-12 text-center text-lp-muted">{isAr ? "لا توجد باقات متاحة حالياً" : "No plans available"}</p>
        ) : (
          <div className="grid items-stretch gap-5 md:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(17rem,1fr))]">
            {visiblePlans.map((plan, i) => {
              const featured = i === popularIdx;
              const name = (isAr ? plan.name_ar : plan.name_en) || plan.name_ar;
              const desc = isAr ? plan.description_ar : plan.description_en || plan.description_ar;
              const { summary, specs } = describe(plan);
              return (
                <article
                  key={plan.id}
                  className={cn(
                    "relative flex flex-col rounded-[1.5rem] p-7 lg:p-8",
                    featured ? "bg-[#24132F] text-white shadow-soft-lg" : "bg-white text-lp-ink shadow-soft",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className={cn("font-landing text-2xl font-bold leading-tight", !featured && "text-lp-heading")}>{name}</h3>
                    {featured && (
                      <span className="shrink-0 rounded-full bg-[#CC8E3D] px-3 py-1.5 text-xs font-bold leading-none text-[#24132F]">
                        {t("pricingSection.mostPopular")}
                      </span>
                    )}
                  </div>
                  {desc && (
                    <p className={cn("mt-2 min-h-[3.25rem] text-[15px] leading-relaxed", featured ? "text-white/65" : "text-lp-muted")}>{desc}</p>
                  )}

                  <p className="mt-5 flex items-baseline gap-2">
                    <span className="font-landing text-[3.25rem] font-extrabold leading-none tabular-nums">
                      {plan.price === 0 ? (isAr ? "مجاناً" : "Free") : plan.price.toLocaleString("en-US")}
                    </span>
                    {plan.price > 0 && <span className={cn("text-base", featured ? "text-white/60" : "text-lp-muted")}>{currency}</span>}
                  </p>
                  <p className={cn("mt-3 text-sm", featured ? "text-white/70" : "text-lp-muted")}>{summary}</p>

                  <dl className="mt-6 grid grid-cols-2 gap-3">
                    {specs.map((spec) => (
                      <div key={spec.label} className={cn("flex flex-col-reverse rounded-2xl px-4 py-3.5", featured ? "bg-white/[0.08]" : "bg-lp-canvas")}>
                        <dt className={cn("mt-1.5 text-xs leading-snug", featured ? "text-white/60" : "text-lp-muted")}>{spec.label}</dt>
                        <dd className="font-landing text-2xl font-bold leading-none tabular-nums">{spec.value}</dd>
                      </div>
                    ))}
                  </dl>

                  {plan.features.length > 0 && (
                    <ul className={cn("mt-6 flex-1 space-y-3 border-t pt-6 text-[15px]", featured ? "border-white/15" : "border-lp-line")}>
                      {plan.features.map((feature, fi) => (
                        <li key={fi} className={cn("flex items-start gap-2.5", featured ? "text-white/85" : "text-lp-ink/85")}>
                          <Check className={cn("mt-1 h-4 w-4 shrink-0", featured ? "text-[#E2B36B]" : "text-[#006962]")} aria-hidden />
                          <span>{translateContent(feature, lang)}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <Link to="/register" className={cn(featured ? BTN_GOLD : BTN_SECONDARY, "mt-8 w-full")}>
                    {plan.price === 0 ? (isAr ? "ابدأ مجاناً" : "Start free") : isAr ? "اختر هذه الباقة" : "Choose this plan"}
                  </Link>
                </article>
              );
            })}
          </div>
        )}

        {estimated && visiblePlans.length > 0 && (
          <p className="mt-8 text-sm text-lp-muted">
            {isAr ? "الأسعار تقديرية وقد تتغير عند الإطلاق." : "Prices are indicative and may change at launch."}
          </p>
        )}
      </div>
    </section>
  );
};

export default PricingSection;
