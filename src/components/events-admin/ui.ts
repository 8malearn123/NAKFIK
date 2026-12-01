// أصناف مشتركة بين معالج إنشاء الفعالية وصفحة تعديلها
// نافذة بترويسة وتذييل ثابتين، والمحتوى وحده يتمرر
export const DIALOG_CLS = "flex max-h-[90dvh] w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 outline-none";
export const DIALOG_HEAD = "px-6 pb-4 pe-12 pt-6 text-start";
export const DIALOG_BODY = "min-h-0 flex-1 overflow-y-auto px-6 pb-6";
export const DIALOG_FOOT = "flex-row flex-wrap gap-2 border-t border-border px-6 py-4 sm:justify-start";

export const HINT = "text-xs leading-[18px] text-muted-foreground";
export const ERROR_TEXT = "text-xs leading-[18px] text-destructive";
export const WARNING_TEXT = "text-xs leading-[18px] text-[#9A5F12]";

export const WARNING_NOTE = "rounded-xl bg-[#FDF3E3] p-3 text-[13px] leading-5 text-[#9A5F12]";
export const INFO_NOTE = "rounded-xl bg-muted/60 p-3 text-[13px] leading-5 text-muted-foreground";

// منطقة اختيار ملف: حلقة التركيز تظهر عليها لأن حقل الملف نفسه مخفي بصرياً
export const DROPZONE =
  "block cursor-pointer rounded-xl border border-dashed border-input bg-card text-center transition-colors hover:bg-secondary/50 focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/15";
