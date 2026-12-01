import { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import FilterTabs, { type FilterTab } from "@/components/admin/FilterTabs";
import OpsRowsSkeleton from "@/components/admin/OpsRowsSkeleton";
import { loadErrorText } from "@/components/admin/labels";
import { useQueryTab } from "@/components/admin/useQueryTab";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import StatusBadge, { type StatusTone } from "@/components/app/StatusBadge";
import { supabase } from "@/integrations/supabase/client";
import { useImpersonation } from "@/contexts/ImpersonationContext";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { LogIn, Plus, Search, Users, X } from "lucide-react";

const accountTypeLabels: Record<string, { label: string; tone: StatusTone }> = {
  attendee: { label: "حاضر", tone: "neutral" },
  organizer: { label: "منظّم", tone: "primary" },
  venue_owner: { label: "صاحب مكان", tone: "success" },
};

// أنواع الحسابات التي لها لوحة يمكن فتحها، ونص زر الدخول لكل منها
const AREAS: Record<string, { path: string; action: string; entered: string }> = {
  organizer: { path: "/dashboard", action: "دخول كالمنظم", entered: "دخلت كالمنظم" },
  attendee: { path: "/my-tickets", action: "دخول كالحاضر", entered: "دخلت كالحاضر" },
};
const NO_AREA = "لا توجد لوحة لهذا النوع من الحسابات حالياً";

// أحدث الحسابات فقط، ويُذكر تحت الجدول إن كان في المنصة أكثر منها
const LIMIT = 200;

const TYPE_TABS = ["all", "attendee", "organizer", "venue_owner"] as const;
type TypeTab = (typeof TYPE_TABS)[number];

// تمييز العدد بصيغته الصحيحة بعد «من»: 3 مستخدمين، 11 مستخدماً، 200 مستخدم
const usersLabel = (n: number) => {
  if (n === 1) return "مستخدم واحد";
  if (n === 2) return "مستخدمَين";
  const tail = n % 100;
  return `${formatNumber(n)} ${tail >= 3 && tail <= 10 ? "مستخدمين" : tail >= 11 ? "مستخدماً" : "مستخدم"}`;
};

interface UserRow {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  account_type: string;
  created_at: string | null;
}

const AllUsers = () => {
  const [users, setUsers] = useState<UserRow[]>([]);
  // عدد الحسابات الفعلي في قاعدة البيانات، وقد يزيد على ما حُمِّل
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useQueryTab<TypeTab>("type", TYPE_TABS, "all");
  const [sortBy, setSortBy] = useState<string>("newest");
  const { startImpersonation } = useImpersonation();
  const navigate = useNavigate();
  const { pathname, search: query } = useLocation();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error, count } = await supabase
      .from("profiles")
      .select("id, full_name, email, phone, account_type, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(LIMIT);
    if (error) {
      setLoadError(loadErrorText(error));
      setLoading(false);
      return;
    }
    setUsers(data ?? []);
    setTotal(count ?? (data ?? []).length);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = users.reduce((acc, u) => {
    acc[u.account_type] = (acc[u.account_type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const q = search.trim().toLowerCase();
  const filtered = users
    .filter((u) => {
      if (typeFilter !== "all" && u.account_type !== typeFilter) return false;
      if (!q) return true;
      return u.full_name?.toLowerCase().includes(q) || u.email?.toLowerCase().includes(q) || u.phone?.includes(q);
    })
    .sort((a, b) => {
      if (sortBy === "name") return (a.full_name || "").localeCompare(b.full_name || "", "ar");
      const da = a.created_at ? new Date(a.created_at).getTime() : 0;
      const db = b.created_at ? new Date(b.created_at).getTime() : 0;
      return sortBy === "oldest" ? da - db : db - da;
    });

  const tabs: FilterTab<TypeTab>[] = [
    { key: "all", label: "الكل", count: users.length },
    { key: "attendee", label: "الحاضرون", count: counts.attendee || 0 },
    { key: "organizer", label: "المنظّمون", count: counts.organizer || 0 },
    // لم تعد المنصة تنشئ حسابات أصحاب أماكن، فتبويبها يظهر فقط إن وُجدت حسابات قديمة
    ...(counts.venue_owner || typeFilter === "venue_owner" ? [{ key: "venue_owner" as const, label: "أصحاب الأماكن", count: counts.venue_owner || 0 }] : []),
  ];

  const handleImpersonate = (user: UserRow) => {
    const area = AREAS[user.account_type];
    // لا لوحة لهذا النوع: نوضح السبب بدل فتح صفحة غير موجودة
    if (!area) {
      toast.info(NO_AREA);
      return;
    }
    startImpersonation(
      { id: user.id, full_name: user.full_name, email: user.email, account_type: user.account_type },
      `${pathname}${query}`,
    );
    toast.success(`${area.entered} «${user.full_name || user.email || "مستخدم"}»`);
    navigate(area.path);
  };

  const resetFilters = () => {
    setSearch("");
    setTypeFilter("all");
  };
  const capped = total !== null && total > users.length;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader
          title="جميع المستخدمين"
          description={loading || loadError || users.length === 0 ? undefined : `${formatNumber(filtered.length)} من ${usersLabel(users.length)}`}
        />

        {loading ? (
          <OpsRowsSkeleton />
        ) : loadError ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <ErrorState description={loadError} onRetry={load} />
          </div>
        ) : users.length === 0 ? (
          <div className="rounded-2xl bg-card shadow-soft">
            <EmptyState
              icon={Users}
              title="لا يوجد مستخدمون بعد"
              action={<Button asChild size="sm" className="h-10 sm:h-9"><Link to="/admin/users/invite"><Plus className="h-4 w-4" /> دعوة حساب</Link></Button>}
            />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2.5">
              <FilterTabs label="نوع الحساب" tabs={tabs} value={typeFilter} onChange={setTypeFilter} />
              <div className="relative w-full sm:ms-auto sm:w-64">
                <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="بحث بالاسم أو البريد أو الجوال..."
                  aria-label="بحث في المستخدمين"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="ps-10"
                />
              </div>
              <Select value={sortBy} onValueChange={setSortBy}>
                <SelectTrigger aria-label="الترتيب" className="h-10 w-full gap-2 font-medium sm:w-auto sm:min-w-[150px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">الأحدث تسجيلاً</SelectItem>
                  <SelectItem value="oldest">الأقدم تسجيلاً</SelectItem>
                  <SelectItem value="name">حسب الاسم</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl bg-card shadow-soft">
                <EmptyState
                  icon={Search}
                  title="لا يوجد مستخدمون مطابقون"
                  description="جرّب تبويباً آخر أو غيّر نص البحث."
                  action={<Button variant="outline" size="sm" className="h-10 sm:h-9" onClick={resetFilters}><X className="h-4 w-4" /> عرض كل المستخدمين</Button>}
                />
              </div>
            ) : (
              <Panel flush>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-6">الاسم</TableHead>
                      <TableHead className="hidden sm:table-cell">البريد</TableHead>
                      <TableHead className="hidden xl:table-cell">الجوال</TableHead>
                      <TableHead className="hidden sm:table-cell">النوع</TableHead>
                      <TableHead className="hidden xl:table-cell">التسجيل</TableHead>
                      <TableHead className="w-14 pe-4 sm:pe-6 lg:w-auto"><span className="sr-only">إجراءات</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.map((u) => {
                      const typeInfo = accountTypeLabels[u.account_type] || { label: u.account_type, tone: "neutral" as const };
                      const area = AREAS[u.account_type];
                      const action = area?.action ?? "دخول";
                      return (
                        <TableRow key={u.id}>
                          <TableCell className="ps-6">
                            <div className="flex items-start gap-3">
                              <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-secondary text-sm font-bold text-primary">
                                {u.full_name?.trim().charAt(0) || "؟"}
                              </span>
                              <div className="min-w-0">
                                <p className="font-semibold leading-[22px] xl:leading-9">{u.full_name || "بلا اسم"}</p>
                                {/* الأعمدة المخفية على الشاشات الأضيق تُطوى تحت الاسم ليبقى زر الدخول ظاهراً */}
                                <div className="space-y-1 text-xs leading-[18px] text-muted-foreground xl:hidden">
                                  {u.email && <p className="max-w-[11rem] truncate sm:hidden"><bdi dir="ltr">{u.email}</bdi></p>}
                                  {u.phone && <p><bdi dir="ltr">{u.phone}</bdi></p>}
                                  {u.created_at && <p>سُجّل في {formatDate(u.created_at)}</p>}
                                  <div className="pt-0.5 sm:hidden"><StatusBadge tone={typeInfo.tone}>{typeInfo.label}</StatusBadge></div>
                                </div>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                            {u.email ? <bdi dir="ltr">{u.email}</bdi> : "—"}
                          </TableCell>
                          <TableCell className="hidden whitespace-nowrap text-muted-foreground xl:table-cell">
                            {u.phone ? <bdi dir="ltr">{u.phone}</bdi> : "—"}
                          </TableCell>
                          <TableCell className="hidden sm:table-cell"><StatusBadge tone={typeInfo.tone}>{typeInfo.label}</StatusBadge></TableCell>
                          <TableCell className="hidden whitespace-nowrap text-muted-foreground xl:table-cell">
                            {u.created_at ? formatDate(u.created_at) : "—"}
                          </TableCell>
                          <TableCell className="pe-4 text-end sm:pe-6">
                            {/* بلا لوحة: الزر يبقى قابلاً للضغط ليشرح السبب على اللمس أيضاً، لكنه يظهر معطلاً */}
                            <Button
                              size="sm"
                              variant="outline"
                              className={cn("h-10 w-10 px-0 lg:h-9 lg:w-auto lg:px-3", !area && "cursor-not-allowed opacity-50")}
                              onClick={() => handleImpersonate(u)}
                              aria-disabled={!area}
                              aria-label={`${action}: ${u.full_name || u.email || "مستخدم"}`}
                              title={area ? undefined : NO_AREA}
                            >
                              <LogIn className="h-4 w-4" /> <span className="hidden lg:inline">{action}</span>
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                {capped && (
                  <p className="border-t border-border px-6 py-3 text-xs leading-[18px] text-muted-foreground">
                    تُعرض أحدث {formatNumber(users.length)} حساب من أصل {formatNumber(total ?? users.length)}. البحث والتبويبات تشمل المعروض فقط.
                  </p>
                )}
              </Panel>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
};

export default AllUsers;
