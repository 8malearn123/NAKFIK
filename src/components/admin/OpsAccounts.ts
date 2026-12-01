// تحويل معرّف الحساب (account_id / organizer_id) إلى اسم يُقرأ في جداول الإدارة:
// اسم المؤسسة التي يملكها الحساب أولاً، ثم اسم صاحبه أو بريده من ملفه الشخصي.
import { supabase } from "@/integrations/supabase/client";

export interface OpsAccount {
  // الاسم المعروض في الجدول
  name: string;
  // سطر ثانٍ يميّز الحساب: صاحب المؤسسة، أو بريد الشخص
  detail: string | null;
  organizationId: string | null;
  email: string | null;
  phone: string | null;
}

export type OpsAccountDirectory = Map<string, OpsAccount>;

export const UNKNOWN_ACCOUNT = "حساب غير معروف";

// طول عنوان الطلب محدود، فنقسّم المعرّفات الكثيرة على دفعات
const BATCH = 100;
const batches = <T,>(list: T[]) =>
  Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) => list.slice(i * BATCH, (i + 1) * BATCH));

export const loadAccountDirectory = async (
  accountIds: (string | null | undefined)[],
): Promise<{ data: OpsAccountDirectory; error: unknown }> => {
  const ids = [...new Set(accountIds.filter((id): id is string => !!id))];
  const data: OpsAccountDirectory = new Map();
  if (ids.length === 0) return { data, error: null };

  const results = await Promise.all(
    batches(ids).map((part) =>
      Promise.all([
        supabase.from("organizations").select("id, name, owner_id").in("owner_id", part),
        supabase.from("profiles").select("id, full_name, email, phone").in("id", part),
      ]),
    ),
  );

  for (const [orgs, profiles] of results) {
    if (orgs.error || profiles.error) return { data, error: orgs.error || profiles.error };

    const orgByOwner = new Map((orgs.data ?? []).map((o) => [o.owner_id, o]));
    const profileById = new Map((profiles.data ?? []).map((p) => [p.id, p]));
    for (const id of new Set([...orgByOwner.keys(), ...profileById.keys()])) {
      const org = orgByOwner.get(id);
      const profile = profileById.get(id);
      const person = profile?.full_name?.trim() || null;
      const email = profile?.email || null;
      data.set(id, {
        name: org?.name || person || email || UNKNOWN_ACCOUNT,
        detail: org ? person || email : person ? email : null,
        organizationId: org?.id ?? null,
        email,
        phone: profile?.phone || null,
      });
    }
  }
  return { data, error: null };
};

export const accountOf = (directory: OpsAccountDirectory, id: string | null | undefined): OpsAccount =>
  (id && directory.get(id)) || { name: UNKNOWN_ACCOUNT, detail: null, organizationId: null, email: null, phone: null };

/** نص البحث عن الحساب: الاسم والسطر الثاني والبريد */
export const accountSearchText = (account: OpsAccount) =>
  [account.name, account.detail, account.email].filter(Boolean).join(" ").toLowerCase();
