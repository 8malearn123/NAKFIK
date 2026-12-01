import type { StatusTone } from "@/components/app/StatusBadge";

// حالة التسجيل كما يراها الحاضر. مفاتيح النصوص في القاموس: pgTickets.status.<key>
export type RegistrationStatusKey = "confirmed" | "checkedIn" | "pending" | "cancelled";

export interface RegistrationLike {
  status: string;
  checked_in_at?: string | null;
}

export const registrationStatusKey = (reg: RegistrationLike): RegistrationStatusKey | null => {
  if (reg.status === "cancelled") return "cancelled";
  if (reg.status === "pending") return "pending";
  if (reg.status === "checked_in" || reg.checked_in_at) return "checkedIn";
  if (reg.status === "confirmed") return "confirmed";
  return null;
};

export const REGISTRATION_STATUS_TONE: Record<RegistrationStatusKey, StatusTone> = {
  confirmed: "primary",
  checkedIn: "success",
  pending: "warning",
  cancelled: "danger",
};

/** التسجيل الملغى أو غير المؤكد ليس تذكرة: لا رمز دخول ولا بطاقة محفظة */
export const isEntryValid = (reg: RegistrationLike): boolean =>
  reg.status !== "cancelled" && reg.status !== "pending";
