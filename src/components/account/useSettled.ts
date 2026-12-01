import { useEffect, useState } from "react";

/**
 * يصير true بعد أول دورة عرض.
 * عند «الدخول كالمنظم» يبدأ تحميل حساب المنظم بعد العرض الأول، فننتظره حتى لا تومض حالة «لا يوجد حساب» قبل وصول بياناته.
 */
export const useSettled = () => {
  const [settled, setSettled] = useState(false);
  useEffect(() => setSettled(true), []);
  return settled;
};
