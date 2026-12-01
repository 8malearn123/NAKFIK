import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

// حالة بطاقة التواصل للمستخدم الحالي: هل لها رمز، وهل هي مفعّلة.
// الرابط /connect/<code> لا يفتح شيئاً والبطاقة موقوفة، فكل مكان يعرض الرمز أو الرابط يسأل هنا أولاً.
// مخزن واحد حتى لا ترسل كل تذكرة في القائمة طلبها الخاص.

const FRESH_MS = 30_000;

export interface ConnectCardInfo {
  code: string | null;
  enabled: boolean;
}

type Status = "idle" | "loading" | "ready" | "error";

interface Snapshot {
  userId: string | null;
  status: Status;
  info: ConnectCardInfo;
}

const NO_CARD: ConnectCardInfo = { code: null, enabled: true };

let snapshot: Snapshot = { userId: null, status: "idle", info: NO_CARD };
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

const fetchCard = async (userId: string) => {
  const known = snapshot.userId === userId && snapshot.status === "ready";
  if (!known) publish({ userId, status: "loading", info: NO_CARD });
  try {
    const { data, error } = await supabase
      .from("networking_profiles")
      .select("connect_code, networking_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    fetchedAt = Date.now();
    publish({
      userId,
      status: "ready",
      info: { code: data?.connect_code || null, enabled: data?.networking_enabled !== false },
    });
  } catch {
    // نبقي آخر حالة معروفة إن وُجدت، فلا تختفي البطاقة بسبب انقطاع عابر
    if (!known) publish({ userId, status: "error", info: NO_CARD });
  }
};

export const loadConnectCard = (userId: string): Promise<void> => {
  if (pending?.userId === userId) return pending.promise;
  const fresh = snapshot.userId === userId && snapshot.status === "ready" && Date.now() - fetchedAt < FRESH_MS;
  if (fresh) return Promise.resolve();
  const entry = { userId, promise: fetchCard(userId) };
  pending = entry;
  void entry.promise.then(() => {
    if (pending === entry) pending = null;
  });
  return entry.promise;
};

/** تُستدعى بعد حفظ البطاقة أو تفعيلها وإيقافها، فتتحدث القوائم المفتوحة دون انتظار */
export const patchConnectCard = (userId: string, patch: Partial<ConnectCardInfo>) => {
  fetchedAt = 0;
  if (snapshot.userId === userId && snapshot.status === "ready") {
    publish({ ...snapshot, info: { ...snapshot.info, ...patch } });
  }
};

/**
 * `active = false` يؤجل الجلب (مثل قائمة لم تُفتح بعد).
 * `enabled` تبقى true حتى يثبت العكس، حتى لا تظهر رسالة «موقوفة» أثناء التحميل.
 */
export const useConnectCard = (active = true) => {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const current = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    if (active && userId) void loadConnectCard(userId);
  }, [active, userId]);

  const mine = userId !== null && current.userId === userId;
  return {
    status: mine ? current.status : ("idle" as Status),
    code: mine ? current.info.code : null,
    enabled: mine ? current.info.enabled : true,
  };
};
