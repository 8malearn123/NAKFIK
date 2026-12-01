import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import { accountOf, accountSearchText, loadAccountDirectory, type OpsAccountDirectory } from "@/components/admin/OpsAccounts";
import { OPS_MENU_ITEM, OPS_MENU_ITEM_DANGER, opsLoadError } from "@/components/admin/OpsPageHelpers";
import { confirmAction } from "@/components/app/ConfirmDialog";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatCard from "@/components/app/StatCard";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import type { Tables, TablesInsert } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import {
  ArrowLeft, ArrowRight, Ban, CalendarPlus, Check, Copy, CreditCard, Gift, Loader2, MoreHorizontal,
  Package, Pencil, Plus, Search, Trash2, TrendingUp, Users, X,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { describeError } from "@/lib/errors";
import { daysLeftLabel, formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

// حقل «نسخ الفعالية» أضيف بعد توليد أنواع قاعدة البيانات
type Plan = Tables<"subscription_plans"> & { allow_duplicate_event?: boolean | null };
type PlanPayload = TablesInsert<"subscription_plans"> & { allow_duplicate_event?: boolean };
type Sub = Tables<"account_subscriptions">;
type GrantOrg = Pick<Tables<"organizations">, "id" | "name" | "owner_id">;

// تمييز العدد بصيغته الصحيحة: 3 أشهر، 12 شهراً، 100 شهر
const countOf = (n: number, one: string, two: string, few: string, many: string) => {
  if (n === 2) return two;
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? few : tail >= 11 ? many : one}`;
};
const monthsLabel = (n: number) => (n === 1 ? "شهر واحد" : countOf(n, "شهر", "شهرين", "أشهر", "شهراً"));
const eventsLabel = (n: number) => (n === 1 ? "فعالية واحدة" : countOf(n, "فعالية", "فعاليتان", "فعاليات", "فعالية"));
const subscribersLabel = (n: number) =>
  n === 0 ? "بلا مشتركين" : n === 1 ? "مشترك واحد" : countOf(n, "مشترك", "مشتركان", "مشتركين", "مشتركاً");
const featuresLabel = (n: number) => (n === 1 ? "ميزة أخرى" : countOf(n, "ميزة أخرى", "ميزتان أخريان", "ميزات أخرى", "ميزة أخرى"));
// بعد «مرتبطة»: باشتراك واحد، باشتراكين، بـ 5 اشتراكات
const linkedSubsLabel = (n: number) =>
  n === 1 ? "باشتراك واحد" : n === 2 ? "باشتراكين" : `بـ ${countOf(n, "اشتراك", "اشتراكين", "اشتراكات", "اشتراكاً")}`;

const subscriptionStatus: Record<string, { label: string; tone: StatusTone }> = {
  active: { label: "نشط", tone: "success" },
  past_due: { label: "متأخر السداد", tone: "danger" },
  cancelled: { label: "ملغي", tone: "neutral" },
  expired: { label: "منتهي", tone: "neutral" },
  trialing: { label: "تجريبي", tone: "primary" },
};

type SubFilter = "all" | "active" | "expiring" | "expired" | "cancelled";
const SUB_FILTERS: { key: SubFilter; label: string }[] = [
  { key: "all", label: "كل الاشتراكات" },
  { key: "active", label: "النشطة" },
  { key: "expiring", label: "تنتهي خلال 7 أيام" },
  { key: "expired", label: "المنتهية" },
  { key: "cancelled", label: "الملغاة" },
];

const DAY = 86_400_000;

// نهاية الاشتراك الفعلية: التاريخ الذي يعتمده النظام عند السماح بإنشاء الفعاليات
const subEnd = (s: Sub) => s.expires_at || s.current_period_end || null;

// الحالة كما يعيشها المشترك: اشتراك مسجَّل «نشط» وانقضى تاريخه يُعامل منتهياً
const subState = (s: Sub, now: number): string => {
  if (s.status !== "active" && s.status !== "trialing") return s.status;
  const end = subEnd(s);
  return end && new Date(end).getTime() <= now ? "expired" : s.status;
};

const isExpiringSoon = (s: Sub, now: number) => {
  const end = subEnd(s);
  return subState(s, now) === "active" && !!end && new Date(end).getTime() <= now + 7 * DAY;
};

const matchesFilter = (s: Sub, filter: SubFilter, now: number) => {
  if (filter === "all") return true;
  if (filter === "expiring") return isExpiringSoon(s, now);
  return subState(s, now) === filter;
};

// إضافة أشهر دون القفز إلى الشهر التالي عند أيام 29 إلى 31
const addMonths = (from: Date, months: number) => {
  const d = new Date(from);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d;
};

const byOrder = (a: Plan, b: Plan) => (a.display_order || 0) - (b.display_order || 0);

const Field = ({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) => (
  <div className={cn("space-y-2", className)}>
    <Label>{label}</Label>
    {children}
  </div>
);

interface PlanEdit {
  name_ar: string;
  name_en: string;
  description_ar: string;
  price: number;
  max_events: number | null;
  validity_months: number;
  max_attendees_per_event: number | null;
  max_total_attendees: number | null;
  whatsapp_quota: number | null;
  features: string[];
  badge_color: string;
  display_order: number;
  allow_duplicate_event: boolean;
}

const emptyEdit: PlanEdit = {
  name_ar: "", name_en: "", description_ar: "",
  price: 0, max_events: 1, validity_months: 1,
  max_attendees_per_event: null, max_total_attendees: null,
  whatsapp_quota: null, features: [], badge_color: "", display_order: 0,
  allow_duplicate_event: true,
};

const Subscriptions = () => {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subscriptions, setSubscriptions] = useState<Sub[]>([]);
  const [accounts, setAccounts] = useState<OpsAccountDirectory>(new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editingPlan, setEditingPlan] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editData, setEditData] = useState<PlanEdit>(emptyEdit);
  const [newFeature, setNewFeature] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [busySubId, setBusySubId] = useState<string | null>(null);

  // التبويب وفلتر الحالة يُقرآن من الرابط، فتفتحهما روابط لوحة التحكم مباشرة ويبقيان عند التحديث
  const [params, setParams] = useSearchParams();
  const filterParam = params.get("filter");
  const subFilter: SubFilter = SUB_FILTERS.some((f) => f.key === filterParam) ? (filterParam as SubFilter) : "all";
  const tabParam = params.get("tab");
  const tab = tabParam === "subscribers" || (!tabParam && subFilter !== "all") ? "subscribers" : "plans";

  const patchParams = (changes: Record<string, string | null>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
      return next;
    }, { replace: true });
  const setTab = (value: string) => patchParams(value === "subscribers" ? { tab: "subscribers" } : { tab: null, filter: null });
  const setSubFilter = (value: string) => patchParams({ tab: "subscribers", filter: value === "all" ? null : value });

  // silent: تحديث بعد إجراء ناجح، لا يخفي القائمة المعروضة ولا يستبدلها بخطأ
  const reload = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setLoadError(null);
    }
    const [pl, subs] = await Promise.all([
      supabase.from("subscription_plans").select("*").order("display_order"),
      supabase.from("account_subscriptions").select("*").order("created_at", { ascending: false }),
    ]);
    const directory = pl.error || subs.error ? null : await loadAccountDirectory((subs.data ?? []).map((s) => s.account_id));
    const error = pl.error || subs.error || directory?.error;
    if (error || !directory) {
      const message = opsLoadError(error);
      if (silent) toast.error("تعذّر تحديث القائمة");
      else setLoadError(message);
    } else {
      setPlans(pl.data ?? []);
      setSubscriptions(subs.data ?? []);
      setAccounts(directory.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const now = Date.now();
  const activeSubs = subscriptions.filter((s) => subState(s, now) === "active");
  const activeValue = activeSubs.reduce((sum, s) => sum + Number(s.amount || 0), 0);

  // ===== منح باقة لمنظّم =====
  const [grantOpen, setGrantOpen] = useState(false);
  // null: لم تُحمَّل المؤسسات بعد
  const [grantOrgs, setGrantOrgs] = useState<GrantOrg[] | null>(null);
  const [grantOrgsError, setGrantOrgsError] = useState<string | null>(null);
  const [grantOrgId, setGrantOrgId] = useState("");
  const [grantPlanId, setGrantPlanId] = useState("");
  const [grantMonths, setGrantMonths] = useState(1);
  const [granting, setGranting] = useState(false);

  const loadGrantOrgs = async () => {
    setGrantOrgsError(null);
    const { data, error } = await supabase.from("organizations").select("id, name, owner_id").order("name");
    if (error) setGrantOrgsError(describeError(error, "تعذّر تحميل المؤسسات"));
    else setGrantOrgs(data ?? []);
  };

  const openGrant = (presetOrgId = "") => {
    setGrantOrgId(presetOrgId);
    setGrantOpen(true);
    if (grantOrgs === null) loadGrantOrgs();
  };

  const handleGrant = async () => {
    if (granting) return;
    const org = grantOrgs?.find((o) => o.id === grantOrgId);
    const plan = plans.find((p) => p.id === grantPlanId);
    if (!org || !plan) {
      toast.error("اختر المؤسسة والباقة أولاً");
      return;
    }
    setGranting(true);
    const months = grantMonths || plan.validity_months || 1;
    const start = new Date();
    const end = addMonths(start, months);

    // نُنشئ الاشتراك الجديد أولاً، فإن فشل بقي اشتراك المؤسسة السابق سارياً
    const { data: created, error } = await supabase.from("account_subscriptions").insert({
      account_id: org.owner_id,
      account_type: "organizer",
      plan_id: plan.id,
      status: "active",
      billing_cycle: "monthly",
      current_period_start: start.toISOString(),
      current_period_end: end.toISOString(),
      expires_at: end.toISOString(),
      amount: 0, // منحة إدارية لا تُحتسب في الإيرادات
      currency: "SAR",
      events_quota: plan.max_events ?? 0, // 0 = بلا حد
      events_used: 0,
    }).select("id").single();
    if (error || !created) {
      setGranting(false);
      toast.error(describeError(error, "تعذّر منح الباقة. حاول مرة أخرى"));
      return;
    }

    // ثم نلغي أي اشتراك نشط سابق حتى لا تتزاحم الاشتراكات
    const { error: cancelError } = await supabase
      .from("account_subscriptions")
      .update({ status: "cancelled", cancelled_at: start.toISOString() })
      .eq("account_id", org.owner_id)
      .eq("status", "active")
      .neq("id", created.id);
    setGranting(false);

    if (cancelError) {
      console.warn("[nakfeek]", cancelError.message);
      toast.warning(`مُنحت باقة «${plan.name_ar}»، لكن تعذّر إلغاء الاشتراك السابق`, {
        description: "ألغِه من قائمة المشتركين حتى لا يبقى للمؤسسة اشتراكان.",
      });
    } else {
      toast.success(`مُنحت باقة «${plan.name_ar}» لـ«${org.name}» لمدة ${monthsLabel(months)}`);
    }
    setGrantOpen(false);
    setGrantOrgId("");
    setGrantPlanId("");
    setGrantMonths(1);
    reload(true);
  };

  // ===== إجراءات المشتركين =====
  const patchSub = (id: string, changes: Partial<Sub>) =>
    setSubscriptions((prev) => prev.map((s) => (s.id === id ? { ...s, ...changes } : s)));

  const extendSub = async (sub: Sub) => {
    if (busySubId) return;
    const name = accountOf(accounts, sub.account_id).name;
    const end = subEnd(sub);
    const lapsed = !end || new Date(end).getTime() <= Date.now();
    const next = addMonths(lapsed ? new Date() : new Date(end), 1);
    const ok = await confirmAction({
      title: `تمديد اشتراك «${name}» شهراً؟`,
      description: lapsed
        ? `انتهى الاشتراك${end ? ` في ${formatDate(end)}` : ""}، وسيعود سارياً حتى ${formatDate(next)}.`
        : `ينتهي الاشتراك حالياً في ${formatDate(end)}، وسيصبح انتهاؤه في ${formatDate(next)}.`,
      confirmLabel: "تمديد شهراً",
    });
    if (!ok) return;
    setBusySubId(sub.id);
    const changes = { current_period_end: next.toISOString(), expires_at: next.toISOString() };
    const { error } = await supabase.from("account_subscriptions").update(changes).eq("id", sub.id);
    setBusySubId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر تمديد الاشتراك"));
      return;
    }
    patchSub(sub.id, changes);
    toast.success(`مُدّد اشتراك «${name}» حتى ${formatDate(next)}`);
  };

  const cancelSub = async (sub: Sub) => {
    if (busySubId) return;
    const name = accountOf(accounts, sub.account_id).name;
    const plan = plans.find((p) => p.id === sub.plan_id);
    const ok = await confirmAction({
      title: `إلغاء اشتراك «${name}»؟`,
      description: `يتوقف الاشتراك فوراً ويفقد الحساب مزايا ${plan ? `باقة «${plan.name_ar}»` : "باقته"}. لا يمكن التراجع عن الإلغاء، لكن يمكنك منحه باقة جديدة لاحقاً.`,
      confirmLabel: "إلغاء الاشتراك",
      cancelLabel: "تراجع",
      destructive: true,
    });
    if (!ok) return;
    setBusySubId(sub.id);
    const changes = { status: "cancelled" as const, cancelled_at: new Date().toISOString() };
    const { error } = await supabase.from("account_subscriptions").update(changes).eq("id", sub.id);
    setBusySubId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر إلغاء الاشتراك"));
      return;
    }
    patchSub(sub.id, changes);
    toast.success(`أُلغي اشتراك «${name}»`);
  };

  // ===== الباقات =====
  const togglePlanActive = async (plan: Plan) => {
    if (busyPlanId) return;
    const next = !plan.is_active;
    setBusyPlanId(plan.id);
    const { error } = await supabase.from("subscription_plans").update({ is_active: next }).eq("id", plan.id);
    setBusyPlanId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر تحديث الباقة"));
      return;
    }
    setPlans((prev) => prev.map((p) => (p.id === plan.id ? { ...p, is_active: next } : p)));
    if (next) toast.success(`فُعّلت باقة «${plan.name_ar}»`);
    else toast.success(`أُوقفت باقة «${plan.name_ar}»`, { description: "لن تُعرض للمنظمين، واشتراكاتها الحالية تبقى سارية." });
  };

  const startCreate = () => {
    setCreating(true);
    setEditingPlan(null);
    setEditData({ ...emptyEdit, display_order: plans.length });
    setNewFeature("");
  };

  const startEdit = (plan: Plan) => {
    setCreating(false);
    setEditingPlan(plan.id);
    setEditData({
      name_ar: plan.name_ar || "",
      name_en: plan.name_en || "",
      description_ar: plan.description_ar || "",
      price: plan.price || plan.price_per_event || 0,
      max_events: plan.max_events ?? 1,
      validity_months: plan.validity_months || 1,
      max_attendees_per_event: plan.max_attendees_per_event,
      max_total_attendees: plan.max_total_attendees,
      whatsapp_quota: plan.whatsapp_quota,
      features: Array.isArray(plan.features) ? (plan.features as string[]) : [],
      badge_color: plan.badge_color || "",
      display_order: plan.display_order || 0,
      allow_duplicate_event: plan.allow_duplicate_event ?? true,
    });
    setNewFeature("");
  };

  const cancelEdit = () => { setEditingPlan(null); setCreating(false); };

  const buildPayload = (): PlanPayload => ({
    name_ar: editData.name_ar.trim(),
    name_en: editData.name_en || null,
    description_ar: editData.description_ar || null,
    target_type: "organizer",
    price: editData.price,
    price_monthly: 0,
    price_yearly: 0,
    price_per_event: editData.price,
    max_events: editData.max_events,
    validity_months: editData.validity_months,
    max_attendees_per_event: editData.max_attendees_per_event,
    max_total_attendees: editData.max_total_attendees,
    whatsapp_quota: editData.whatsapp_quota,
    features: editData.features,
    badge_color: editData.badge_color || null,
    display_order: editData.display_order,
    allow_duplicate_event: editData.allow_duplicate_event,
  });

  // عند فشل الحفظ تبقى النافذة مفتوحة بما كُتب فيها
  const savePlan = async () => {
    if (savingPlan) return;
    const payload = buildPayload();
    if (!payload.name_ar) { toast.error("اسم الباقة مطلوب"); return; }
    if (!Number.isFinite(editData.price) || editData.price < 0) { toast.error("أدخل سعراً صحيحاً للباقة"); return; }

    setSavingPlan(true);
    // الأنواع المولّدة لا تعرف حقل «نسخ الفعالية»، فنمرر الكائن نفسه بنوع الجدول
    const row = payload as TablesInsert<"subscription_plans">;
    // خادم لم يُضف إليه بعد خيار «نسخ الفعالية»: نحفظ الباقة بدونه ونخبر المدير
    let savedWithoutDuplicate = false;
    try {
      if (creating) {
        // الباقة الجديدة نشطة صراحةً، كما هي القيمة الافتراضية في قاعدة البيانات
        const insertPlan = () => supabase.from("subscription_plans").insert({ ...row, is_active: true }).select().single();
        let { data, error } = await insertPlan();
        if (error?.message?.includes("allow_duplicate_event")) {
          delete payload.allow_duplicate_event;
          savedWithoutDuplicate = true;
          ({ data, error } = await insertPlan());
        }
        if (error || !data) { toast.error(describeError(error, "تعذّر إنشاء الباقة")); return; }
        const created: Plan = data;
        setPlans((prev) => [...prev, created].sort(byOrder));
      } else if (editingPlan) {
        let { error } = await supabase.from("subscription_plans").update(row).eq("id", editingPlan);
        if (error?.message?.includes("allow_duplicate_event")) {
          delete payload.allow_duplicate_event;
          savedWithoutDuplicate = true;
          ({ error } = await supabase.from("subscription_plans").update(row).eq("id", editingPlan));
        }
        if (error) { toast.error(describeError(error, "تعذّر حفظ الباقة")); return; }
        setPlans((prev) => prev.map((p) => (p.id === editingPlan ? { ...p, ...payload } : p)).sort(byOrder));
      }
      if (savedWithoutDuplicate) {
        toast.warning(`حُفظت باقة «${payload.name_ar}» دون خيار «نسخ الفعالية»`, { description: "الخيار غير متاح حالياً، وبقية بيانات الباقة محفوظة." });
      } else {
        toast.success(creating ? `أُنشئت باقة «${payload.name_ar}»` : `حُفظت تعديلات باقة «${payload.name_ar}»`);
      }
      cancelEdit();
    } finally {
      setSavingPlan(false);
    }
  };

  const deletePlan = async (plan: Plan) => {
    if (busyPlanId) return;
    // الباقة المرتبطة باشتراكات لا تُحذف من قاعدة البيانات، فنوضح السبب قبل المحاولة
    const linked = subscriptions.filter((s) => s.plan_id === plan.id).length;
    if (linked > 0) {
      toast.error(`لا يمكن حذف باقة «${plan.name_ar}»`, {
        description: `مرتبطة ${linkedSubsLabel(linked)}. أوقفها بدلاً من حذفها حتى لا تُعرض للمنظمين.`,
        duration: 8000,
      });
      return;
    }
    const ok = await confirmAction({
      title: `حذف باقة «${plan.name_ar}»؟`,
      description: "لن تُعرض للمنظمين بعد الآن، ولا يمكن التراجع عن الحذف.",
      confirmLabel: "حذف الباقة",
      destructive: true,
    });
    if (!ok) return;
    setBusyPlanId(plan.id);
    const { error } = await supabase.from("subscription_plans").delete().eq("id", plan.id);
    setBusyPlanId(null);
    if (error) {
      toast.error(describeError(error, "تعذّر حذف الباقة"));
      return;
    }
    setPlans((prev) => prev.filter((p) => p.id !== plan.id));
    toast.success(`حُذفت باقة «${plan.name_ar}»`);
  };

  const moveOrder = async (plan: Plan, dir: -1 | 1) => {
    if (busyPlanId) return;
    const sorted = [...plans].sort(byOrder);
    const idx = sorted.findIndex((p) => p.id === plan.id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    [sorted[idx], sorted[swapIdx]] = [sorted[swapIdx], sorted[idx]];
    // نعيد ترقيم الترتيب بحسب الموضع، فلا يتعطل التبديل حين تتساوى أرقام باقتين
    const changed = sorted
      .map((p, position) => ({ id: p.id, from: p.display_order ?? 0, to: position }))
      .filter((c) => c.from !== c.to);
    setBusyPlanId(plan.id);
    const results = await Promise.all(
      changed.map((c) => supabase.from("subscription_plans").update({ display_order: c.to }).eq("id", c.id)),
    );
    setBusyPlanId(null);
    const failed = results.find((r) => r.error);
    if (failed) {
      toast.error(describeError(failed.error, "تعذّر تغيير ترتيب الباقات"));
      reload(true);
      return;
    }
    setPlans(sorted.map((p, position) => ({ ...p, display_order: position })));
  };

  const addFeature = () => {
    if (!newFeature.trim()) return;
    setEditData((d) => ({ ...d, features: [...d.features, newFeature.trim()] }));
    setNewFeature("");
  };

  const removeFeature = (index: number) => {
    setEditData((d) => ({ ...d, features: d.features.filter((_, i) => i !== index) }));
  };

  const statusBadge = (state: string, className?: string) => {
    const s = subscriptionStatus[state] || { label: state, tone: "neutral" as const };
    return <StatusBadge tone={s.tone} className={className}>{s.label}</StatusBadge>;
  };

  const numOrNull = (v: string) => { const n = parseInt(v); return isNaN(n) ? null : n; };

  if (loading || loadError) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <PageHeader title="إدارة الاشتراكات" />
          {loadError ? (
            <div className="rounded-2xl bg-card shadow-soft">
              <ErrorState description={loadError} onRetry={() => reload()} />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
                {[1, 2, 3, 4].map((i) => <div key={i} className="h-[126px] animate-pulse rounded-2xl bg-card shadow-soft" />)}
              </div>
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {[1, 2, 3].map((i) => <div key={i} className="h-96 animate-pulse rounded-2xl bg-card shadow-soft" />)}
              </div>
            </>
          )}
        </div>
      </AdminLayout>
    );
  }

  const isFormOpen = creating || !!editingPlan;
  const planName = (id: string) => plans.find((p) => p.id === id)?.name_ar || "";
  const query = search.trim().toLowerCase();
  const visibleSubs = subscriptions.filter((s) => {
    if (!matchesFilter(s, subFilter, now)) return false;
    if (!query) return true;
    return `${accountSearchText(accountOf(accounts, s.account_id))} ${planName(s.plan_id).toLowerCase()}`.includes(query);
  });
  const filterCount = (key: SubFilter) => subscriptions.filter((s) => matchesFilter(s, key, now)).length;
  const resetSubFilters = () => { setSearch(""); setSubFilter("all"); };
  // نحجز سطري الوصف في كل البطاقات حتى تبقى صفوفها متحاذية
  const anyDescription = plans.some((p) => p.description_ar);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="إدارة الاشتراكات"
          actions={
            <>
              <Button variant="outline" onClick={() => openGrant()}><Gift className="h-4 w-4" /> منح باقة لمنظّم</Button>
              <Button onClick={startCreate}><Plus className="h-4 w-4" /> إضافة باقة</Button>
            </>
          }
        />

        <div className="grid grid-cols-2 gap-3 sm:gap-6 xl:grid-cols-4">
          <StatCard label="الباقات" value={formatNumber(plans.length)} icon={Package} />
          <StatCard label="باقات نشطة" value={formatNumber(plans.filter((p) => p.is_active).length)} icon={Check} />
          <StatCard label="اشتراكات نشطة" value={formatNumber(activeSubs.length)} icon={Users} to="/admin/subscriptions?tab=subscribers&filter=active" />
          <StatCard label="قيمة الاشتراكات النشطة" value={formatNumber(Math.round(activeValue))} unit="ر.س" icon={TrendingUp} />
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="plans">الباقات</TabsTrigger>
            <TabsTrigger value="subscribers" className="gap-1.5">
              المشتركون
              <span className="text-xs font-normal text-muted-foreground">{formatNumber(subscriptions.length)}</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="plans" className="mt-6">
            {plans.length === 0 ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState
                  icon={Package}
                  title="لا توجد باقات بعد"
                  description="أضف أول باقة ليتمكن المنظمون من الاشتراك."
                  action={<Button variant="soft" size="sm" onClick={startCreate}><Plus className="h-4 w-4" /> إضافة باقة</Button>}
                />
              </div>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {plans.map((plan, idx) => {
                  const features = Array.isArray(plan.features) ? (plan.features as string[]) : [];
                  const subsCount = activeSubs.filter((s) => s.plan_id === plan.id).length;
                  const price = plan.price ?? plan.price_per_event ?? 0;
                  const canDuplicate = plan.allow_duplicate_event ?? true;
                  const busy = busyPlanId === plan.id;
                  const limit = (value: number | null | undefined) => (value == null ? "غير محدود" : formatNumber(value));
                  const specs: [string, string][] = [
                    ["الفعاليات", limit(plan.max_events)],
                    ["المدة", monthsLabel(plan.validity_months || 1)],
                    ["حضور / فعالية", limit(plan.max_attendees_per_event)],
                    ["إجمالي الحضور", limit(plan.max_total_attendees)],
                  ];

                  return (
                    <article key={plan.id} className={`flex min-w-0 flex-col gap-4 rounded-2xl bg-card p-5 shadow-soft ${plan.is_active ? "" : "opacity-70"}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold leading-6">{plan.name_ar}</h3>
                          {anyDescription && <p className="mt-0.5 line-clamp-2 min-h-10 text-[13px] leading-5 text-muted-foreground">{plan.description_ar}</p>}
                        </div>
                        <Switch checked={!!plan.is_active} disabled={busy} onCheckedChange={() => togglePlanActive(plan)} aria-label={`تفعيل باقة ${plan.name_ar}`} />
                      </div>

                      <div className="flex items-baseline justify-between gap-3">
                        <p className="flex items-baseline gap-1">
                          <span className="text-[32px] font-bold leading-10">{price === 0 ? "مجاناً" : formatNumber(Number(price))}</span>
                          {price > 0 && <span className="text-sm font-semibold text-muted-foreground">ر.س</span>}
                        </p>
                        <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
                          <Users className="h-3.5 w-3.5" /> {subscribersLabel(subsCount)}
                        </span>
                      </div>

                      <dl className="space-y-2 rounded-xl bg-muted/50 p-4 text-[13px] leading-5">
                        {specs.map(([label, value]) => (
                          <div key={label} className="flex items-center justify-between gap-3">
                            <dt className="text-muted-foreground">{label}</dt>
                            <dd className="font-semibold">{value}</dd>
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-muted-foreground">نسخ الفعالية</dt>
                          <dd><StatusBadge tone={canDuplicate ? "success" : "danger"}>{canDuplicate ? "مسموح" : "غير مسموح"}</StatusBadge></dd>
                        </div>
                      </dl>

                      {features.length > 0 && (
                        <div className="space-y-1.5">
                          {features.slice(0, 3).map((f, i) => (
                            <div key={i} className="flex items-center gap-2 text-[13px] leading-5 text-muted-foreground">
                              <Check className="h-3.5 w-3.5 flex-none text-primary" />
                              <span className="line-clamp-1">{f}</span>
                            </div>
                          ))}
                          {features.length > 3 && <p className="text-xs text-muted-foreground">و{featuresLabel(features.length - 3)}</p>}
                        </div>
                      )}

                      <div className="mt-auto flex items-center gap-2 pt-1">
                        <Button size="sm" variant="soft" className="h-10 flex-1 sm:h-9" onClick={() => startEdit(plan)}>
                          <Pencil className="h-[15px] w-[15px]" /> تعديل
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="outline" className="h-10 w-10 flex-none sm:h-9 sm:w-9" aria-label={`المزيد من إجراءات باقة ${plan.name_ar}`} disabled={busy}>
                              {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <MoreHorizontal className="h-[18px] w-[18px]" />}
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-56">
                            <DropdownMenuItem className={OPS_MENU_ITEM} disabled={idx === 0} onClick={() => moveOrder(plan, -1)}><ArrowRight className="h-4 w-4" /> تقديم في الترتيب</DropdownMenuItem>
                            <DropdownMenuItem className={OPS_MENU_ITEM} disabled={idx === plans.length - 1} onClick={() => moveOrder(plan, 1)}><ArrowLeft className="h-4 w-4" /> تأخير في الترتيب</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className={OPS_MENU_ITEM_DANGER} onClick={() => deletePlan(plan)}><Trash2 className="h-4 w-4" /> حذف</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="subscribers" className="mt-6 space-y-6">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full sm:w-72">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="بحث باسم المشترك أو الباقة..."
                  aria-label="بحث في المشتركين"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="ps-10"
                />
              </div>
              <Select value={subFilter} onValueChange={setSubFilter}>
                <SelectTrigger aria-label="حالة الاشتراك" className="h-10 w-full gap-2 font-medium sm:w-auto sm:min-w-[210px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SUB_FILTERS.map((f) => (
                    <SelectItem key={f.key} value={f.key}>{f.label} ({formatNumber(filterCount(f.key))})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {visibleSubs.length === 0 ? (
              <div className="rounded-2xl bg-card shadow-soft">
                {subscriptions.length === 0 ? (
                  <EmptyState
                    icon={CreditCard}
                    title="لا توجد اشتراكات بعد"
                    description="تظهر هنا اشتراكات المنظمين في الباقات."
                    action={<Button variant="soft" size="sm" onClick={() => openGrant()}><Gift className="h-4 w-4" /> منح باقة لمنظّم</Button>}
                  />
                ) : (
                  <EmptyState
                    icon={Search}
                    title="لا توجد اشتراكات مطابقة"
                    description="جرّب تغيير نص البحث أو حالة الاشتراك."
                    action={<Button variant="outline" size="sm" onClick={resetSubFilters}><X className="h-4 w-4" /> عرض كل الاشتراكات</Button>}
                  />
                )}
              </div>
            ) : (
              <Panel flush>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">المشترك</TableHead>
                      <TableHead className="hidden sm:table-cell">الباقة</TableHead>
                      <TableHead className="hidden sm:table-cell">المبلغ</TableHead>
                      <TableHead className="hidden sm:table-cell">تاريخ البدء</TableHead>
                      <TableHead className="hidden sm:table-cell">تاريخ الانتهاء</TableHead>
                      <TableHead className="hidden sm:table-cell">الحالة</TableHead>
                      <TableHead className="w-14 pe-4 sm:pe-6"><span className="sr-only">إجراءات</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleSubs.map((sub) => {
                      const account = accountOf(accounts, sub.account_id);
                      const state = subState(sub, now);
                      const end = subEnd(sub);
                      const expiring = isExpiringSoon(sub, now);
                      const amount = Number(sub.amount) > 0 ? `${formatNumber(Number(sub.amount))} ر.س` : "مجاناً";
                      const endNote = expiring && end ? `ينتهي ${daysLeftLabel(end)}` : null;
                      const cancelledNote = state === "cancelled" && sub.cancelled_at ? `أُلغي في ${formatDate(sub.cancelled_at)}` : null;
                      // سطر واحد على الهاتف يلخص موعد الانتهاء بحسب الحالة
                      const endSummary = state === "cancelled"
                        ? cancelledNote
                        : endNote ?? (end ? `${state === "expired" ? "انتهى" : "ينتهي"} في ${formatDate(end)}` : null);
                      const busy = busySubId === sub.id;
                      const canExtend = sub.status === "active";
                      const canCancel = sub.status === "active" || sub.status === "trialing" || sub.status === "past_due";
                      const canRegrant = !canCancel && !!account.organizationId;
                      return (
                        <TableRow key={sub.id}>
                          <TableCell className="ps-6">
                            <p className="font-semibold leading-[22px] sm:whitespace-nowrap">{account.name}</p>
                            {account.detail && <p className="text-xs leading-[18px] text-muted-foreground"><bdi>{account.detail}</bdi></p>}
                            {/* على الهاتف تُطوى بقية الأعمدة تحت اسم المشترك ليبقى زر الإجراءات ظاهراً */}
                            <div className="mt-1.5 space-y-1 text-xs leading-[18px] text-muted-foreground sm:hidden">
                              <p>{[planName(sub.plan_id), amount].filter(Boolean).join("، ")}</p>
                              {endSummary && <p className={expiring ? "font-semibold text-[#9A5F12]" : undefined}>{endSummary}</p>}
                              {statusBadge(state)}
                            </div>
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap font-semibold sm:table-cell">{planName(sub.plan_id) || "—"}</TableCell>
                          <TableCell className="hidden whitespace-nowrap sm:table-cell">{amount}</TableCell>
                          <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">{formatDate(sub.current_period_start)}</TableCell>
                          <TableCell className="hidden whitespace-nowrap sm:table-cell">
                            <p className="text-muted-foreground">{end ? formatDate(end) : "—"}</p>
                            {endNote && <p className="text-xs font-semibold leading-[18px] text-[#9A5F12]">{endNote}</p>}
                            {cancelledNote && <p className="text-xs leading-[18px] text-muted-foreground">{cancelledNote}</p>}
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">{statusBadge(state)}</TableCell>
                          <TableCell className="pe-4 text-end sm:pe-6">
                            {(canExtend || canCancel || canRegrant) && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button size="icon" variant="ghost" className="h-10 w-10 flex-none text-muted-foreground" aria-label={`إجراءات اشتراك ${account.name}`} disabled={busy}>
                                    {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <MoreHorizontal className="h-[18px] w-[18px]" />}
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-56">
                                  {canExtend && <DropdownMenuItem className={OPS_MENU_ITEM} onClick={() => extendSub(sub)}><CalendarPlus className="h-4 w-4" /> تمديد شهراً</DropdownMenuItem>}
                                  {canRegrant && <DropdownMenuItem className={OPS_MENU_ITEM} onClick={() => openGrant(account.organizationId ?? "")}><Gift className="h-4 w-4" /> منح باقة جديدة</DropdownMenuItem>}
                                  {canExtend && canCancel && <DropdownMenuSeparator />}
                                  {canCancel && <DropdownMenuItem className={OPS_MENU_ITEM_DANGER} onClick={() => cancelSub(sub)}><Ban className="h-4 w-4" /> إلغاء الاشتراك</DropdownMenuItem>}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Panel>
            )}
          </TabsContent>
        </Tabs>

        {/* نافذة منح باقة */}
        <Dialog open={grantOpen} onOpenChange={(next) => { if (!granting) setGrantOpen(next); }}>
          <DialogContent dir="rtl" aria-describedby={undefined} className="w-[calc(100%-1.5rem)] rounded-2xl max-w-md">
            <DialogHeader className="pe-6 text-start">
              <DialogTitle>منح باقة لمنظّم</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <Field label="المؤسسة">
                <Select value={grantOrgId} onValueChange={setGrantOrgId} disabled={!grantOrgs?.length}>
                  <SelectTrigger>
                    <SelectValue placeholder={grantOrgs === null && !grantOrgsError ? "جارٍ تحميل المؤسسات..." : "اختر المؤسسة"} />
                  </SelectTrigger>
                  <SelectContent>
                    {(grantOrgs ?? []).map((o) => (
                      <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {grantOrgsError && (
                  <p className="text-xs leading-[18px] text-destructive">
                    {grantOrgsError}.{" "}
                    <button type="button" className="font-semibold underline underline-offset-2" onClick={loadGrantOrgs}>إعادة المحاولة</button>
                  </p>
                )}
                {grantOrgs?.length === 0 && <p className="text-xs leading-[18px] text-muted-foreground">لا توجد مؤسسات مسجلة بعد.</p>}
              </Field>
              <Field label="الباقة">
                <Select
                  value={grantPlanId}
                  onValueChange={(v) => {
                    setGrantPlanId(v);
                    const p = plans.find((pl) => pl.id === v);
                    if (p?.validity_months) setGrantMonths(p.validity_months);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="اختر الباقة" />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.filter((p) => p.is_active).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name_ar}، {p.max_events ? eventsLabel(p.max_events) : "فعاليات غير محدودة"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="المدة (بالأشهر)">
                <Input
                  type="number"
                  min={1}
                  max={36}
                  value={grantMonths}
                  onChange={(e) => setGrantMonths(Math.min(36, Math.max(1, Number(e.target.value))))}
                />
              </Field>
              <p className="rounded-xl bg-muted/50 p-3 text-xs leading-[18px] text-muted-foreground">
                ستُمنح الباقة مجاناً (منحة إدارية لا تُحتسب في الإيرادات)، وسيُلغى أي اشتراك نشط سابق لهذه المؤسسة.
              </p>
            </div>
            <DialogFooter className="flex-col sm:flex-row">
              <Button onClick={handleGrant} disabled={granting}>
                {granting && <Loader2 className="h-4 w-4 animate-spin" />}
                {granting ? "جارٍ المنح..." : "منح الباقة"}
              </Button>
              <Button variant="outline" onClick={() => setGrantOpen(false)} disabled={granting}>إلغاء</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* نافذة إنشاء الباقة وتعديلها */}
        <Dialog open={isFormOpen} onOpenChange={(next) => { if (!next && !savingPlan) cancelEdit(); }}>
          <DialogContent dir="rtl" aria-describedby={undefined} className="max-h-[90vh] w-[calc(100%-1.5rem)] rounded-2xl max-w-2xl overflow-y-auto">
            <DialogHeader className="pe-6 text-start">
              <DialogTitle>{creating ? "باقة جديدة" : "تعديل الباقة"}</DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="اسم الباقة (عربي) *">
                  <Input value={editData.name_ar} onChange={e => setEditData(d => ({ ...d, name_ar: e.target.value }))} />
                </Field>
                <Field label="اسم الباقة (إنجليزي)">
                  <Input value={editData.name_en} onChange={e => setEditData(d => ({ ...d, name_en: e.target.value }))} dir="ltr" />
                </Field>
              </div>

              <Field label="الوصف">
                <Textarea rows={2} value={editData.description_ar} onChange={e => setEditData(d => ({ ...d, description_ar: e.target.value }))} />
              </Field>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Field label="السعر (ر.س)">
                  <Input type="number" min={0} value={editData.price} onChange={e => setEditData(d => ({ ...d, price: Number(e.target.value) }))} />
                </Field>
                <Field label="عدد الفعاليات">
                  <Input type="number" value={editData.max_events ?? ""} onChange={e => setEditData(d => ({ ...d, max_events: numOrNull(e.target.value) }))} placeholder="غير محدود" />
                </Field>
                <Field label="المدة (أشهر)">
                  <Input type="number" min={1} value={editData.validity_months} onChange={e => setEditData(d => ({ ...d, validity_months: parseInt(e.target.value) || 1 }))} />
                </Field>
                <Field label="حضور / فعالية">
                  <Input type="number" value={editData.max_attendees_per_event ?? ""} onChange={e => setEditData(d => ({ ...d, max_attendees_per_event: numOrNull(e.target.value) }))} placeholder="غير محدود" />
                </Field>
                <Field label="إجمالي الحضور">
                  <Input type="number" value={editData.max_total_attendees ?? ""} onChange={e => setEditData(d => ({ ...d, max_total_attendees: numOrNull(e.target.value) }))} placeholder="غير محدود" />
                </Field>
                <Field label="واتساب">
                  <Input type="number" value={editData.whatsapp_quota ?? ""} onChange={e => setEditData(d => ({ ...d, whatsapp_quota: numOrNull(e.target.value) }))} placeholder="0" />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <Field label="لون الشارة">
                  <Input value={editData.badge_color} onChange={e => setEditData(d => ({ ...d, badge_color: e.target.value }))} dir="ltr" placeholder="#7c3aed" />
                </Field>
                <Field label="ترتيب العرض">
                  <Input type="number" value={editData.display_order} onChange={e => setEditData(d => ({ ...d, display_order: parseInt(e.target.value) || 0 }))} />
                </Field>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
                    <Copy className="h-[18px] w-[18px]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-[22px]">نسخ الفعالية</p>
                    <p className="text-xs leading-[18px] text-muted-foreground">السماح للمنظّم بنسخ فعالياته في هذه الباقة</p>
                  </div>
                </div>
                <Switch
                  checked={editData.allow_duplicate_event}
                  onCheckedChange={(v) => setEditData(d => ({ ...d, allow_duplicate_event: v }))}
                  aria-label="نسخ الفعالية"
                />
              </div>

              <Field label="المميزات">
                {editData.features.length > 0 && (
                  <div className="space-y-1.5">
                    {editData.features.map((f, i) => (
                      <div key={i} className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-1.5">
                        <Check className="h-3.5 w-3.5 flex-none text-primary" />
                        <span className="flex-1 text-[13px] leading-5">{f}</span>
                        <button type="button" aria-label="حذف الميزة" onClick={() => removeFeature(i)} className="text-destructive hover:text-destructive/80">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <Input
                    value={newFeature}
                    onChange={e => setNewFeature(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addFeature())}
                    placeholder="أضف ميزة جديدة..."
                    className="flex-1"
                  />
                  <Button size="icon" variant="outline" aria-label="إضافة ميزة" className="flex-none" onClick={addFeature}><Plus className="h-4 w-4" /></Button>
                </div>
              </Field>
            </div>

            <DialogFooter className="flex-col sm:flex-row">
              <Button onClick={savePlan} disabled={savingPlan}>
                {savingPlan && <Loader2 className="h-4 w-4 animate-spin" />}
                {savingPlan ? "جارٍ الحفظ..." : creating ? "إنشاء الباقة" : "حفظ التعديلات"}
              </Button>
              <Button variant="outline" onClick={cancelEdit} disabled={savingPlan}>إلغاء</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AdminLayout>
  );
};

export default Subscriptions;
