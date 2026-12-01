import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { toPng } from "html-to-image";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import ErrorState from "@/components/app/ErrorState";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { describeError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { whatsappUrl } from "@/lib/phone";
import { toast } from "sonner";
import {
  Loader2, Linkedin, Phone, Mail, Globe, UserPlus, MessageCircle, CheckCircle2, ImageDown, Pencil,
  Instagram, Ghost, Save, Briefcase, Building2, Sparkles, Target, Share2, Users,
} from "lucide-react";
import BrandLogo from "@/components/brand/BrandLogo";

const LOOKING_FOR_KEYS = ["partnerships", "funding", "career", "jobs", "learning"];

interface CardData {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  job_title: string | null;
  company: string | null;
  bio: string | null;
  expertise: string[] | null;
  looking_for: string[] | null;
  whatsapp: string | null;
  email_public: string | null;
  website_url: string | null;
  linkedin_url: string | null;
  twitter_handle: string | null;
  instagram_handle: string | null;
  snapchat_handle: string | null;
  ring_color: string | null;
  bg_color_from: string | null;
  bg_color_to: string | null;
  tier_label: string | null;
}

interface EventContext {
  id: string;
  title_ar: string;
  cover_image_url: string | null;
  start_date: string;
  venue_name: string | null;
  is_online: boolean;
}

interface SocialLink {
  icon: ComponentType<{ className?: string }>;
  label: string;
  href: string;
  color: string;
}

const XIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M18.244 2H21.5l-7.5 8.57L23 22h-6.844l-5.36-7.01L4.6 22H1.34l8.03-9.17L1 2h7.02l4.85 6.41L18.244 2zm-1.2 18h1.9L7.04 4h-2L17.044 20z"/>
  </svg>
);

// الروابط يكتبها صاحب البطاقة بيده: نكمل البروتوكول الناقص ولا نفتح إلا http و https
const safeUrl = (raw: string | null): string | null => {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
};

