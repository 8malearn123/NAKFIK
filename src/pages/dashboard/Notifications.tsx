import { useSearchParams } from "react-router-dom";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import PageHeader from "@/components/app/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import SendNotification from "@/components/notifications/SendNotification";
import NotificationsLog from "@/components/notifications/NotificationsLog";
import WhatsAppSettings from "@/components/notifications/WhatsAppSettings";
import InAppNotifications from "@/components/notifications/InAppNotifications";

// الوارد أولاً: هو ما يقصده من يضغط الجرس، وصاحب المناسبة الخاصة يجد فيه ردود مدعويه
const TABS = ["inbox", "send", "log", "settings"] as const;
type Tab = (typeof TABS)[number];
const isTab = (value: string | null): value is Tab => TABS.includes(value as Tab);
// على الجوال يأخذ التبويب ارتفاع لمس كاملاً
const TAB = "h-10 px-3 sm:h-auto sm:px-4";

const Notifications = () => {
  // التبويب في الرابط (?tab=send) حتى يمكن فتح أي تبويب مباشرة ويبقى بعد تحديث الصفحة
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab: Tab = isTab(requested) ? requested : "inbox";

  const setTab = (next: string) =>
    setParams((prev) => {
      const updated = new URLSearchParams(prev);
      updated.set("tab", isTab(next) ? next : "inbox");
      return updated;
    }, { replace: true });

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader title="الإشعارات" description="إرسال وإدارة الإشعارات عبر واتساب والمنصة" />

        <Tabs value={tab} onValueChange={setTab} dir="rtl">
          {/* الشريط يمرر داخل مكانه على الجوال حتى لا تتمدد الصفحة أفقياً */}
          <TabsList className="h-12 max-w-full justify-start overflow-x-auto [scrollbar-width:none] sm:h-11 [&::-webkit-scrollbar]:hidden">
            <TabsTrigger value="inbox" className={TAB}>الوارد</TabsTrigger>
            <TabsTrigger value="send" className={TAB}>إرسال إشعار</TabsTrigger>
            <TabsTrigger value="log" className={TAB}>السجل</TabsTrigger>
            <TabsTrigger value="settings" className={TAB}>إعدادات واتساب</TabsTrigger>
          </TabsList>

          <TabsContent value="inbox" className="mt-6">
            <InAppNotifications />
          </TabsContent>

          <TabsContent value="send" className="mt-6">
            <SendNotification onOpenLog={() => setTab("log")} onOpenSettings={() => setTab("settings")} />
          </TabsContent>

          <TabsContent value="log" className="mt-6">
            <NotificationsLog onCompose={() => setTab("send")} />
          </TabsContent>

          <TabsContent value="settings" className="mt-6">
            <WhatsAppSettings />
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default Notifications;
