import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import Panel from "@/components/app/Panel";
import EventPageShell from "@/components/event-pages/EventPageShell";
import { isMissingFeature, untyped } from "@/components/event-pages/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useEventPage } from "@/hooks/useEventPage";
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";
import { toast } from "sonner";
import {
  ArrowRight, Plus, Trash2, Upload, Pencil, X, IdCard,
  Image as ImageIcon, Palette,
} from "lucide-react";
import DesignStudio from "@/components/design/DesignStudio";
import CustomTemplateDesigner, { DEFAULT_OVERLAY, type NameOverlay } from "@/components/design/CustomTemplateDesigner";
import { TEMPLATES } from "@/components/design/templates";
import FeaturedCardArt, { type FeaturedCardData } from "@/components/FeaturedCardArt";

interface FeaturedCard extends FeaturedCardData {
  id: string;
  event_id: string;
  display_order: number;
  is_active: boolean;
}

// كل صفة لها قالب تصميم مقترح — اختيار الصفة يطبّق القالب مباشرة (مثل أنواع المناسبات في الدعوات)
const ROLE_PRESETS: { label: string; template: string }[] = [
  { label: "متحدث رئيسي", template: "classic-gold" },
  { label: "متحدث", template: "navy-executive" },
  { label: "راعي", template: "midnight-luxe" },
  { label: "ضيف شرف", template: "royal-purple" },
  { label: "مقدم", template: "modern-bold" },
  { label: "منظم", template: "minimal-mono" },
  { label: "أخرى", template: "desert-sand" },
];

const designFromTemplate = (key: string) => {
  const t = TEMPLATES.find((x) => x.key === key) || TEMPLATES[0];
  return {
    template_key: t.key,
    theme_color: t.theme_color,
    accent_color: t.accent_color,
    background_color: t.background_color,
    text_color: t.text_color,
    heading_font: t.heading_font,
    body_font: t.body_font,
    layout_style: t.layout_style,
    ornament_style: t.ornament_style,
  } as any;
};

const EMPTY_FORM = {
  name: "",
  role_label: "متحدث",
  description: "",
  image_url: "",
  is_active: true,
  design: designFromTemplate("navy-executive"),
  use_custom_template: false,
  custom_template_url: "",
  name_overlay: DEFAULT_OVERLAY as NameOverlay,
};

