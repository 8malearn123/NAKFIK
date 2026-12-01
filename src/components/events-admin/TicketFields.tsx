import { useState } from "react";
import { toast } from "sonner";
import { FileText, Loader2, Lock, Upload, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import Field from "./Field";
import Segmented from "./Segmented";
import { localId } from "./eventForm";
import {
  DEFAULT_BADGE_COLOR, PRESET_BADGE_COLORS, ticketsCountLabel,
  type TicketAttachment, type TicketDraft, type TicketErrors,
} from "./ticketForm";
import { DROPZONE } from "./ui";

// هوية المؤسسة كما تظهر على بطاقة الحضور
export interface TicketBrand {
  id: string;
  name?: string | null;
  logo_url?: string | null;
  brand_color?: string | null;
}

export type TicketPatch = Partial<TicketDraft> | ((current: TicketDraft) => Partial<TicketDraft>);

interface TicketFieldsProps {
  idPrefix: string;
  ticket: TicketDraft;
  // تحديث جزئي، أو دالة تقرأ أحدث قيمة: رفع المرفقات ينتهي بعد أن يكون المنظم كتب في حقل آخر
  onChange: (patch: TicketPatch) => void;
  errors?: TicketErrors;
  brand: TicketBrand | null;
  // المباع من التذكرة عند تعديلها، ولا تنزل الكمية عنه
  sold?: number;
  // خلفية الحاوية: البلاطات الداخلية تأخذ اللون المقابل لتبقى ظاهرة
  surface?: "muted" | "card";
  // الحقول الأربعة الأساسية في صف واحد على الشاشات العريضة
  wide?: boolean;
  // ترويسة البطاقة في المعالج (رقم التذكرة وزر حذفها)، وتبقى مع الحقول الأساسية في قسم واحد
  header?: React.ReactNode;
}

const SWATCH = "h-10 w-10 rounded-lg transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:h-8 sm:w-8";

/**
 * حقول التذكرة الواحدة. تُعرض كأقسام متتالية والحاوية تفصل بينها،
 * فيبقى التخطيط واحداً في معالج الإنشاء وفي نافذة التعديل.
 */
const TicketFields = ({ idPrefix, ticket, onChange, errors = {}, brand, sold = 0, surface = "muted", wide, header }: TicketFieldsProps) => {
  const [uploading, setUploading] = useState(false);
  // صور مرفقة تعذّر عرضها: تظهر كملف بدل إطار صورة مكسور
  const [brokenImages, setBrokenImages] = useState<string[]>([]);
  const id = (name: string) => `${idPrefix}-${name}`;
  const tile = surface === "muted" ? "bg-card" : "bg-muted/50";
  const color = ticket.badgeColor || DEFAULT_BADGE_COLOR;

  const uploadAttachments = async (files: FileList | null) => {
    if (!files?.length) return;
    if (!brand) {
      toast.error("تعذّر رفع الملفات. حدّث الصفحة وحاول مرة أخرى");
      return;
    }
    setUploading(true);
    const added: TicketAttachment[] = [];
    const failed: string[] = [];
    for (const file of Array.from(files)) {
      const ext = file.name.split(".").pop();
      const path = `${brand.id}/ticket-attachments/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from("event-covers").upload(path, file);
      if (error) {
        failed.push(file.name);
        continue;
      }
      const { data } = supabase.storage.from("event-covers").getPublicUrl(path);
      added.push({ id: localId(), name: file.name, url: data.publicUrl, type: file.type.startsWith("image/") ? "image" : "file" });
    }
    setUploading(false);
    if (added.length) onChange((current) => ({ attachments: [...current.attachments, ...added] }));
    if (failed.length) toast.error(`تعذّر رفع: ${failed.join("، ")}`);
  };

  return (
    <>
      <div className="space-y-4">
        {header}
        <div className={cn("grid gap-4 sm:grid-cols-2", wide && "xl:grid-cols-4")}>
          <Field label="اسم التذكرة" htmlFor={id("name")} required error={errors.nameAr}>
            <Input
              id={id("name")}
              placeholder="مثال: تذكرة عامة"
              value={ticket.nameAr}
              onChange={(e) => onChange({ nameAr: e.target.value })}
              aria-invalid={!!errors.nameAr || undefined}
              aria-describedby={`${id("name")}-message`}
            />
          </Field>
          <Field label="تسمية الفئة" htmlFor={id("tier")} required error={errors.tierLabel} hint="تُطبع على بطاقة الحضور">
            <Input
              id={id("tier")}
              placeholder="VIP، مدعو، عام، شرف"
              value={ticket.tierLabel}
              onChange={(e) => onChange({ tierLabel: e.target.value })}
              aria-invalid={!!errors.tierLabel || undefined}
              aria-describedby={`${id("tier")}-message`}
            />
          </Field>
          <Field
            label="الكمية"
            htmlFor={id("quantity")}
            required
            error={errors.quantity}
            hint={sold > 0 ? `المباع منها: ${ticketsCountLabel(sold)}` : undefined}
          >
            <Input
              id={id("quantity")}
              type="number"
              inputMode="numeric"
              min={Math.max(1, sold)}
              placeholder="100"
              dir="ltr"
              value={ticket.quantity}
              onChange={(e) => onChange({ quantity: e.target.value })}
              aria-invalid={!!errors.quantity || undefined}
              aria-describedby={`${id("quantity")}-message`}
            />
          </Field>
          <Field label="السعر (ر.س)" htmlFor={id("price")} error={errors.price} hint="اكتب 0 للتذكرة المجانية">
            <Input
              id={id("price")}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder="0"
              dir="ltr"
              value={ticket.price}
              onChange={(e) => onChange({ price: e.target.value })}
              aria-invalid={!!errors.price || undefined}
              aria-describedby={`${id("price")}-message`}
            />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="الإتاحة">
            <Segmented
              label="الإتاحة"
              value={ticket.isForSale ? "sale" : "display"}
              onChange={(v) => onChange({ isForSale: v === "sale" })}
              options={[{ value: "sale", label: "متاحة للحجز" }, { value: "display", label: "للعرض فقط" }]}
            />
          </Field>
          <Field label="الظهور">
            <Segmented
              label="الظهور"
              value={ticket.visibility}
              onChange={(v) => onChange({ visibility: v === "private" ? "private" : "public" })}
              options={[{ value: "public", label: "عامة" }, { value: "private", label: "خاصة (دعوة)" }]}
            />
          </Field>
        </div>
      </div>

      {/* وصف ومرفقات تظهر للمدعو في صفحة تأكيد الدعوة */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label="وصف إضافي للمدعو (اختياري)" htmlFor={id("description")} hint="يظهر للمدعو في صفحة تأكيد الدعوة">
          <Textarea
            id={id("description")}
            rows={3}
            placeholder="مثال: الموقع الدقيق، تعليمات الدخول، رقم المنسق، تفاصيل المواقف"
            value={ticket.description}
            onChange={(e) => onChange({ description: e.target.value })}
          />
        </Field>
        <div className="space-y-2">
          <Label htmlFor={id("attachments")}>ملفات وصور مرفقة (اختياري)</Label>
          <label className={cn(DROPZONE, "p-4", uploading && "pointer-events-none opacity-70")}>
            <input
              id={id("attachments")}
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx"
              className="sr-only"
              disabled={uploading}
              onChange={(e) => { uploadAttachments(e.target.files); e.target.value = ""; }}
            />
            {uploading
              ? <Loader2 className="mx-auto mb-1.5 h-5 w-5 animate-spin text-muted-foreground" />
              : <Upload className="mx-auto mb-1.5 h-5 w-5 text-muted-foreground" />}
            <span className="block text-xs text-muted-foreground">
              {uploading ? "جارٍ رفع الملفات" : "ملف الفعالية، خريطة المواقف، تفاصيل الموقع"}
            </span>
          </label>
          {ticket.attachments.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ticket.attachments.map((att) => (
                <div key={att.id} className={cn("relative rounded-lg p-2", tile)}>
                  {att.type === "image" && !brokenImages.includes(att.id) ? (
                    <img
                      src={att.url}
                      alt=""
                      className="h-16 w-full rounded-md object-cover"
                      onError={() => setBrokenImages((ids) => [...ids, att.id])}
                    />
                  ) : (
                    <div className="flex h-16 w-full items-center justify-center gap-1.5 rounded-md bg-muted text-xs text-muted-foreground">
                      <FileText className="h-4 w-4" /> {att.type === "image" ? "صورة" : "ملف"}
                    </div>
                  )}
                  <p className="mt-1 truncate text-xs" title={att.name} dir="auto">{att.name}</p>
                  <button
                    type="button"
                    onClick={() => onChange((current) => ({ attachments: current.attachments.filter((a) => a.id !== att.id) }))}
                    aria-label={`حذف المرفق ${att.name}`}
                    // الزر صغير فوق الصورة، ومساحة لمسه أوسع منه بأربعة بكسلات من كل جهة
                    className="absolute end-1 top-1 grid h-8 w-8 place-items-center rounded-md bg-destructive text-destructive-foreground before:absolute before:-inset-1 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* تصميم بطاقة الحضور لهذه التذكرة */}
      <div className="space-y-4">
        <p className="text-sm font-semibold">تصميم بطاقة الحضور</p>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <div className={cn("flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs text-muted-foreground", tile)}>
              {brand?.logo_url ? (
                <img src={brand.logo_url} alt="" className="h-6 max-w-[60px] rounded bg-white object-contain p-0.5" />
              ) : (
                <span className="h-6 w-6 flex-none rounded bg-muted" />
              )}
              <span>يُستخدم شعار حسابك تلقائياً على البطاقة</span>
            </div>
            <Field label="رمز البطاقة (اختياري)" htmlFor={id("symbol")} hint="إيموجي أو حروف قصيرة، حتى 4">
              <Input
                id={id("symbol")}
                value={ticket.badgeSymbol}
                onChange={(e) => onChange({ badgeSymbol: e.target.value.slice(0, 4) })}
                placeholder="مثال: VIP"
                maxLength={4}
                className="text-center"
              />
            </Field>
            <Field label="لون البطاقة">
              <div className="flex flex-wrap items-center gap-2.5">
                {brand?.brand_color && (
                  <button
                    type="button"
                    onClick={() => onChange({ badgeColor: brand.brand_color! })}
                    aria-pressed={ticket.badgeColor === brand.brand_color}
                    className="flex items-center gap-1.5 rounded-lg text-xs font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <span
                      className={cn("h-10 w-10 rounded-lg transition-shadow sm:h-8 sm:w-8", ticket.badgeColor === brand.brand_color && "ring-2 ring-primary ring-offset-2")}
                      style={{ background: brand.brand_color }}
                    />
                    لون الشعار
                  </button>
                )}
                {PRESET_BADGE_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => onChange({ badgeColor: c.value })}
                    aria-label={c.name}
                    aria-pressed={ticket.badgeColor === c.value}
                    title={c.name}
                    className={cn(SWATCH, ticket.badgeColor === c.value && "ring-2 ring-primary ring-offset-2")}
                    style={{ background: c.value }}
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => onChange({ badgeColor: e.target.value })}
                  aria-label="لون مخصص"
                  title="لون مخصص"
                  className="h-10 w-10 cursor-pointer rounded-lg border border-input bg-card p-0.5 sm:h-8 sm:w-8"
                />
              </div>
            </Field>
          </div>
          <div className={cn("flex items-center justify-center rounded-xl p-4 sm:p-6", tile)}>
            <div className="w-full max-w-xs rounded-xl p-4 text-center text-white" style={{ background: color }}>
              <div className="mb-3 flex items-center justify-between gap-2">
                {brand?.logo_url
                  ? <img src={brand.logo_url} alt="" className="h-6 max-w-[60px] rounded bg-white object-contain p-0.5" />
                  : <span className="truncate text-xs opacity-80">{brand?.name || "شعار الجهة"}</span>}
                <div className="flex items-center gap-1.5">
                  {ticket.badgeSymbol && (
                    <span className="rounded-full bg-white/20 px-2 py-0.5 text-sm font-bold">{ticket.badgeSymbol}</span>
                  )}
                  <span className="rounded-full bg-brand-gold px-2 py-0.5 text-xs font-bold text-foreground">{ticket.tierLabel || "الفئة"}</span>
                </div>
              </div>
              <p className="truncate text-sm font-bold">معاينة بطاقة {ticket.nameAr || "التذكرة"}</p>
            </div>
          </div>
        </div>
      </div>

      {ticket.visibility === "private" && (
        <div className="space-y-4">
          <p className="flex items-start gap-2 text-xs leading-[18px] text-muted-foreground">
            <Lock className="mt-0.5 h-3.5 w-3.5 flex-none" /> هذه التذكرة لا تظهر في صفحة الفعالية العامة، وتُرسل للمدعوين فقط.
          </p>
          <div className={cn("flex items-center justify-between gap-3 rounded-lg p-3", tile)}>
            <div className="min-w-0">
              <Label htmlFor={id("companions")} className="cursor-pointer font-semibold">السماح بدعوة مرافقين</Label>
              <p className="mt-1 text-xs leading-[18px] text-muted-foreground">يشارك المدعو رابط دعوته مع مرافقيه</p>
            </div>
            <Switch
              id={id("companions")}
              checked={ticket.allowCompanions}
              // عند التفعيل يبدأ العدد من مرافق واحد بدل صفر لا يصلح
              onCheckedChange={(allowCompanions) =>
                onChange((current) => ({
                  allowCompanions,
                  ...(allowCompanions && !(Number(current.maxCompanions) >= 1) ? { maxCompanions: "1" } : {}),
                }))
              }
            />
          </div>
          {ticket.allowCompanions && (
            <Field
              label="أقصى عدد من المرافقين لكل مدعو"
              htmlFor={id("max-companions")}
              error={errors.maxCompanions}
              hint="يُسأل المدعو بعد تأكيد حضوره عن عدد مرافقيه."
            >
              <Input
                id={id("max-companions")}
                type="number"
                inputMode="numeric"
                min={1}
                max={20}
                placeholder="مثال: 2"
                dir="ltr"
                value={ticket.maxCompanions}
                onChange={(e) => onChange({ maxCompanions: e.target.value })}
                aria-invalid={!!errors.maxCompanions || undefined}
                aria-describedby={`${id("max-companions")}-message`}
              />
            </Field>
          )}
        </div>
      )}
    </>
  );
};

export default TicketFields;
