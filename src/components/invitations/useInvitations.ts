import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAll";
import { EMPTY_STATS, statsOfGuests, type Guest, type Inv, type InvStats } from "@/lib/invitations";

const GUEST_COLUMNS = "invitation_id, guest_name, rsvp_status, invite_sent_at, opened_at, checked_in_at, companions_count, confirmed_at";

export type GuestLite = Pick<Guest, "invitation_id" | "guest_name" | "rsvp_status" | "invite_sent_at" | "opened_at" | "checked_in_at" | "companions_count" | "confirmed_at">;

/** مناسبات الحساب مع أرقام مدعوي كل واحدة، للقائمة وللوحة الرئيسية */
export function useInvitations(organizationId: string | null | undefined) {
  const [items, setItems] = useState<Inv[]>([]);
  const [guests, setGuests] = useState<GuestLite[]>([]);
  const [stats, setStats] = useState<Record<string, InvStats>>({});
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const reload = useCallback(async () => {
    if (!organizationId) return;
    const { data, error } = await supabase.from("private_invitations").select("*").eq("organization_id", organizationId).order("event_date", { ascending: true });
    if (error) return setState("error");
    const list = (data || []) as unknown as Inv[];
    let rows: GuestLite[] = [];
    if (list.length) {
      const ids = list.map((i) => i.id);
      const load = (columns: string) =>
        fetchAllRows<GuestLite>((from, to) => supabase.from("private_invitation_guests").select(columns).in("invitation_id", ids).order("id").range(from, to) as any);
      try {
        rows = await load(GUEST_COLUMNS);
      } catch {
        // قاعدة بيانات بلا عمود تتبع الفتح بعد
        rows = await load("invitation_id, guest_name, rsvp_status, invite_sent_at, checked_in_at, companions_count, confirmed_at").catch(() => []);
      }
    }
    const grouped: Record<string, GuestLite[]> = {};
    for (const g of rows) (grouped[g.invitation_id] ??= []).push(g);
    setItems(list);
    setGuests(rows);
    setStats(Object.fromEntries(list.map((i) => [i.id, grouped[i.id] ? statsOfGuests(grouped[i.id]) : { ...EMPTY_STATS }])));
    setState("ready");
  }, [organizationId]);

  useEffect(() => {
    setState("loading");
    reload();
  }, [reload]);

  const statsOf = useCallback((id: string): InvStats => stats[id] ?? EMPTY_STATS, [stats]);

  return { items, guests, statsOf, state, reload, setItems };
}
