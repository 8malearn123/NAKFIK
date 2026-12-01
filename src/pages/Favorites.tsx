import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import EventCard from "@/components/events/EventCard";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import AttendeeNav from "@/components/attendee/AttendeeNav";
import { hasEventEnded } from "@/components/attendee/eventTime";
import { Button } from "@/components/ui/button";
import { Heart } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { getFavoriteEventIds, isEventFavorite, toggleEventFavorite } from "@/lib/favorites";
import { formatDate } from "@/lib/format";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";

interface EventRow {
  id: string;
  title_ar: string;
  start_date: string;
  end_date: string | null;
  venue_name: string | null;
  category: string;
  is_free: boolean;
  cover_image_url: string | null;
  current_attendees_count: number;
  max_attendees: number | null;
  created_at: string | null;
  is_online: boolean;
  organization_id: string;
  organizations?: {
    id: string;
    name: string;
    logo_url: string | null;
    phone: string | null;
    public_email: string | null;
  } | null;
}

// القادمة أولاً من الأقرب، ثم المنتهية من الأحدث
const byRelevance = (now: Date) => (a: EventRow, b: EventRow) => {
  const endedA = hasEventEnded(a, now);
  const endedB = hasEventEnded(b, now);
  if (endedA !== endedB) return endedA ? 1 : -1;
  const diff = new Date(a.start_date).getTime() - new Date(b.start_date).getTime();
  return endedA ? -diff : diff;
};

const Favorites = () => {
  const { t, lang } = useLanguage();
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const [events, setEvents] = useState<EventRow[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const load = useCallback(async () => {
    const ids = getFavoriteEventIds(userId);
    if (ids.length === 0) {
      setEvents([]);
      setStatus("ready");
      return;
    }
    setStatus("loading");
    const { data, error } = await supabase
      .from("events")
      .select("id, title_ar, start_date, end_date, venue_name, category, is_free, cover_image_url, current_attendees_count, max_attendees, created_at, is_online, organization_id, organizations(id, name, logo_url, phone, public_email)")
      .in("id", ids)
      .eq("status", "published");
    if (error) {
      setStatus("error");
      return;
    }
    setEvents(((data ?? []) as unknown as EventRow[]).sort(byRelevance(new Date())));
    setStatus("ready");
  }, [userId]);

  useEffect(() => {
    if (authLoading || !PUBLIC_EVENTS_ENABLED) return;
    load();
  }, [authLoading, load]);

  const removeFavorite = (event: EventRow) => {
    if (isEventFavorite(event.id, userId)) toggleEventFavorite(event.id, userId);
    setEvents((prev) => prev.filter((e) => e.id !== event.id));
    // البطاقة تختفي فور الضغط، فالتراجع يعيدها لمن ضغط بالخطأ
    toast.success(t("pgEventDetail.favoriteRemoved"), {
      action: {
        label: t("common.undo"),
        onClick: () => {
          if (!isEventFavorite(event.id, userId)) toggleEventFavorite(event.id, userId);
          setEvents((prev) => (prev.some((e) => e.id === event.id) ? prev : [...prev, event].sort(byRelevance(new Date()))));
        },
      },
    });
  };

  // المفضلة قائمة فعاليات عامة: مع إيقاف الفعاليات العامة لا صفحة لها، كصفحة /events نفسها
  if (!PUBLIC_EVENTS_ENABLED) {
    return authLoading ? null : <Navigate to={user ? "/my-tickets" : "/"} replace />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-background font-cairo">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-24">
        <div className="space-y-6">
          <AttendeeNav />
          <PageHeader title={t("pgFavorites.title")} description={t("pgFavorites.subtitle")} />

          {status === "loading" ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map(i => <div key={i} className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />)}
            </div>
          ) : status === "error" ? (
            <div className="rounded-2xl bg-card shadow-soft">
              <ErrorState title={t("common.loadErrorTitle")} description={t("common.loadErrorDesc")} onRetry={load} />
            </div>
          ) : events.length > 0 ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((event, i) => (
                <EventCard
                  key={event.id}
                  index={i}
                  favorite={{ active: true, onToggle: () => removeFavorite(event) }}
                  event={{
                    id: event.id,
                    title: event.title_ar,
                    date: formatDate(event.start_date, true, lang),
                    location: event.is_online ? t("pgFavorites.online") : (event.venue_name || t("pgFavorites.unspecified")),
                    category: event.category,
                    price: event.is_free ? t("pgFavorites.free") : t("pgFavorites.paid"),
                    isFree: event.is_free,
                    image: event.cover_image_url || "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=600&h=340&fit=crop",
                    attendees: event.current_attendees_count,
                    maxAttendees: event.max_attendees,
                    createdAt: event.created_at,
                    ended: hasEventEnded(event),
                    organizer: event.organizations ? {
                      id: event.organizations.id,
                      name: event.organizations.name,
                      logo_url: event.organizations.logo_url,
                      phone: event.organizations.phone,
                      email: event.organizations.public_email,
                    } : null,
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-card shadow-soft">
              <EmptyState
                icon={Heart}
                title={t("pgFavorites.empty")}
                description={t("pgFavorites.emptyHint")}
                action={<Button asChild><Link to="/events">{t("pgFavorites.browseEvents")}</Link></Button>}
              />
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Favorites;
