// أصناف مشتركة بين نوافذ وبطاقات الدعوات الخاصة
// نافذة بترويسة وتذييل ثابتين، والمحتوى وحده يتمرر
export const DIALOG_CLS = "flex max-h-[90dvh] w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 outline-none";
export const DIALOG_HEAD = "px-6 pb-4 pe-12 pt-6 text-start";
export const DIALOG_BODY = "min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6";
export const DIALOG_FOOT = "flex-row flex-wrap gap-2 border-t border-border px-6 py-4 sm:justify-start";
export const ICON_TILE = "grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary";
// الأزرار المخصصة تأخذ حلقة تركيز الهوية، ومن الداخل حتى لا تقصها مناطق التمرير
export const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
export const SECTION = "text-[15px] font-bold leading-6";
export const HINT = "text-xs leading-[18px] text-muted-foreground";
export const WARNING_NOTE = "rounded-xl bg-[#FDF3E3] p-3 text-[13px] leading-5 text-[#9A5F12]";
export const INFO_NOTE = "rounded-xl bg-muted/60 p-3 text-[13px] leading-5 text-muted-foreground";

// حالة الخيار المحدد موحدة في كل مربعات الاختيار
export const choiceCls = (active: boolean, idle = "bg-muted/50 hover:bg-muted") =>
  `transition-colors ${FOCUS} ${active ? "bg-secondary font-semibold text-primary ring-1 ring-inset ring-primary" : idle}`;
