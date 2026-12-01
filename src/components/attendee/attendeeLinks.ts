import { Bell, Heart, IdCard, Ticket, User, Users, type LucideIcon } from "lucide-react";
import { PUBLIC_EVENTS_ENABLED } from "@/lib/phase";

// صفحات حساب الحاضر. مصدر واحد للتسمية والترتيب يشترك فيه شريط الحساب
// وقائمة الصورة الرمزية وقائمة الجوال، فلا تحمل الوجهة الواحدة اسمين.

export interface AttendeeLink {
  key: "tickets" | "cards" | "connections" | "notifications" | "favorites" | "profile";
  to: string;
  // مفتاح النص في القاموس
  label: string;
  icon: LucideIcon;
  isActive: (pathname: string) => boolean;
}

const startsWith = (prefix: string) => (pathname: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

const ALL_LINKS: AttendeeLink[] = [
  { key: "tickets", to: "/my-tickets", label: "navbar.myTickets", icon: Ticket, isActive: startsWith("/my-tickets") },
  { key: "cards", to: "/my/cards", label: "navbar.myCards", icon: IdCard, isActive: startsWith("/my/cards") },
  { key: "connections", to: "/my/connections", label: "navbar.myNetwork", icon: Users, isActive: startsWith("/my/connections") },
  { key: "notifications", to: "/my/notifications", label: "navbar.notifications", icon: Bell, isActive: startsWith("/my/notifications") },
  { key: "favorites", to: "/favorites", label: "navbar.favorites", icon: Heart, isActive: startsWith("/favorites") },
  // يشمل محرر بطاقة التواصل /my/profile/networking
  { key: "profile", to: "/my/profile", label: "navbar.myProfile", icon: User, isActive: startsWith("/my/profile") },
];

// المفضلة قائمة فعاليات عامة، فتختفي مع إيقاف الفعاليات العامة
export const ATTENDEE_LINKS: AttendeeLink[] = ALL_LINKS.filter((link) => link.key !== "favorites" || PUBLIC_EVENTS_ENABLED);
