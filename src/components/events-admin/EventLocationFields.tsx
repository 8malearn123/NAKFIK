import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import Field from "./Field";
import type { EventDetailsErrors } from "./eventForm";

export interface LocationValue {
  isOnline: boolean;
  venueName: string;
  venueAddress: string;
  venueMapUrl: string;
  onlineLink: string;
}

interface EventLocationFieldsProps {
  // بادئة معرّفات الحقول، حتى لا تتكرر إن ظهر النموذج مرتين
  idPrefix: string;
  value: LocationValue;
  onChange: (patch: Partial<LocationValue>) => void;
  errors?: Pick<EventDetailsErrors, "venueName" | "venueMapUrl" | "onlineLink">;
  // المراجعة تتطلب مكاناً للفعالية العامة الحضورية
  venueRequired?: boolean;
}

/** مكان الفعالية كما يظهر في صفحتها العامة: اسم وعنوان ورابط خرائط، أو رابط البث للأونلاين */
const EventLocationFields = ({ idPrefix, value, onChange, errors = {}, venueRequired }: EventLocationFieldsProps) => {
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <div className="space-y-4">
      <div className="flex min-h-10 items-center gap-2.5">
        <Switch id={id("online")} checked={value.isOnline} onCheckedChange={(isOnline) => onChange({ isOnline })} />
        <Label htmlFor={id("online")} className="cursor-pointer py-2">فعالية أونلاين</Label>
      </div>

      {value.isOnline ? (
        <Field
          label="رابط البث أو الاجتماع"
          htmlFor={id("online-link")}
          error={errors.onlineLink}
          hint="لا يظهر الرابط للمسجلين تلقائياً بعد، فأرسله لهم قبل الموعد."
        >
          <Input
            id={id("online-link")}
            dir="ltr"
            inputMode="url"
            placeholder="https://"
            value={value.onlineLink}
            onChange={(e) => onChange({ onlineLink: e.target.value })}
            aria-invalid={!!errors.onlineLink || undefined}
            aria-describedby={`${id("online-link")}-message`}
          />
        </Field>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="اسم المكان" htmlFor={id("venue-name")} required={venueRequired} error={errors.venueName}>
              <Input
                id={id("venue-name")}
                placeholder="مثال: فندق الفيصلية"
                value={value.venueName}
                onChange={(e) => onChange({ venueName: e.target.value })}
                aria-invalid={!!errors.venueName || undefined}
                aria-describedby={`${id("venue-name")}-message`}
              />
            </Field>
            <Field label="عنوان المكان" htmlFor={id("venue-address")} hint="اكتب الحي والمدينة، فالزوار يبحثون عن الفعاليات بالمدينة.">
              <Input
                id={id("venue-address")}
                placeholder="مثال: حي العليا، الرياض"
                value={value.venueAddress}
                onChange={(e) => onChange({ venueAddress: e.target.value })}
                aria-describedby={`${id("venue-address")}-message`}
              />
            </Field>
          </div>
          <Field
            label="رابط الموقع على الخرائط"
            htmlFor={id("venue-map")}
            error={errors.venueMapUrl}
            hint="يفتحه زر الخرائط في صفحة الفعالية. إن تركته فارغاً بحثنا عن المكان باسمه وعنوانه."
          >
            <Input
              id={id("venue-map")}
              dir="ltr"
              inputMode="url"
              placeholder="https://maps.app.goo.gl/"
              value={value.venueMapUrl}
              onChange={(e) => onChange({ venueMapUrl: e.target.value })}
              aria-invalid={!!errors.venueMapUrl || undefined}
              aria-describedby={`${id("venue-map")}-message`}
            />
          </Field>
        </>
      )}
    </div>
  );
};

export default EventLocationFields;
