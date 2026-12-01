import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Sheet, SheetClose, SheetDescription, SheetOverlay, SheetPortal, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

interface OpsDetailSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  // سطر تعريفي تحت العنوان
  description?: React.ReactNode;
  // شارة الحالة بجانب العنوان
  badge?: React.ReactNode;
  // أزرار الإجراء، تبقى ثابتة أسفل اللوحة مهما طال المحتوى
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * لوحة تفاصيل جانبية لصف من جدول: تنزلق من نهاية السطر (اليسار في العربية)
 * وتملأ الشاشة على الهاتف. مبنية على Sheet مع خلفية النوافذ الناعمة وزر إغلاق بموضع منطقي.
 */
const OpsDetailSheet = ({ open, onOpenChange, title, description, badge, footer, children }: OpsDetailSheetProps) => (
  <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetPortal>
      <SheetOverlay className="bg-foreground/40" />
      <DialogPrimitive.Content
        dir="rtl"
        {...(description ? {} : { "aria-describedby": undefined })}
        className="fixed inset-y-0 end-0 z-50 flex w-full flex-col bg-card shadow-soft-lg outline-none transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-md"
      >
        <header className="flex flex-none items-start gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <SheetTitle className="min-w-0 text-lg font-bold leading-7">{title}</SheetTitle>
              {badge}
            </div>
            {description && (
              <SheetDescription className="mt-0.5 text-[13px] leading-5">{description}</SheetDescription>
            )}
          </div>
          <SheetClose className="-me-2 -mt-1 grid h-10 w-10 flex-none place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X className="h-[18px] w-[18px]" />
            <span className="sr-only">إغلاق</span>
          </SheetClose>
        </header>
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && (
          <footer className="flex flex-none flex-wrap items-center gap-2 border-t border-border px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
            {footer}
          </footer>
        )}
      </DialogPrimitive.Content>
    </SheetPortal>
  </Sheet>
);

/** قسم معنون داخل اللوحة */
export const OpsSheetSection = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-3">
    <h3 className="text-[13px] font-semibold leading-5 text-muted-foreground">{title}</h3>
    {children}
  </section>
);

/** قائمة معلومات بنمط بطاقات الباقات: التسمية في البداية والقيمة في النهاية */
export const OpsFacts = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <dl className={cn("divide-y divide-border/70 rounded-xl bg-muted/50 px-4 text-[13px] leading-5", className)}>{children}</dl>
);

export const OpsFact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-start justify-between gap-4 py-2.5">
    <dt className="flex-none text-muted-foreground">{label}</dt>
    <dd className="min-w-0 text-end font-semibold [overflow-wrap:anywhere]">{children}</dd>
  </div>
);

export default OpsDetailSheet;
