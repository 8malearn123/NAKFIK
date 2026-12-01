import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { CalendarDays, MapPin, Users, Ticket, MessageCircle, Mail, Building2, Heart, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { useLanguage } from "@/contexts/LanguageContext";
import { badgeStyles, getEventBadges } from "@/lib/eventBadges";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";
import { whatsappUrl } from "@/lib/phone";
import { cn } from "@/lib/utils";

interface OrganizerInfo {
  id?: string;
  name: string;
  logo_url: string | null;
  phone: string | null;
  email: string | null;
}

interface EventData {
  id: string;
  title: string;
  date: string;
  location: string;
  category: string;
  price: string;
  isFree: boolean;
  image: string;
  attendees: number;
  maxAttendees?: number | null;
  createdAt?: string | null;
  organizer?: OrganizerInfo | null;
  // فعالية انتهت: تُعرض للاطلاع فقط، بلا دعوة للتسجيل
  ended?: boolean;
}

interface EventCardProps {
  event: EventData;
  index: number;
  // زر القلب يظهر حين يمرر الأب حالة المفضلة (صفحة المفضلة)
  favorite?: { active: boolean; onToggle: () => void };
}

const categoryLabelKeys: Record<string, string> = {
  conference: "pgMarketplace.catConferenceSingle",
  workshop: "pgMarketplace.catWorkshopSingle",
  seminar: "pgMarketplace.catSeminarSingle",
  meetup: "pgMarketplace.catMeetupSingle",
};

// أزرار التواصل مع المنظم: 40px على الجوال
const CONTACT = "flex h-10 w-10 items-center justify-center rounded-full transition-colors sm:h-8 sm:w-8";

const EventCard = ({ event, index, favorite }: EventCardProps) => {
  const { t } = useLanguage();
  const statusBadges = getEventBadges({
    created_at: event.createdAt,
    max_attendees: event.maxAttendees,
    current_attendees_count: event.attendees,
  });
  // صفحة الفعالية تعيد إلى الرئيسية والفعاليات العامة موقوفة، فلا رابط ولا زر حينها
  const href = PUBLIC_EVENTS_ENABLED ? `/events/${event.id}` : null;
  const waLink = event.organizer?.phone
    ? whatsappUrl(event.organizer.phone, `${t("pgMarketplace.waMessagePrefix")} ${event.title}`)
    : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay: index * 0.08 }}
      className="group relative bg-card rounded-2xl overflow-hidden border border-border/50 hover:border-primary/30 hover:shadow-xl transition-all duration-300"
    >
      {/* Image */}
      <div className="relative aspect-video overflow-hidden">
        <img
          src={event.image}
          alt=""
          className={cn("w-full h-full object-cover group-hover:scale-105 transition-transform duration-500", event.ended && "grayscale")}
          loading="lazy"
        />
        <div className="absolute top-3 end-3 flex gap-2">
          <span className="bg-card/90 backdrop-blur-sm text-foreground text-xs font-cairo font-semibold rounded-full px-3 py-1">
            {categoryLabelKeys[event.category] ? t(categoryLabelKeys[event.category]) : event.category}
          </span>
        </div>
        <div className="absolute top-3 start-3 flex flex-col items-start gap-1.5">
          <span className={`text-xs font-cairo font-bold rounded-full px-3 py-1 ${event.isFree ? "bg-teal text-teal-foreground" : "bg-accent text-accent-foreground"}`}>
            {event.price}
          </span>
          {event.ended ? (
            <span className="text-[11px] font-cairo font-bold rounded-full px-2.5 py-0.5 shadow-sm bg-card text-muted-foreground">
              {t("pgTickets.ended")}
            </span>
          ) : statusBadges.map((b) => (
            <span key={b} className={`text-[11px] font-cairo font-bold rounded-full px-2.5 py-0.5 shadow-sm ${badgeStyles[b]}`}>
              {t(`badges.${b}`)}
            </span>
          ))}
        </div>
        {favorite && (
          <button
            type="button"
            onClick={favorite.onToggle}
            aria-pressed={favorite.active}
            aria-label={t(favorite.active ? "pgEventDetail.removeFromFavorites" : "pgEventDetail.addToFavorites")}
            className="absolute bottom-3 end-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-card/90 text-primary shadow-sm backdrop-blur-sm transition-colors hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Heart className={cn("h-5 w-5", favorite.active && "fill-primary")} aria-hidden />
          </button>
        )}
      </div>

      {/* Content */}
      <div className="p-5">
        <h3 className="font-cairo font-bold text-foreground text-lg mb-3 line-clamp-2 group-hover:text-primary transition-colors">
          {href ? (
            // الرابط يغطي البطاقة كلها (الصورة والعنوان)، والأزرار الداخلية ترتفع فوقه بـ z-10
            <Link to={href} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
              {event.title}
            </Link>
          ) : event.title}
        </h3>

        <div className="space-y-2 mb-4">
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <CalendarDays className="w-4 h-4 flex-shrink-0" />
            <span className="font-cairo">{event.date}</span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <MapPin className="w-4 h-4 flex-shrink-0" />
            <span className="font-cairo">{event.location}</span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground text-sm">
            <Users className="w-4 h-4 flex-shrink-0" />
            <span className="font-cairo">{event.attendees} {t("pgMarketplace.registered")}</span>
          </div>
        </div>

        {event.organizer && (
          <div className="relative z-10 flex items-center justify-between gap-2 mb-4 p-2.5 rounded-xl bg-muted/40 border border-border/40 hover:border-primary/40 transition-colors">
            {event.organizer.id ? (
              <Link to={`/o/${event.organizer.id}`} className="flex min-h-10 items-center gap-2 min-w-0 flex-1 group/org sm:min-h-0">
                {event.organizer.logo_url ? (
                  <img src={event.organizer.logo_url} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0 border border-border/50" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-4 h-4 text-primary" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[10px] text-muted-foreground font-cairo leading-none mb-0.5">{t("pgMarketplace.organizer")}</p>
                  <p className="text-xs font-cairo font-semibold text-foreground truncate group-hover/org:text-primary transition-colors">{event.organizer.name}</p>
                </div>
              </Link>
            ) : (
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {event.organizer.logo_url ? (
                  <img src={event.organizer.logo_url} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0 border border-border/50" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-4 h-4 text-primary" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[10px] text-muted-foreground font-cairo leading-none mb-0.5">{t("pgMarketplace.organizer")}</p>
                  <p className="text-xs font-cairo font-semibold text-foreground truncate">{event.organizer.name}</p>
                </div>
              </div>
            )}
            <div className="flex items-center gap-1 flex-shrink-0">
              {waLink && (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("pgMarketplace.ariaWhatsapp")}
                  className={cn(CONTACT, "bg-teal/10 hover:bg-teal hover:text-white text-teal")}
                >
                  <MessageCircle className="w-4 h-4" />
                </a>
              )}
              {event.organizer.email && (
                <a
                  href={`mailto:${event.organizer.email}?subject=${encodeURIComponent(t("pgMarketplace.emailSubjectPrefix") + " " + event.title)}`}
                  aria-label={t("pgMarketplace.ariaEmail")}
                  className={cn(CONTACT, "bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary")}
                >
                  <Mail className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
        )}

        {href && (
          <Button variant={event.ended ? "outline" : "default"} className="relative z-10 h-10 w-full rounded-full sm:h-9" size="sm" asChild>
            <Link to={href}>
              {event.ended ? <ExternalLink className="w-4 h-4" /> : <Ticket className="w-4 h-4" />}
              {event.ended ? t("common.viewEvent") : t("pgMarketplace.registerNow")}
            </Link>
          </Button>
        )}
      </div>
    </motion.div>
  );
};

export default EventCard;
