import { Input } from "@/components/ui/input";
import Field from "./Field";
import type { SessionDraft, SessionErrors } from "./sessionForm";

interface SessionFieldsProps {
  idPrefix: string;
  session: SessionDraft;
  onChange: (patch: Partial<SessionDraft>) => void;
  errors?: SessionErrors;
}

/** حقول الجلسة الواحدة، بالتخطيط نفسه في معالج الإنشاء وفي نافذة التعديل */
const SessionFields = ({ idPrefix, session, onChange, errors = {} }: SessionFieldsProps) => {
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="عنوان الجلسة" htmlFor={id("title")} error={errors.titleAr}>
          <Input
            id={id("title")}
            placeholder="مثال: الجلسة الافتتاحية"
            value={session.titleAr}
            onChange={(e) => onChange({ titleAr: e.target.value })}
            aria-invalid={!!errors.titleAr || undefined}
            aria-describedby={`${id("title")}-message`}
          />
        </Field>
        <Field label="اسم المتحدث" htmlFor={id("speaker")}>
          <Input id={id("speaker")} placeholder="اسم المتحدث" value={session.speakerName} onChange={(e) => onChange({ speakerName: e.target.value })} />
        </Field>
        <Field label="وقت البداية" htmlFor={id("start")}>
          <Input id={id("start")} type="time" dir="ltr" value={session.startTime} onChange={(e) => onChange({ startTime: e.target.value })} />
        </Field>
        <Field label="وقت النهاية" htmlFor={id("end")} error={errors.endTime}>
          <Input
            id={id("end")}
            type="time"
            dir="ltr"
            value={session.endTime}
            onChange={(e) => onChange({ endTime: e.target.value })}
            aria-invalid={!!errors.endTime || undefined}
            aria-describedby={`${id("end")}-message`}
          />
        </Field>
      </div>
      <Field label="القاعة أو المكان" htmlFor={id("location")}>
        <Input id={id("location")} placeholder="مثال: القاعة الرئيسية" value={session.location} onChange={(e) => onChange({ location: e.target.value })} />
      </Field>
    </div>
  );
};

export default SessionFields;
