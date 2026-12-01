// أسماء صفحات التشغيل (الاشتراكات، المالية، السوق…) للأدوات المشتركة في لوحة الأدمن.
// التنفيذ واحد في labels.ts و useQueryTab.ts، وهنا أسماؤه المستعملة في تلك الصفحات مع أصنافها.

/** نص حالة فشل التحميل. التفاصيل التقنية تُسجَّل في الكونسول ولا تُعرض */
export { loadErrorText as opsLoadError } from "./labels";

/** قيمة محفوظة في رابط الصفحة مثل ?status=pending أو ?tab=payouts */
export { useQueryTab as useOpsQueryParam } from "./useQueryTab";

// تبويبات التصفية بأعدادها: الشريط يمرر داخل مكانه على الجوال، ومنطقة لمس كل تبويب تمتد على ارتفاع الشريط كاملاً
export const OPS_FILTER_LIST = "max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
export const OPS_FILTER_TAB = "relative gap-1.5 after:absolute after:inset-x-0 after:-inset-y-1.5";
// عنصر قائمة «⋯» بارتفاع لمس 40
export const OPS_MENU_ITEM = "min-h-10 cursor-pointer";
export const OPS_MENU_ITEM_DANGER = "min-h-10 cursor-pointer text-destructive focus:text-destructive";
