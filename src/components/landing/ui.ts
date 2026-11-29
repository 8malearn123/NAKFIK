// أصناف مشتركة بين أقسام الصفحة الرئيسية: الأزرار والمسافات ومنحنى الحركة.

const BTN =
  "inline-flex h-[3.25rem] items-center justify-center gap-2 rounded-full px-8 text-base font-bold transition-[background-color,border-color,box-shadow,transform] duration-200 active:scale-[0.98]";

// الزر الأساسي على الخلفيات الفاتحة
export const BTN_PRIMARY = `${BTN} lp-focus bg-[#492C5A] text-white shadow-[0_10px_24px_-10px_rgb(73_44_90/0.75)] hover:bg-[#3A2249]`;
// الزر الثانوي على الخلفيات الفاتحة
export const BTN_SECONDARY = `${BTN} lp-focus border border-lp-heading/[0.14] bg-white text-lp-heading hover:border-lp-heading/30`;
// الزر الأساسي على الخلفيات الداكنة: الذهبي من الهوية بنص داكن (تباين 6.2:1، والنص الأبيض عليه 2.8:1 فقط)
export const BTN_GOLD = `${BTN} lp-focus-dark bg-[#CC8E3D] text-[#24132F] shadow-[0_12px_30px_-12px_rgb(204_142_61/0.8)] hover:bg-[#D9A04F]`;
// المسافة الرأسية الموحدة بين أقسام الصفحة
export const SECTION = "py-20 lg:py-[7.5rem]";

export const EASE = [0.22, 1, 0.36, 1] as const;
