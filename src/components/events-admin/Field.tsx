import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { ERROR_TEXT, HINT, WARNING_TEXT } from "./ui";

interface FieldProps {
  label: React.ReactNode;
  // معرّف الحقل، لربط العنوان به ولربط رسالته بقارئ الشاشة
  htmlFor?: string;
  required?: boolean;
  hint?: React.ReactNode;
  // خطأ يمنع المتابعة، ويحل محل التلميح
  error?: string | null;
  // تنبيه لا يمنع المتابعة
  warning?: string | null;
  className?: string;
  children: React.ReactNode;
}

/** حقل نموذج بعنوانه ورسالته: خطأ، ثم تنبيه، ثم تلميح */
const Field = ({ label, htmlFor, required, hint, error, warning, className, children }: FieldProps) => (
  <div className={cn("space-y-2", className)}>
    <Label htmlFor={htmlFor}>
      {label}
      {required && <span className="text-destructive" aria-hidden> *</span>}
    </Label>
    {children}
    {error ? (
      <p id={htmlFor ? `${htmlFor}-message` : undefined} className={ERROR_TEXT}>{error}</p>
    ) : warning ? (
      <p id={htmlFor ? `${htmlFor}-message` : undefined} className={WARNING_TEXT}>{warning}</p>
    ) : hint ? (
      <p id={htmlFor ? `${htmlFor}-message` : undefined} className={HINT}>{hint}</p>
    ) : null}
  </div>
);

export default Field;
