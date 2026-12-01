import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AdminLayout from "@/components/admin/AdminLayout";
import { loadErrorText } from "@/components/admin/labels";
import { useOrganizerLogin } from "@/components/admin/organizers";
import EmptyState from "@/components/app/EmptyState";
import ErrorState from "@/components/app/ErrorState";
import PageHeader from "@/components/app/PageHeader";
import Panel from "@/components/app/Panel";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Building2, ChevronLeft, Info, Loader2, Plus, Search } from "lucide-react";

interface OrgRow {
  id: string;
  name: string;
  owner_id: string;
}

// نموذج إنشاء الفعالية في لوحة المنظم، ويُفتح بوضع «دخول كالمنظم»
const CREATE_FORM_PATH = "/dashboard/events/create";

// سبب تعذّر فتح النموذج مباشرة للمنظم المحدد في الرابط (?org=)
type PresetIssue = { kind: "missing" } | { kind: "inactive"; id: string; name: string } | { kind: "failed" };

const AdminCreateEvent = () => {
  const [params] = useSearchParams();
  // القادم من صفحة منظم بعينه يتخطى الاختيار: ?org=<معرّف المؤسسة>
  const presetOrgId = params.get("org");
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [presetIssue, setPresetIssue] = useState<PresetIssue | null>(null);
  const presetStarted = useRef(false);
  const { loginAs, busyKey } = useOrganizerLogin();

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase
      .from("organizations")
      .select("id, name, owner_id")
      .eq("is_active", true)
      .order("name");
    if (error) {
      setLoadError(loadErrorText(error));
      setLoading(false);
      return;
    }
    setOrgs(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // فتح النموذج مباشرة للمنظم المحدد في الرابط، مرة واحدة فقط
  useEffect(() => {
    if (!presetOrgId || presetStarted.current) return;
    presetStarted.current = true;
    (async () => {
      const { data, error } = await supabase
        .from("organizations")
        .select("id, name, owner_id, is_active")
        .eq("id", presetOrgId)
        .maybeSingle();
      if (error || !data) {
        setPresetIssue({ kind: "missing" });
        return;
      }
      if (!data.is_active) {
        setPresetIssue({ kind: "inactive", id: data.id, name: data.name });
        return;
      }
      const opened = await loginAs(data, {
        to: CREATE_FORM_PATH,
        // الخروج يعيد لصفحة المنظم التي جاء منها، لا لهذه الصفحة حتى لا تعيد التحويل
        returnTo: `/admin/organizers/${data.id}/events`,
        // لا تُحفظ هذه الصفحة في سجل المتصفح، فزر الرجوع لا يكرر التحويل
        replace: true,
        successText: `الإنشاء باسم «${data.name}»`,
      });
      if (!opened) setPresetIssue({ kind: "failed" });
    })();
  }, [presetOrgId, loginAs]);

  const q = search.trim().toLowerCase();
  const filtered = q ? orgs.filter((o) => o.name.toLowerCase().includes(q)) : orgs;

  // العودة تكون لقائمة الاختيار نفسها بلا ?org، حتى لا يعاد فتح منظم سابق تلقائياً
  const handleSelect = (org: OrgRow) =>
    loginAs(org, { to: CREATE_FORM_PATH, returnTo: "/admin/events/create", successText: `الإنشاء باسم «${org.name}»` });

  // أثناء التحويل المباشر لا يظهر الاختيار ثم يختفي
  if (presetOrgId && !presetIssue) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <PageHeader title="إنشاء فعالية لمنظم" description="جارٍ فتح نموذج الإنشاء باسم المنظم..." />
          <div className="h-48 animate-pulse rounded-2xl bg-card shadow-soft" role="status" aria-label="جارٍ التحميل" />
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="space-y-6">
        <PageHeader title="إنشاء فعالية لمنظم" description="اختر المنظم الذي ستُنسب إليه الفعالية، وننقلك إلى نموذج الإنشاء باسمه." />

        {/* التنبيه يخص المنظم المحدد في الرابط، فيختفي إن فُتحت الصفحة بعدها بلا ?org */}
        {presetOrgId && presetIssue && (
          <div className="flex items-start gap-3 rounded-2xl bg-[#FDF3E3] p-4 text-sm leading-6 text-[#9A5F12]" role="alert">
            <Info className="mt-0.5 h-5 w-5 flex-none" />
            <p className="min-w-0">
              {presetIssue.kind === "inactive" ? (
                <>
                  حساب «{presetIssue.name}» موقوف، ولا تُنشأ له فعالية قبل تفعيله.{" "}
                  <Link to={`/admin/organizers/${presetIssue.id}/events`} className="font-semibold underline">فتح صفحة المنظم</Link>
                </>
              ) : presetIssue.kind === "missing" ? (
                "تعذّر العثور على المنظم المطلوب. اختره من القائمة."
              ) : (
                "تعذّر فتح نموذج الإنشاء لهذا المنظم. اختره من القائمة وحاول مرة أخرى."
              )}
            </p>
          </div>
        )}

        <Panel bodyClassName="space-y-5">
          <div className="max-w-md space-y-2">
            <Label htmlFor="org-search">ابحث عن منظم</Label>
            <div className="relative">
              <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="org-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="اسم المؤسسة..." className="ps-10" />
            </div>
          </div>

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3].map((i) => <div key={i} className="h-[72px] animate-pulse rounded-xl bg-muted/60" />)}
            </div>
          ) : loadError ? (
            <ErrorState description={loadError} onRetry={load} />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Building2}
              title={q ? "لا يوجد منظمون مطابقون" : "لا يوجد منظمون نشطون بعد"}
              description={q ? undefined : "ادعُ منظماً أو فعّل حسابه من صفحة المنظمين."}
              action={q ? (
                <Button size="sm" variant="outline" className="h-10 sm:h-9" onClick={() => setSearch("")}>مسح البحث</Button>
              ) : (
                <Button asChild size="sm" className="h-10 sm:h-9"><Link to="/admin/users/invite"><Plus className="h-4 w-4" /> دعوة حساب</Link></Button>
              )}
            />
          ) : (
            <div className="grid max-h-[400px] gap-3 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((o) => {
                const opening = busyKey === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => handleSelect(o)}
                    disabled={busyKey !== null}
                    className="flex min-w-0 items-center gap-3 rounded-xl bg-muted/50 p-4 text-start transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60"
                  >
                    <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-secondary text-primary">
                      <Building2 className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold leading-[22px]">{o.name}</span>
                      <span className="block text-xs leading-[18px] text-muted-foreground">إنشاء باسم هذا المنظم</span>
                    </span>
                    {opening ? <Loader2 className="h-4 w-4 flex-none animate-spin text-primary" /> : <ChevronLeft className="h-4 w-4 flex-none text-muted-foreground" />}
                  </button>
                );
              })}
            </div>
          )}

          <p className="flex items-start gap-2 text-xs leading-[18px] text-muted-foreground">
            <Info className="mt-px h-3.5 w-3.5 flex-none" />
            تنتقل إلى نموذج الإنشاء بوضع «دخول كالمنظم». بعد الانتهاء اخرج منه من الشريط أعلى الصفحة لتعود إلى هنا.
          </p>
        </Panel>
      </div>
    </AdminLayout>
  );
};

export default AdminCreateEvent;
