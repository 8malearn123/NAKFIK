import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

// عدد الإشعارات غير المقروءة. مخزن واحد يشترك فيه شريط الحساب والقائمة العلوية،
// فلا يرسل كل منهما طلبه، ويتحدث العدد فور قراءة إشعار.

const FRESH_MS = 30_000;

interface Snapshot {
  userId: string | null;
  count: number;
}

let snapshot: Snapshot = { userId: null, count: 0 };
let fetchedAt = 0;
let pending: { userId: string; promise: Promise<void> } | null = null;
const listeners = new Set<() => void>();

const publish = (next: Snapshot) => {
  snapshot = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => snapshot;

const fetchCount = async (userId: string) => {
  try {
    // is_read قد تكون null في السجلات القديمة، وتُعد غير مقروءة
    const { count, error } = await supabase
      .from("in_app_notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .not("is_read", "is", true);
    if (error) return;
    fetchedAt = Date.now();
    publish({ userId, count: count ?? 0 });
  } catch {
    // فشل العد لا يستحق إزعاج المستخدم: يبقى آخر عدد معروف
  }
};

export const refreshUnreadNotifications = (userId: string): Promise<void> => {
  if (pending?.userId === userId) return pending.promise;
  if (snapshot.userId === userId && Date.now() - fetchedAt < FRESH_MS) return Promise.resolve();
  const entry = { userId, promise: fetchCount(userId) };
  pending = entry;
  void entry.promise.then(() => {
    if (pending === entry) pending = null;
  });
  return entry.promise;
};

/** تُستدعى بعد تعليم إشعارات كمقروءة، فينقص العدد في كل مكان دون طلب جديد */
export const markNotificationsRead = (howMany: number) => {
  if (howMany <= 0 || snapshot.userId === null) return;
  publish({ ...snapshot, count: Math.max(0, snapshot.count - howMany) });
};

export const useUnreadNotifications = (enabled = true): number => {
  const { user } = useAuth();
  const userId = enabled ? (user?.id ?? null) : null;
  const current = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    if (userId) void refreshUnreadNotifications(userId);
  }, [userId]);

  return userId !== null && current.userId === userId ? current.count : 0;
};
