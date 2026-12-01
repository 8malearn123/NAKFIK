// الخادم يقطع أي استعلام عند ألف صف. قوائم المدعوين قد تتجاوزها (عرس كبير، أو كل مناسبات الحساب معاً)،
// والقائمة الناقصة تعني أرقاماً خاطئة ومدعوين لا يظهرون، فنجلب الصفوف صفحة بعد صفحة.

/**
 * يجلب كل الصفوف. مرّر دالة تبني الاستعلام نفسه لكل صفحة مع `.range(from, to)`،
 * واجعل ترتيبه ثابتاً (عمود فريد مثل id في آخر الترتيب) حتى لا تتكرر الصفوف بين الصفحات.
 */
export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  size = 1000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}
