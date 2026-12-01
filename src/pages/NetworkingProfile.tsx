import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { toPng } from "html-to-image";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import AttendeeNav from "@/components/attendee/AttendeeNav";
import TagsField from "@/components/attendee/TagsField";
import { CARD_BIO_MAX, CARD_TAGS_MAX } from "@/components/attendee/cardLimits";
import { patchConnectCard } from "@/components/attendee/connectCard";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { describeError } from "@/lib/errors";
import { formatNumber } from "@/lib/format";
import { normalizePhone } from "@/lib/phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { toast } from "sonner";
import {
  Loader2, Download, Maximize2, Linkedin, Mail, Phone, Globe, Twitter,
  Instagram, Ghost, PauseCircle, QrCode,
} from "lucide-react";

export default function NetworkingProfile() {
  const { user, profile } = useAuth();
  const { t } = useLanguage();
  const userId = user?.id;
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  // البطاقة الموقوفة (من ملفي) لا يفتح رابطها ولا رمزها لأحد
  const [enabled, setEnabled] = useState(true);
  const [whatsappError, setWhatsappError] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const [data, setData] = useState({
    job_title: "",
    company: "",
    bio: "",
    expertise: [] as string[],
    looking_for: [] as string[],
    linkedin_url: "",
    twitter_handle: "",
    snapchat_handle: "",
    instagram_handle: "",
    whatsapp: "",
    email_public: "",
    website_url: "",
    privacy_level: "event_only",
    connect_code: "",
  });

  const load = useCallback(async () => {
    if (!userId) return;
    setStatus("loading");
    const { data: row, error } = await supabase
      .from("networking_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    // فشل التحميل لا يفتح نموذجاً فارغاً: حفظه كان سيمسح بيانات البطاقة
    if (error) {
      setStatus("error");
      return;
    }
    if (row) {
      setData({
        job_title: row.job_title || "",
        company: row.company || "",
        bio: row.bio || "",
        expertise: row.expertise || [],
        looking_for: row.looking_for || [],
        linkedin_url: row.linkedin_url || "",
        twitter_handle: row.twitter_handle || "",
        snapchat_handle: row.snapchat_handle || "",
        instagram_handle: row.instagram_handle || "",
        whatsapp: row.whatsapp || "",
        email_public: row.email_public || "",
        website_url: row.website_url || "",
        privacy_level: row.privacy_level || "event_only",
        connect_code: row.connect_code || "",
      });
      setEnabled(row.networking_enabled !== false);
    }
    setStatus("ready");
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!userId) return;
    if (data.bio.length > CARD_BIO_MAX) {
      toast.error(t("pgNetworking.profile.bioTooLong"));
      return;
    }
    // واتساب اختياري، لكن الرقم المكتوب يجب أن يفتح محادثة: يُحفظ بالصيغة الدولية
    const whatsapp = data.whatsapp.trim() ? normalizePhone(data.whatsapp) : null;
    if (data.whatsapp.trim() && !whatsapp) {
      setWhatsappError(t("pgNetworking.profile.whatsappInvalid"));
      document.getElementById("np-whatsapp")?.focus();
      return;
    }
    setSaving(true);
    const { data: saved, error } = await supabase
      .from("networking_profiles")
      .upsert({
        user_id: userId,
        job_title: data.job_title || null,
        company: data.company || null,
        bio: data.bio || null,
        expertise: data.expertise,
        looking_for: data.looking_for,
        linkedin_url: data.linkedin_url || null,
        twitter_handle: data.twitter_handle || null,
        snapchat_handle: data.snapchat_handle || null,
        instagram_handle: data.instagram_handle || null,
        whatsapp,
        email_public: data.email_public || null,
        website_url: data.website_url || null,
        privacy_level: data.privacy_level,
      }, { onConflict: "user_id" })
      .select("connect_code")
      .maybeSingle();
    setSaving(false);
    if (error) {
      toast.error(describeError(error, t("pgNetworking.profile.saveFailed")));
      return;
    }
    const code = saved?.connect_code || data.connect_code;
    setData((d) => ({ ...d, whatsapp: whatsapp ?? "", connect_code: code }));
    if (code) patchConnectCard(userId, { code });
    toast.success(t("pgNetworking.profile.saveSuccess"));
  };

  // قبل أول حفظ لا يوجد رمز، والبطاقة الموقوفة لا تُفتح: في الحالتين لا رمز ولا رابط
  const cardLive = !!data.connect_code && enabled;
  const connectUrl = `${window.location.origin}/connect/${data.connect_code}`;

  const downloadPng = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      const dataUrl = await toPng(cardRef.current, {
        pixelRatio: 3,
        cacheBust: true,
        backgroundColor: "#492C5A",
        // skip cross-origin images that would taint the canvas
        filter: (node) => {
          if (node instanceof HTMLImageElement) {
            try {
              const u = new URL(node.src, window.location.href);
              return u.origin === window.location.origin || node.src.startsWith("data:");
            } catch { return false; }
          }
          return true;
        },
      });
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `nakfeek-card-${data.connect_code}.png`;
      a.click();
    } catch (e) {
      console.error(e);
      toast.error(t("pgNetworking.profile.imageFailed"));
    } finally {
      setDownloading(false);
    }
  };

  const shell = (children: ReactNode, footer = true) => (
    <div className="flex min-h-screen flex-col bg-background font-cairo">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-24">
        <div className="space-y-6">
          <AttendeeNav />
          <PageHeader title={t("pgNetworking.profile.title")} description={t("pgNetworking.profile.subtitle")} />
          {children}
        </div>
      </main>
      {footer && <Footer />}
    </div>
  );

  if (status === "loading") {
    return shell(
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-[520px] animate-pulse rounded-2xl bg-card shadow-soft" />
        <div className="h-[520px] animate-pulse rounded-2xl bg-card shadow-soft" />
      </div>,
      false,
    );
  }

  if (status === "error") {
    return shell(
      <div className="rounded-2xl bg-card shadow-soft">
        <ErrorState title={t("common.loadErrorTitle")} description={t("common.loadErrorDesc")} onRetry={load} />
      </div>,
    );
  }

  return shell(
    <div className="grid items-start gap-6 lg:grid-cols-2">
      {/* Form */}
      <div className="min-w-0 space-y-6">
        <Panel title={t("pgNetworking.profile.infoTitle")} bodyClassName="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="np-job">{t("pgNetworking.profile.jobTitle")}</Label>
              <Input id="np-job" value={data.job_title} onChange={(e) => setData({ ...data, job_title: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="np-company">{t("pgNetworking.profile.company")}</Label>
              <Input id="np-company" value={data.company} onChange={(e) => setData({ ...data, company: e.target.value })} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="np-bio">{t("pgNetworking.profile.bioLabel")} ({formatNumber(data.bio.length)} {t("pgProfile.completion.of")} {formatNumber(CARD_BIO_MAX)})</Label>
            <Textarea
              id="np-bio"
              value={data.bio}
              maxLength={CARD_BIO_MAX}
              rows={3}
              placeholder={t("pgNetworking.profile.bioPlaceholder")}
              onChange={(e) => setData({ ...data, bio: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t("pgNetworking.profile.expertiseLabel")}</Label>
            <TagsField
              label={t("pgNetworking.profile.expertiseLabel")}
              values={data.expertise}
              onChange={(expertise) => setData((d) => ({ ...d, expertise }))}
              max={CARD_TAGS_MAX}
              placeholder={t("pgNetworking.profile.expertisePlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{t("pgNetworking.profile.lookingForLabel")}</Label>
            <TagsField
              label={t("pgNetworking.profile.lookingForLabel")}
              values={data.looking_for}
              onChange={(looking_for) => setData((d) => ({ ...d, looking_for }))}
              max={CARD_TAGS_MAX}
              placeholder={t("pgNetworking.profile.lookingForPlaceholder")}
            />
          </div>
        </Panel>

        <Panel title={t("pgNetworking.profile.socialsLabel")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input dir="ltr" value={data.linkedin_url} onChange={(e) => setData({ ...data, linkedin_url: e.target.value })} placeholder="LinkedIn URL" aria-label="LinkedIn URL" />
            <Input dir="ltr" value={data.twitter_handle} onChange={(e) => setData({ ...data, twitter_handle: e.target.value })} placeholder={t("pgNetworking.profile.twitterPlaceholder")} aria-label={t("pgNetworking.profile.twitterPlaceholder")} />
            <Input dir="ltr" value={data.snapchat_handle} onChange={(e) => setData({ ...data, snapchat_handle: e.target.value })} placeholder={t("pgNetworking.profile.snapchatPlaceholder")} aria-label={t("pgNetworking.profile.snapchatPlaceholder")} />
            <Input dir="ltr" value={data.instagram_handle} onChange={(e) => setData({ ...data, instagram_handle: e.target.value })} placeholder={t("pgNetworking.profile.instagramPlaceholder")} aria-label={t("pgNetworking.profile.instagramPlaceholder")} />
            <div className="space-y-1.5">
              <Input
                id="np-whatsapp"
                dir="ltr"
                type="tel"
                inputMode="tel"
                value={data.whatsapp}
                onChange={(e) => { setData({ ...data, whatsapp: e.target.value }); setWhatsappError(null); }}
                placeholder={t("pgNetworking.profile.whatsappPlaceholder")}
                aria-label={t("pgNetworking.profile.whatsappPlaceholder")}
                aria-invalid={!!whatsappError}
                aria-describedby={whatsappError ? "np-whatsapp-error" : undefined}
                className={whatsappError ? "border-destructive" : undefined}
              />
              {whatsappError && <p id="np-whatsapp-error" role="alert" className="text-xs leading-[18px] text-destructive">{whatsappError}</p>}
            </div>
            <Input dir="ltr" value={data.email_public} type="email" onChange={(e) => setData({ ...data, email_public: e.target.value })} placeholder={t("pgNetworking.profile.emailPlaceholder")} aria-label={t("pgNetworking.profile.emailPlaceholder")} />
            <Input dir="ltr" className="sm:col-span-2" value={data.website_url} onChange={(e) => setData({ ...data, website_url: e.target.value })} placeholder={t("pgNetworking.profile.websitePlaceholder")} aria-label={t("pgNetworking.profile.websitePlaceholder")} />
          </div>
        </Panel>

        <Panel title={t("pgNetworking.profile.privacyLabel")}>
          <Select value={data.privacy_level} onValueChange={(v) => setData({ ...data, privacy_level: v })}>
            <SelectTrigger aria-label={t("pgNetworking.profile.privacyLabel")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="event_only">{t("pgNetworking.profile.privacyEventOnly")}</SelectItem>
              <SelectItem value="nakfeek_users">{t("pgNetworking.profile.privacyNakfeekUsers")}</SelectItem>
              <SelectItem value="public">{t("pgNetworking.profile.privacyPublic")}</SelectItem>
            </SelectContent>
          </Select>
        </Panel>

        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={saving} className="w-full sm:w-auto">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("pgNetworking.profile.saveButton")}
          </Button>
        </div>
      </div>

      {/* Live card preview */}
      <div className="min-w-0 space-y-6 lg:sticky lg:top-24">
        <div
          ref={cardRef}
          className="relative rounded-3xl overflow-hidden shadow-elegant border-2 border-primary/10 bg-gradient-to-br from-brand-purple via-brand-mauve to-brand-brick text-white p-6"
          style={{ aspectRatio: "3 / 4" }}
        >
          <div className="absolute inset-0 opacity-10 nakfeek-pattern" />
          <div className="relative h-full flex flex-col">
            <div className="flex items-start gap-4 mb-3">
              <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur flex items-center justify-center text-2xl font-bold overflow-hidden border-2 border-white/40">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt="" className="w-full h-full object-cover" />
                ) : (
                  profile?.full_name?.[0] || t("pgNetworking.profile.avatarFallback")
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold font-cairo text-lg leading-tight truncate">{profile?.full_name || "—"}</h3>
                {data.job_title && <p className="text-sm text-white/85 truncate">{data.job_title}</p>}
                {data.company && <p className="text-sm font-semibold text-brand-gold truncate">{data.company}</p>}
              </div>
            </div>

            {data.bio && (
              <p className="text-sm italic text-white/90 mb-3 leading-relaxed">"{data.bio}"</p>
            )}

            {data.expertise.length > 0 && (
              <div className="mb-2">
                <p className="text-[10px] text-brand-gold mb-1.5 font-semibold">{t("pgNetworking.profile.myExpertise")}</p>
                <div className="flex flex-wrap gap-1">
                  {data.expertise.map((tag) => (
                    <span key={tag} className="text-[10px] bg-white/15 backdrop-blur px-2 py-0.5 rounded-full">{tag}</span>
                  ))}
                </div>
              </div>
            )}

            {data.looking_for.length > 0 && (
              <div className="mb-3">
                <p className="text-[10px] text-brand-gold mb-1.5 font-semibold">{t("pgNetworking.profile.lookingFor")}</p>
                <div className="flex flex-wrap gap-1">
                  {data.looking_for.map((lf) => (
                    <span key={lf} className="text-[10px] bg-brand-gold/30 backdrop-blur px-2 py-0.5 rounded-full">{lf}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-center gap-2 flex-wrap mb-3">
              {data.linkedin_url && <Linkedin className="w-4 h-4" />}
              {data.twitter_handle && <Twitter className="w-4 h-4" />}
              {data.instagram_handle && <Instagram className="w-4 h-4" />}
              {data.snapchat_handle && <Ghost className="w-4 h-4" />}
              {data.whatsapp && <Phone className="w-4 h-4" />}
              {data.email_public && <Mail className="w-4 h-4" />}
              {data.website_url && <Globe className="w-4 h-4" />}
            </div>

            <div className="mt-auto flex flex-col items-center">
              {cardLive ? (
                <>
                  <div className="bg-white rounded-2xl p-3 shadow-lg">
                    <QRCodeSVG value={connectUrl} size={130} level="M" fgColor="#492C5A" />
                  </div>
                  <p className="text-[11px] text-white/90 mt-2">{t("pgNetworking.profile.scanToConnect")}</p>
                  <p className="text-[10px] text-white/60 mt-0.5 font-mono" dir="ltr">
                    nakfeek.sa/connect/{data.connect_code.slice(0, 10)}…
                  </p>
                </>
              ) : (
                // مكان الرمز: يظهر بعد أول حفظ، ويختفي ما دامت البطاقة موقوفة
                <div className="flex h-[154px] w-[154px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/40 px-3 text-center">
                  {data.connect_code ? <PauseCircle className="h-6 w-6 text-white/80" /> : <QrCode className="h-6 w-6 text-white/80" />}
                  <p className="text-xs leading-5 text-white/90">
                    {data.connect_code ? t("pgNetworking.profile.pausedShort") : t("pgNetworking.profile.saveToCreate")}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {cardLive ? (
          <div className="space-y-3 rounded-2xl bg-card p-5 shadow-soft">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={downloadPng} disabled={downloading} className="min-w-0 flex-1">
                {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {t("pgNetworking.profile.downloadPng")}
              </Button>
              <Button variant="outline" asChild className="min-w-0 flex-1">
                <Link to={`/connect/${data.connect_code}`} target="_blank">
                  <Maximize2 className="h-4 w-4" /> {t("pgNetworking.profile.fullScreen")}
                </Link>
              </Button>
            </div>

            <div className="rounded-xl bg-muted/50 p-3 text-center">
              <p className="mb-1 text-xs text-muted-foreground">{t("pgNetworking.profile.cardLink")}</p>
              <bdi dir="ltr" className="block break-all text-xs font-medium">{connectUrl}</bdi>
            </div>
          </div>
        ) : data.connect_code ? (
          <div className="flex items-start gap-3 rounded-2xl bg-card p-5 shadow-soft">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
              <PauseCircle className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-[22px]">{t("pgTickets.cardPaused")}</p>
              <p className="text-xs leading-[18px] text-muted-foreground">{t("pgTickets.cardPausedHint")}</p>
              <Button asChild size="sm" variant="outline" className="mt-3 h-10 sm:h-9">
                <Link to="/my/profile">{t("pgTickets.openProfile")}</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-2xl bg-card p-5 shadow-soft">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
              <QrCode className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-[22px]">{t("pgNetworking.profile.saveToCreate")}</p>
              <p className="text-xs leading-[18px] text-muted-foreground">{t("pgNetworking.profile.saveToCreateHint")}</p>
            </div>
          </div>
        )}
      </div>
    </div>,
  );
}
