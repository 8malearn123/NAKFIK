// أدوار وصلاحيات فريق المنظم بصياغة تتبع باقة الحساب.
// صاحب المناسبة الخاصة يقرأ «مناسبة» و«مدعو»، ولا يرى ما يخص النشر العام وبيع التذاكر.
import { supabase } from "@/integrations/supabase/client";
import { describeError } from "@/lib/errors";

export type TeamRole = "admin" | "event_manager" | "checkin_staff" | "reporter";

export interface TeamMember {
  id: string;
  organization_id: string;
  user_id: string | null;
  role: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  permissions: string[] | null;
  invite_status: string | null;
  joined_at: string | null;
}

export const TEAM_ROLES: TeamRole[] = ["admin", "event_manager", "checkin_staff", "reporter"];

export const teamRoleLabel = (role: string, privateOnly: boolean): string => {
  switch (role) {
    case "admin": return "مدير";
    case "event_manager": return privateOnly ? "مدير مناسبات" : "مدير فعاليات";
    case "checkin_staff": return "طاقم تسجيل الحضور";
    case "reporter": return "مراجع التقارير";
    default: return role;
  }
};

interface PermissionDef {
  key: string;
  // لا معنى لها إلا مع الفعاليات العامة
  publicOnly?: boolean;
  label: [publicLabel: string, privateLabel: string];
  desc: [publicDesc: string, privateDesc: string];
}

const PERMISSIONS: PermissionDef[] = [
  { key: "events.manage", label: ["إدارة الفعاليات", "إدارة المناسبات"], desc: ["إنشاء الفعاليات وتعديلها وحذفها", "إنشاء المناسبات وتعديلها وحذفها"] },
  { key: "events.publish", publicOnly: true, label: ["نشر الفعاليات", "نشر الفعاليات"], desc: ["نشر الفعاليات أو إلغاء نشرها", "نشر الفعاليات أو إلغاء نشرها"] },
  { key: "tickets.manage", publicOnly: true, label: ["إدارة التذاكر", "إدارة التذاكر"], desc: ["إدارة أنواع التذاكر والأسعار", "إدارة أنواع التذاكر والأسعار"] },
  { key: "checkin", label: ["تسجيل الحضور", "تسجيل الحضور"], desc: ["مسح رمز الدخول وتسجيل دخول الحاضرين", "مسح رمز الدعوة وتسجيل دخول المدعوين"] },
  { key: "guests.manage", label: ["إدارة الضيوف", "إدارة المدعوين"], desc: ["إضافة الضيوف وتعديل قوائمهم", "إضافة المدعوين وتعديل قوائمهم"] },
  { key: "reports.view", label: ["عرض التقارير", "عرض التقارير"], desc: ["الاطلاع على التقارير والإحصائيات", "الاطلاع على التقارير والإحصائيات"] },
  { key: "team.manage", label: ["إدارة الفريق", "إدارة الفريق"], desc: ["إضافة أعضاء الفريق وحذفهم", "إضافة أعضاء الفريق وحذفهم"] },
  { key: "settings.manage", label: ["إدارة الإعدادات", "إدارة الإعدادات"], desc: ["تعديل إعدادات الجهة", "تعديل إعدادات الحساب"] },
];

const ROLE_PRESETS: Record<TeamRole, string[]> = {
  admin: PERMISSIONS.map((p) => p.key),
  event_manager: ["events.manage", "events.publish", "tickets.manage", "guests.manage", "reports.view"],
  checkin_staff: ["checkin"],
  reporter: ["reports.view"],
};

export interface TeamPermission {
  key: string;
  label: string;
  desc: string;
}

/** الصلاحيات الظاهرة لهذا الحساب، بالصياغة المناسبة لباقته */
export const teamPermissions = (privateOnly: boolean): TeamPermission[] =>
  PERMISSIONS.filter((p) => !(privateOnly && p.publicOnly)).map((p) => ({
    key: p.key,
    label: p.label[privateOnly ? 1 : 0],
    desc: p.desc[privateOnly ? 1 : 0],
  }));

/** صلاحيات الدور الافتراضية مما يظهر لهذا الحساب */
export const rolePreset = (role: string, privateOnly: boolean): string[] => {
  const visible = new Set(teamPermissions(privateOnly).map((p) => p.key));
  return (ROLE_PRESETS[role as TeamRole] ?? []).filter((k) => visible.has(k));
};

// نتيجة البحث عن حساب العضو في نكفيك ببريده
export type AccountLink = "linked" | "no-account" | "unchecked" | "not-needed";

interface RpcClient {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
}

/**
 * معرّف حساب نكفيك صاحب هذا البريد إن وُجد.
 * تعيين العضو على بوابات الفعاليات يقرأ user_id، فلا يكفي حفظ بريده دون ربطه بحسابه.
 */
export const findAccountId = async (email: string): Promise<{ id: string | null; failed: boolean }> => {
  try {
    // الدالة غير مضافة لأنواع قاعدة البيانات المولّدة
    const { data, error } = await (supabase as unknown as RpcClient).rpc("find_user_id_by_email", { p_email: email });
    if (error) {
      describeError(error);
      return { id: null, failed: true };
    }
    return { id: typeof data === "string" && data ? data : null, failed: false };
  } catch {
    return { id: null, failed: true };
  }
};
