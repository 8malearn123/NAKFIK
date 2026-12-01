// آخر نسخة ناجحة من تذاكر المستخدم، محفوظة في جهازه ومفصولة لكل حساب،
// حتى يظهر رمز الدخول عند البوابة ولو ضعفت شبكة القاعة.

const storageKey = (userId: string) => `nakfik:tickets:${userId}`;

export interface TicketsCache<Row> {
  savedAt: string;
  rows: Row[];
}

export const readTicketsCache = <Row,>(userId: string): TicketsCache<Row> | null => {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed.savedAt !== "string" || !Array.isArray(parsed.rows)) return null;
    return parsed as TicketsCache<Row>;
  } catch {
    return null;
  }
};

export const writeTicketsCache = <Row,>(userId: string, rows: Row[]) => {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify({ savedAt: new Date().toISOString(), rows }));
  } catch {
    // مساحة التخزين ممتلئة أو محجوبة: تعمل الصفحة بلا نسخة محفوظة
  }
};

/** عند تسجيل الخروج: رموز الدخول لا تبقى في جهاز قد يستخدمه غير صاحبها */
export const clearTicketsCache = (userId: string) => {
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {
    // لا شيء يُمسح
  }
};