function buildVCard(p: CardData) {
  const lines = ["BEGIN:VCARD", "VERSION:3.0"];
  if (p.full_name) lines.push(`FN:${p.full_name}`, `N:${p.full_name};;;;`);
  if (p.job_title) lines.push(`TITLE:${p.job_title}`);
  if (p.company) lines.push(`ORG:${p.company}`);
  if (p.whatsapp) lines.push(`TEL;TYPE=CELL:${p.whatsapp}`);
  if (p.email_public) lines.push(`EMAIL:${p.email_public}`);
  if (p.website_url) lines.push(`URL:${p.website_url}`);
  if (p.linkedin_url) lines.push(`URL;TYPE=LinkedIn:${p.linkedin_url}`);
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

export default function ConnectCard() {
  const { code } = useParams();
  const [searchParams] = useSearchParams();
  const eventId = searchParams.get("event");
  const { user, profile: me } = useAuth();
  const { t, lang, dir } = useLanguage();
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [card, setCard] = useState<CardData | null>(null);
  // سياق الفعالية (من QR بطاقة الفعالية) — يلبس الصفحة هوية الفعالية
  const [eventCtx, setEventCtx] = useState<EventContext | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [generating, setGenerating] = useState(false);
  const captureRef = useRef<HTMLDivElement>(null);

  const userId = user?.id;
  const ownerId = card?.user_id;
  const isOwner = !!userId && userId === ownerId;

  const load = useCallback(async () => {
    if (!code) {
      setStatus("missing");
      return;
    }
    setStatus("loading");
    const { data, error } = await supabase.rpc("get_connect_card", { _code: code });
    // انقطاع الشبكة ليس «بطاقة غير موجودة»
    if (error) {
      setStatus("error");
      return;
    }
    const row = (Array.isArray(data) ? data[0] : data) as CardData | null | undefined;
    if (!row) {
      setStatus("missing");
      return;
    }
    setCard(row);
    setStatus("ready");
  }, [code]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!eventId) { setEventCtx(null); return; }
    supabase
      .from("events")
      .select("id, title_ar, cover_image_url, start_date, venue_name, is_online")
      .eq("id", eventId)
      .maybeSingle()
      .then(({ data }) => setEventCtx(data || null));
  }, [eventId]);

  // من حفظ البطاقة سابقاً يرى «تم الحفظ» بدل زر يحفظها مرة ثانية
  useEffect(() => {
    if (!userId || !ownerId || userId === ownerId) return;
    let stale = false;
    supabase
      .from("networking_connections")
      .select("id")
      .eq("scanner_id", userId)
      .eq("scanned_id", ownerId)
      .limit(1)
      .then(({ data }) => {
        if (!stale && data?.length) setSaveState("saved");
      });
    return () => { stale = true; };
  }, [userId, ownerId]);

  const downloadImage = async () => {
    if (!captureRef.current || generating) return;
    setGenerating(true);
    try {
      const dataUrl = await toPng(captureRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: "#ffffff",
        // الأزرار ليست جزءاً من صورة البطاقة
        filter: (node) => !(node instanceof HTMLElement && node.dataset.noCapture !== undefined),
      });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `${card?.full_name || "contact"}.png`;
      a.click();
      toast.success(t("pgNetworking.card.downloadedCard"));
    } catch (e) {
      console.error(e);
      toast.error(t("pgNetworking.card.imageFailed"));
    } finally {
      setGenerating(false);
    }
  };

  const downloadVCard = () => {
    if (!card) return;
    const blob = new Blob([buildVCard(card)], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${card.full_name || "contact"}.vcf`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t("pgNetworking.card.vcardDownloaded"));
  };

  const saveToNetwork = async () => {
    if (!userId || !ownerId || saveState !== "idle") return;
    setSaveState("saving");
    const { error } = await supabase.from("networking_connections").insert({
      scanner_id: userId,
      scanned_id: ownerId,
    });
    const alreadySaved = !!error && (error.code === "23505" || /duplicate/i.test(error.message));
    if (error && !alreadySaved) {
      setSaveState("idle");
      toast.error(describeError(error, t("pgNetworking.card.saveFailed")));
      return;
    }
    setSaveState("saved");
    toast.success(t("pgNetworking.card.savedToNetwork"));
    if (alreadySaved) return;
    // إشعار صاحب البطاقة لا يعطّل الحفظ إن فشل
    void supabase.from("in_app_notifications").insert({
      user_id: ownerId,
      title: t("pgNetworking.card.newConnection"),
      body: `${me?.full_name || t("pgNetworking.card.someone")} ${t("pgNetworking.card.savedYourInfo")}`,
      link: "/my/connections",
    }).then(() => undefined);
  };

  const sharePage = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: card?.full_name ?? undefined, url });
      } catch {
        // أغلق المستخدم نافذة المشاركة
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("pgNetworking.card.linkCopied"));
    } catch {
      toast.error(t("pgNetworking.card.copyFailed"));
    }
  };

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-background" dir={dir}>
        <ErrorState title={t("common.loadErrorTitle")} description={t("common.loadErrorDesc")} onRetry={load} />
      </div>
    );
  }

  if (status === "missing" || !card) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-background text-center" dir={dir}>
        <p className="text-lg font-bold">{t("pgNetworking.card.notFound")}</p>
        <p className="mt-1 mb-5 max-w-sm text-sm text-muted-foreground">{t("pgNetworking.card.notFoundHint")}</p>
        <Button asChild><Link to="/">{t("pgNetworking.card.backHome")}</Link></Button>
      </div>
    );
  }

  const expertise = card.expertise || [];
  const lookingFor = card.looking_for || [];
  const waUrl = whatsappUrl(card.whatsapp);
  const websiteUrl = safeUrl(card.website_url);
  const linkedinUrl = safeUrl(card.linkedin_url);
  const handle = (value: string) => value.replace(/^@/, "").trim();

  const socials: SocialLink[] = [];
  if (linkedinUrl) socials.push({ icon: Linkedin, label: "LinkedIn", href: linkedinUrl, color: "text-[#0A66C2]" });
  if (card.twitter_handle) socials.push({ icon: XIcon, label: card.twitter_handle, href: `https://x.com/${encodeURIComponent(handle(card.twitter_handle))}`, color: "text-foreground" });
  if (card.instagram_handle) socials.push({ icon: Instagram, label: card.instagram_handle, href: `https://instagram.com/${encodeURIComponent(handle(card.instagram_handle))}`, color: "text-pink-500" });
  if (card.snapchat_handle) socials.push({ icon: Ghost, label: card.snapchat_handle, href: `https://snapchat.com/add/${encodeURIComponent(handle(card.snapchat_handle))}`, color: "text-yellow-500" });
  if (websiteUrl) socials.push({ icon: Globe, label: t("pgNetworking.card.website"), href: websiteUrl, color: "text-primary" });

  // صاحب البطاقة لا يراسل نفسه
  const contactUrl = isOwner ? null : waUrl;
  // العودة إلى البطاقة نفسها بعد تسجيل الدخول
  const loginHref = `/login?return=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`;

  return (
    <div className="min-h-screen bg-gradient-to-b from-muted/30 via-background to-background" dir={dir}>
      {/* Top bar */}
      <header className="border-b bg-background/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <BrandLogo variant="wordmark" alt={t("pgNetworking.card.brand")} className="h-8" />
          </Link>
          <Button variant="ghost" size="sm" className="h-10" onClick={sharePage}>
            <Share2 /> {t("pgNetworking.card.share")}
          </Button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-8 space-y-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        <div ref={captureRef} className="space-y-6 bg-background p-2 rounded-2xl">
        {/* Hero — يلبس هوية الفعالية عند فتح البطاقة من QR فعالية */}
        <Card className="overflow-hidden border-none shadow-lg">
          <div
            className="h-32 sm:h-40 relative"
            style={{
              background: eventCtx?.cover_image_url
                ? `url(${eventCtx.cover_image_url}) center/cover`
                : card.bg_color_from && card.bg_color_to
                ? `linear-gradient(135deg, ${card.bg_color_from}, ${card.bg_color_to})`
                : "linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent)))",
            }}
          >
            {eventCtx && (
              <>
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/10" />
                <div className="absolute bottom-2 inset-x-0 px-4 text-center text-white">
                  <p className="font-bold text-sm leading-snug drop-shadow">{eventCtx.title_ar}</p>
                  <p className="text-[11px] text-white/85 drop-shadow">
                    {formatDate(eventCtx.start_date, true, lang)}
                    {" · "}
                    {eventCtx.is_online ? t("common.online") : eventCtx.venue_name || ""}
                  </p>
                </div>
              </>
            )}
          </div>
          <div className="px-6 pb-6 -mt-16">
            <div className="flex flex-col items-center text-center gap-3">
              <div
                className="w-28 h-28 rounded-2xl border-4 border-background shadow-xl overflow-hidden bg-muted shrink-0"
                style={card.ring_color ? { boxShadow: `0 0 0 3px ${card.ring_color}` } : undefined}
              >
                {card.avatar_url ? (
                  <img src={card.avatar_url} alt={card.full_name ?? ""} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-3xl font-bold text-muted-foreground">
                    {card.full_name?.[0] || "?"}
                  </div>
                )}
              </div>
              <div className="w-full">
                <div className="flex items-center justify-center flex-wrap gap-2 mb-1">
                  <h1 className="text-2xl font-bold">{card.full_name}</h1>
                  {card.tier_label && card.tier_label.toUpperCase() !== "GUEST" && (
                    <Badge variant="secondary" className="text-[10px] uppercase tracking-wider">
                      {card.tier_label}
                    </Badge>
                  )}
                </div>
                {(card.job_title || card.company) && (
                  <p className="text-muted-foreground text-sm flex items-center justify-center flex-wrap gap-1.5">
                    {card.job_title && <><Briefcase className="w-3.5 h-3.5" />{card.job_title}</>}
                    {card.job_title && card.company && <span className="mx-1">·</span>}
                    {card.company && <><Building2 className="w-3.5 h-3.5" />{card.company}</>}
                  </p>
                )}
              </div>
            </div>

            {card.bio && (
              <p className="mt-5 text-foreground/80 leading-relaxed text-sm border-s-2 border-primary ps-3 pe-3 py-2 bg-muted/40 rounded">
                {card.bio}
              </p>
            )}
          </div>
        </Card>

        {/* الأزرار خارج صورة البطاقة التي تُنزَّل */}
        <div data-no-capture className="space-y-3">
          {isOwner ? (
            // صاحب البطاقة يراها كما يراها غيره، وإجراءاته تعديلها ومشاركتها لا حفظها
            <>
              <p className="text-center text-sm text-muted-foreground">{t("pgNetworking.card.ownCard")}</p>
              <div className="grid grid-cols-2 gap-3">
                <Button size="lg" className="w-full px-4" asChild>
                  <Link to="/my/profile"><Pencil /> {t("pgNetworking.card.editMyCard")}</Link>
                </Button>
                <Button size="lg" variant="outline" className="w-full px-4" onClick={sharePage}>
                  <Share2 /> {t("pgNetworking.card.share")}
                </Button>
              </div>
            </>
          ) : !user ? (
            // زائر بلا حساب: الحفظ في جهات اتصال الجوال
            <>
              <Button size="lg" className="w-full" onClick={downloadVCard}>
                <Save /> {t("pgNetworking.card.saveToContacts")}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                <Link to={loginHref} className="font-semibold text-primary underline-offset-4 hover:underline">{t("pgNetworking.card.loginToSave")}</Link>
              </p>
            </>
          ) : saveState === "saved" ? (
            <div className="grid grid-cols-2 gap-3">
              <p role="status" className="flex h-12 items-center justify-center gap-2 rounded-lg bg-[#E8F5EE] px-3 text-base font-semibold text-[#0E7A4F]">
                <CheckCircle2 className="h-5 w-5 flex-none" /> {t("pgNetworking.card.saved")}
              </p>
              <Button size="lg" variant="outline" className="w-full px-4" asChild>
                <Link to="/my/connections"><Users /> {t("pgNetworking.card.viewNetwork")}</Link>
              </Button>
            </div>
          ) : (
            <Button size="lg" className="w-full" onClick={saveToNetwork} disabled={saveState === "saving"}>
              {saveState === "saving" ? <Loader2 className="animate-spin" /> : <UserPlus />}
              {t("pgNetworking.card.saveToNetwork")}
            </Button>
          )}

          <div className={contactUrl ? "grid grid-cols-2 gap-3" : undefined}>
            {contactUrl && (
              <Button size="lg" variant="outline" asChild
                className="w-full px-3 bg-green-50 hover:bg-green-100 text-green-700 border-green-200 dark:bg-green-950/30 dark:text-green-400">
                <a href={contactUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle /> {t("pgNetworking.card.whatsappShort")}
                </a>
              </Button>
            )}
            <Button size="lg" variant="outline" className="w-full px-3" onClick={downloadImage} disabled={generating}>
              {generating ? <Loader2 className="animate-spin" /> : <ImageDown />}
              {generating ? t("pgNetworking.card.generatingImage") : t("pgNetworking.card.downloadImage")}
            </Button>
          </div>
        </div>

        {/* Expertise & Looking for */}
        {(expertise.length > 0 || lookingFor.length > 0) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {expertise.length > 0 && (
              <Card className="p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <h2 className="font-semibold">{t("pgNetworking.card.expertiseTitle")}</h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  {expertise.map((item, i) => (
                    <Badge key={i} variant="secondary" className="rounded-full">{item}</Badge>
                  ))}
                </div>
              </Card>
            )}
            {lookingFor.length > 0 && (
              <Card className="p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Target className="w-4 h-4 text-accent" />
                  <h2 className="font-semibold">{t("pgNetworking.card.lookingForTitle")}</h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  {lookingFor.map((item, i) => (
                    <Badge key={i} variant="outline" className="rounded-full">
                      {LOOKING_FOR_KEYS.includes(item) ? t(`pgNetworking.card.lf.${item}`) : item}
                    </Badge>
                  ))}
                </div>
              </Card>
            )}
          </div>
        )}

        {/* Contact info */}
        {(card.email_public || card.whatsapp) && (
          <Card className="p-5">
            <h2 className="font-semibold mb-3">{t("pgNetworking.card.contactInfoTitle")}</h2>
            <div className="space-y-2">
              {card.email_public && (
                <a href={`mailto:${card.email_public}`}
                  className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted transition-colors">
                  <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center">
                    <Mail className="w-4 h-4 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground">{t("pgNetworking.card.emailLabel")}</p>
                    <p className="text-sm font-medium truncate">{card.email_public}</p>
                  </div>
                </a>
              )}
              {card.whatsapp && (
                <a href={`tel:${card.whatsapp}`}
                  className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted transition-colors">
                  <div className="w-9 h-9 rounded-full bg-green-500/10 flex items-center justify-center">
                    <Phone className="w-4 h-4 text-green-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground">{t("pgNetworking.card.phoneLabel")}</p>
                    <p className="text-sm font-medium truncate text-start" dir="ltr">{card.whatsapp}</p>
                  </div>
                </a>
              )}
            </div>
          </Card>
        )}

        {/* Social links */}
        {socials.length > 0 && (
          <Card className="p-5">
            <h2 className="font-semibold mb-3">{t("pgNetworking.card.socialsTitle")}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {socials.map((s, i) => (
                <a key={i} href={s.href} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-2 p-3 rounded-lg border hover:border-primary hover:bg-muted/40 transition-all">
                  <s.icon className={`w-4 h-4 flex-none ${s.color}`} />
                  <span className="text-xs truncate">{s.label}</span>
                </a>
              ))}
            </div>
          </Card>
        )}
        </div>

        {user && !isOwner && (
          <Button onClick={downloadVCard} variant="ghost" className="w-full">
            <Save /> {t("pgNetworking.card.saveVcard")}
          </Button>
        )}

        <p className="text-xs text-muted-foreground text-center pt-4">
          {t("pgNetworking.card.footerPrefix")} <Link to="/" className="text-brand-gold font-bold">{t("pgNetworking.card.brand")}</Link> {t("pgNetworking.card.footerSuffix")}
        </p>
      </main>
    </div>
  );
}