const EventFeaturedCards = () => {
  const { eventId } = useParams<{ eventId: string }>();
  const page = useEventPage(eventId);
  const ownedId = page.event?.id;
  const [cards, setCards] = useState<FeaturedCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [mode, setMode] = useState<null | "nakfeek" | "custom">(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({ ...EMPTY_FORM });
  const formRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // يزيد مع كل فتح للنموذج، فينتقل العرض والتركيز إليه
  const [reveal, setReveal] = useState(0);

  // النموذج أعلى الصفحة والبطاقة قد تكون في آخرها: ننتقل إليه ونضع المؤشر في أول حقل
  useEffect(() => {
    if (!reveal || !showForm) return;
    const frame = requestAnimationFrame(() => {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      formRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
      const first = nameRef.current ?? formRef.current?.querySelector<HTMLElement>("[data-mode-tile]");
      first?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [reveal, showForm, mode]);

  const openNewForm = () => {
    setShowForm(true);
    setReveal((n) => n + 1);
  };

  const resetForm = () => {
    setForm({ ...EMPTY_FORM, design: designFromTemplate("navy-executive") });
    setEditingId(null);
    setMode(null);
    setShowForm(false);
  };

  const load = useCallback(async () => {
    if (!ownedId) return;
    const { data, error } = await untyped("event_featured_cards")
      .select("*")
      .eq("event_id", ownedId)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) {
      describeError(error);
      setLoadError(true);
      setLoading(false);
      return;
    }
    setCards((data ?? []) as unknown as FeaturedCard[]);
    setLoadError(false);
    setLoading(false);
  }, [ownedId]);

  useEffect(() => {
    if (ownedId) load();
  }, [ownedId, load]);

  const handleUpload = async (file: File) => {
    if (!eventId) return;
    setUploading(true);
    const ext = file.name.split(".").pop();
    const path = `featured/${eventId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("event-covers").upload(path, file);
    if (error) {
      toast.error(describeError(error, "تعذّر رفع الصورة. حاول مرة أخرى"));
      setUploading(false);
      return;
    }
    const { data } = supabase.storage.from("event-covers").getPublicUrl(path);
    setForm((f) => ({ ...f, image_url: data.publicUrl }));
    setUploading(false);
  };

  const handleSubmit = async () => {
    if (!eventId) return;
    if (!form.name.trim()) {
      toast.error("اكتب اسم صاحب البطاقة");
      nameRef.current?.focus();
      return;
    }
    setSaving(true);
    const base = {
      event_id: eventId,
      name: form.name.trim(),
      role_label: form.role_label || null,
      description: form.description || null,
      image_url: form.image_url || null,
      is_active: form.is_active,
      display_order: editingId ? cards.find((c) => c.id === editingId)?.display_order || 0 : cards.length,
    };
    const withDesign = {
      ...base,
      design: mode === "nakfeek" ? form.design : null,
      use_custom_template: mode === "custom",
      custom_template_url: mode === "custom" ? form.custom_template_url || null : null,
      name_overlay: mode === "custom" ? form.name_overlay : null,
    };

    const run = (payload: typeof base) =>
      editingId
        ? untyped("event_featured_cards").update(payload as never).eq("id", editingId)
        : untyped("event_featured_cards").insert(payload as never);

    let { error } = await run(withDesign);
    let designSkipped = false;
    if (error && isMissingFeature(error)) {
      // حساب لم تُفعَّل له خيارات التصميم: نحفظ بيانات البطاقة الأساسية وننبّه
      ({ error } = await run(base));
      designSkipped = !error;
    }
    setSaving(false);
    if (error) {
      toast.error(describeError(error, "تعذّر حفظ البطاقة. حاول مرة أخرى"));
      return;
    }
    if (designSkipped) toast.warning("حُفظت البطاقة دون تصميمها. خيارات التصميم غير مفعّلة في حسابك حالياً، تواصل مع الدعم لتفعيلها");
    else toast.success(editingId ? "حُفظت تعديلات البطاقة" : "أُضيفت البطاقة");
    resetForm();
    load();
  };

  const handleEdit = (card: FeaturedCard) => {
    setEditingId(card.id);
    setForm({
      name: card.name,
      role_label: card.role_label || "متحدث",
      description: card.description || "",
      image_url: card.image_url || "",
      is_active: card.is_active,
      design: card.design || designFromTemplate("navy-executive"),
      use_custom_template: !!card.use_custom_template,
      custom_template_url: card.custom_template_url || "",
      name_overlay: (card.name_overlay as NameOverlay) || DEFAULT_OVERLAY,
    });
    setMode(card.use_custom_template ? "custom" : "nakfeek");
    setShowForm(true);
    setReveal((n) => n + 1);
  };

  const handleDelete = async (card: FeaturedCard) => {
    const confirmed = await confirmAction({
      title: `حذف بطاقة «${card.name}»؟`,
      description: "تختفي من بطاقات الفعالية عند الحاضرين، ولا يمكن استرجاعها بعد الحذف.",
      confirmLabel: "حذف البطاقة",
      destructive: true,
    });
    if (!confirmed) return;
    const { error } = await untyped("event_featured_cards").delete().eq("id", card.id);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف البطاقة. حاول مرة أخرى"));
      return;
    }
    toast.success("حُذفت البطاقة");
    setCards((prev) => prev.filter((c) => c.id !== card.id));
    if (editingId === card.id) resetForm();
  };

  const toggleActive = async (card: FeaturedCard) => {
    const { error } = await untyped("event_featured_cards").update({ is_active: !card.is_active } as never).eq("id", card.id);
    if (error) {
      toast.error(describeError(error, "تعذّر تغيير حالة البطاقة. حاول مرة أخرى"));
      return;
    }
    setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, is_active: !c.is_active } : c)));
  };

  const previewCard: FeaturedCardData = {
    name: form.name || "اسم الشخص",
    role_label: form.role_label,
    description: form.description,
    image_url: form.image_url || null,
    design: form.design,
    use_custom_template: false,
    custom_template_url: null,
    name_overlay: null,
  };

  const modeTile = "flex flex-col rounded-xl bg-muted/50 p-5 text-start transition-colors hover:bg-secondary outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <EventPageShell
      page={page}
      eventId={eventId}
      active="featured-cards"
      title="البطاقات الخاصة"
      description="بطاقات المتحدثين والرعاة وضيوف الشرف، تظهر للحاضرين بعد تسجيل دخولهم للفعالية"
      loading={loading}
      error={loadError}
      onRetry={() => {
        setLoading(true);
        setLoadError(false);
        load();
      }}
      skeleton={
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl bg-card shadow-soft" />)}
        </div>
      }
      actions={
        !showForm && (
          <Button onClick={openNewForm}>
            <Plus className="h-4 w-4" /> إضافة بطاقة
          </Button>
        )
      }
    >
      {() => (
        <>
          {showForm && (
            <div ref={formRef} className="scroll-mt-24">
              <Panel
                title={editingId ? "تعديل البطاقة" : "بطاقة جديدة"}
                bodyClassName="space-y-4"
                actions={
                  <Button variant="ghost" size="icon" onClick={resetForm} aria-label="إغلاق النموذج">
                    <X className="h-4 w-4" />
                  </Button>
                }
              >
                {/* اختيار طريقة التصميم — نفس تجربة الدعوات الخاصة */}
                {!mode ? (
                  <div className="space-y-4">
                    <p className="text-sm text-muted-foreground">كيف تريد تجهيز البطاقة؟</p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => {
                          setForm((f) => ({ ...f, use_custom_template: false }));
                          setMode("nakfeek");
                        }}
                        data-mode-tile
                        className={modeTile}
                      >
                        <span className="mb-3 grid h-9 w-9 place-items-center rounded-[10px] bg-secondary text-primary">
                          <Palette className="h-[18px] w-[18px]" />
                        </span>
                        <span className="mb-1 block text-[15px] font-bold leading-6">خيارات نكفيك</span>
                        <span className="block text-[13px] leading-5 text-muted-foreground">
                          اختر من قوالب جاهزة احترافية حسب الصفة (متحدث، راعي، ضيف شرف...)، ألوان وخطوط وإطارات مُعدّة مسبقاً مع تخصيص كامل.
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setForm((f) => ({ ...f, use_custom_template: true }));
                          setMode("custom");
                        }}
                        className={modeTile}
                      >
                        <span className="mb-3 grid h-9 w-9 place-items-center rounded-[10px] bg-secondary text-primary">
                          <ImageIcon className="h-[18px] w-[18px]" />
                        </span>
                        <span className="mb-1 block text-[15px] font-bold leading-6">تصميمي الخاص</span>
                        <span className="block text-[13px] leading-5 text-muted-foreground">
                          ارفع تصميم البطاقة الجاهز، وحدّد موضع الاسم ليُكتب تلقائياً على البطاقة.
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Tabs defaultValue="basic" key={`${mode}-${editingId ?? "new"}`}>
                      <TabsList>
                        <TabsTrigger value="basic">الأساسيات</TabsTrigger>
                        {mode === "nakfeek" ? (
                          <TabsTrigger value="design" className="gap-1.5"><Palette className="h-3.5 w-3.5" /> التصميم</TabsTrigger>
                        ) : (
                          <TabsTrigger value="custom" className="gap-1.5"><ImageIcon className="h-3.5 w-3.5" /> تصميمي</TabsTrigger>
                        )}
                      </TabsList>

                      <TabsContent value="basic" className="mt-4 space-y-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="card-name">الاسم *</Label>
                          <Input
                            ref={nameRef}
                            id="card-name"
                            value={form.name}
                            onChange={(e) => setForm({ ...form, name: e.target.value })}
                            placeholder="مثال: د. محمد العتيبي"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label>التصنيف / الصفة</Label>
                          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                            {ROLE_PRESETS.map((r) => {
                              const t = TEMPLATES.find((x) => x.key === r.template)!;
                              const active = form.role_label === r.label;
                              return (
                                <button
                                  key={r.label}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() =>
                                    setForm((f) => ({
                                      ...f,
                                      role_label: r.label,
                                      // اختيار الصفة يقترح قالباً مناسباً (في وضع خيارات نكفيك فقط)
                                      design: mode === "nakfeek" ? { ...f.design, ...designFromTemplate(r.template) } : f.design,
                                    }))
                                  }
                                  className={`flex flex-col items-center gap-1.5 rounded-xl p-2.5 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                    active ? "bg-secondary font-bold text-primary ring-2 ring-primary" : "bg-muted/50 hover:bg-secondary"
                                  }`}
                                >
                                  <span className="flex h-4 w-8 overflow-hidden rounded">
                                    <span className="w-1/2" style={{ background: t.theme_color }} />
                                    <span className="w-1/2" style={{ background: t.accent_color }} />
                                  </span>
                                  {r.label}
                                </button>
                              );
                            })}
                          </div>
                          {mode === "nakfeek" && (
                            <p className="text-xs text-muted-foreground">
                              اختيار الصفة يطبّق قالباً مقترحاً، تقدر تغيّره بالكامل من تبويب التصميم.
                            </p>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="card-description">الوصف</Label>
                          <Textarea
                            id="card-description"
                            value={form.description}
                            onChange={(e) => setForm({ ...form, description: e.target.value })}
                            placeholder="نبذة قصيرة، خبرات، أو موضوع المداخلة..."
                            rows={3}
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label>الصورة الشخصية</Label>
                          <div className="flex flex-wrap items-center gap-3">
                            {form.image_url ? (
                              <img src={form.image_url} alt="" className="h-20 w-20 rounded-xl object-cover" />
                            ) : (
                              <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-muted/50">
                                <ImageIcon className="h-6 w-6 text-muted-foreground" />
                              </div>
                            )}
                            <Button asChild variant="soft">
                              <label className="cursor-pointer">
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => e.target.files?.[0] && handleUpload(e.target.files[0])}
                                />
                                <Upload className="h-4 w-4" /> {uploading ? "جارٍ الرفع..." : "رفع صورة"}
                              </label>
                            </Button>
                            {form.image_url && (
                              <Button variant="ghost" onClick={() => setForm({ ...form, image_url: "" })}>
                                إزالة
                              </Button>
                            )}
                          </div>
                        </div>
                      </TabsContent>

                      {mode === "nakfeek" && (
                        <TabsContent value="design" className="mt-4">
                          <DesignStudio
                            value={form.design}
                            onChange={(patch) => setForm((f) => ({ ...f, design: { ...f.design, ...patch } }))}
                            previewTitle={form.name || "اسم الشخص"}
                            previewSubtitle={form.role_label || ""}
                            previewBody={form.description || ""}
                            uploadPathPrefix={`featured/${eventId}`}
                            previewNode={<FeaturedCardArt card={previewCard} />}
                          />
                        </TabsContent>
                      )}

                      {mode === "custom" && (
                        <TabsContent value="custom" className="mt-4 space-y-3">
                          <div className="rounded-xl bg-muted/50 p-4">
                            <Label className="text-sm font-bold">تصميمي الخاص</Label>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              ارفع تصميم البطاقة الجاهز وحدّد موضع الاسم، يُطبع على البطاقة تلقائياً.
                            </p>
                          </div>
                          <CustomTemplateDesigner
                            templateUrl={form.custom_template_url || null}
                            overlay={form.name_overlay || DEFAULT_OVERLAY}
                            onTemplateChange={(url) => setForm((f) => ({ ...f, custom_template_url: url || "" }))}
                            onOverlayChange={(o) => setForm((f) => ({ ...f, name_overlay: o }))}
                            uploadPathPrefix={`featured/${eventId}`}
                          />
                        </TabsContent>
                      )}
                    </Tabs>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      <div className="flex items-center gap-2">
                        <Switch
                          id="card-active"
                          checked={form.is_active}
                          onCheckedChange={(v) => setForm({ ...form, is_active: v })}
                        />
                        <Label htmlFor="card-active" className="text-sm">نشطة (تظهر للحاضرين)</Label>
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        <Button onClick={handleSubmit} disabled={saving || uploading}>
                          {saving ? "جارٍ الحفظ..." : editingId ? "تحديث" : "إضافة"}
                        </Button>
                        <Button variant="outline" onClick={resetForm}>إلغاء</Button>
                        {!editingId && (
                          <Button variant="ghost" onClick={() => setMode(null)}><ArrowRight className="h-4 w-4" /> رجوع</Button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </Panel>
            </div>
          )}

          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {cards.length === 0 ? (
              <div className="col-span-full rounded-2xl bg-card shadow-soft">
                <EmptyState
                  icon={IdCard}
                  title="لا توجد بطاقات بعد"
                  description="أضف بطاقة لكل متحدث أو راعٍ أو ضيف شرف تريد إبرازه للحاضرين"
                  action={!showForm ? <Button onClick={openNewForm}><Plus className="h-4 w-4" /> إضافة بطاقة</Button> : undefined}
                />
              </div>
            ) : (
              cards.map((card) => (
                <article key={card.id} className="flex flex-col overflow-hidden rounded-2xl bg-card shadow-soft">
                  <div className={`flex-1 p-4 ${card.is_active ? "" : "opacity-60"}`}>
                    <FeaturedCardArt card={card} />
                  </div>
                  <div className="flex items-center gap-2 border-t border-border px-4 py-3">
                    <Switch checked={card.is_active} onCheckedChange={() => toggleActive(card)} aria-label="نشطة (تظهر للحاضرين)" />
                    <span className="text-xs text-muted-foreground">{card.is_active ? "نشطة" : "متوقفة"}</span>
                    <Button variant="soft" className="ms-auto" onClick={() => handleEdit(card)}>
                      <Pencil className="h-4 w-4" /> تعديل
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive"
                      onClick={() => handleDelete(card)}
                      aria-label={`حذف بطاقة ${card.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </article>
              ))
            )}
          </div>
        </>
      )}
    </EventPageShell>
  );
};

// تبديل الفعالية في الرابط يبدأ الصفحة من جديد، فلا تبقى بيانات فعالية تحت اسم أخرى
const EventFeaturedCardsPage = () => {
  const { eventId } = useParams();
  return <EventFeaturedCards key={eventId} />;
};

export default EventFeaturedCardsPage;
