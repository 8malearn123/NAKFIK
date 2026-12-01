import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

// حدود الحقل الذي فيه خطأ، تُضاف إلى Input أو Textarea أو SelectTrigger
export const INVALID = "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/15 focus:border-destructive focus:ring-destructive/15";

interface FieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: React.ReactNode;
  error?: string;
  className?: string;
  children: React.ReactNode;
}

/** حقل نموذج موحد: العنوان، ثم الحقل، ثم رسالة الخطأ تحت الحقل نفسه أو تلميح قصير */
const Field = ({ label, htmlFor, required, hint, error, className, children }: FieldProps) => (
  <div className={cn("space-y-2", className)}>
    <Label htmlFor={htmlFor}>
      {label}
      {required && <span className="text-destructive" aria-hidden> *</span>}
    </Label>
    {children}
    {error ? (
      <p role="alert" className="text-xs leading-[18px] text-destructive">{error}</p>
    ) : hint ? (
      <p className="text-xs leading-[18px] text-muted-foreground">{hint}</p>
    ) : null}
  </div>
);

export default Field;
