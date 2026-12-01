import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { toast } from "sonner";
import Panel from "@/components/app/Panel";
import { Switch } from "@/components/ui/switch";
import { useLanguage } from "@/contexts/LanguageContext";
import AccountNote from "./AccountNote";

const DEFAULTS = {
  emailNewRegistration: true,
  emailEventReminder: true,
  emailWeeklyReport: false,
  pushNewRegistration: true,
  pushEventUpdate: true,
};
type Prefs = typeof DEFAULTS;
type PrefKey = keyof Prefs;

// لكل مستخدم مفتاحه، فلا تختلط اختيارات حسابين على الجهاز نفسه
const storageKey = (userId: string) => `nakfeek-notification-prefs:${userId}`;

const readPrefs = (userId: string): Prefs => {
  const next = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(userId)) || "{}");
    (Object.keys(DEFAULTS) as PrefKey[]).forEach((k) => {
      if (typeof saved?.[k] === "boolean") next[k] = saved[k];
    });
  } catch {
    // تخزين محجوب أو قيمة تالفة: نعرض الاختيارات الافتراضية
  }
  return next;
};

interface NotificationPrefsProps {
  userId: string | null;
  privateOnly: boolean;
  // عند «الدخول كالمنظم»: الاختيارات على جهاز صاحب الحساب، فلا تُعرض ولا تُعدَّل
  viewOnly?: boolean;
}

/**
 * اختيارات الإشعارات. لا يوجد لها حقل في قاعدة البيانات بعد، فتُحفظ على الجهاز لكل مستخدم،
 * والصفحة تقول ذلك صراحة بدل مفاتيح تعود لوضعها عند كل تحديث.
 */
const NotificationPrefs = ({ userId, privateOnly, viewOnly = false }: NotificationPrefsProps) => {
  const { t } = useLanguage();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);

  useEffect(() => {
    setPrefs(userId && !viewOnly ? readPrefs(userId) : DEFAULTS);
  }, [userId, viewOnly]);

  const toggle = (key: PrefKey, value: boolean) => {
    if (!userId || viewOnly) return;
    const next = { ...prefs, [key]: value };
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(next));
    } catch {
      // لا نقلب المفتاح إن لم يُحفظ، حتى لا يوهم بأن الاختيار ثابت
      toast.error(t("pgSettings.toastPrefsSaveError"));
      return;
    }
    setPrefs(next);
  };

  // صياغة حساب الدعوات الخاصة: «رد على الدعوة» و«مناسبة» بدل «تسجيل» و«فعالية»
  const tp = (key: string) => t(`pgSettings.${key}${privateOnly ? "Private" : ""}`);

  const rows = (items: { key: PrefKey; label: string; desc: string }[]) => (
    <div className="divide-y divide-border">
      {items.map((item) => {
        const id = `notify-${item.key}`;
        return (
          // الصف كله منطقة لمس للمفتاح
          <label key={item.key} htmlFor={id} className="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-2">
            <span className="min-w-0">
              <span className="block text-sm font-semibold leading-[22px]">{item.label}</span>
              <span className="block text-xs leading-[18px] text-muted-foreground">{item.desc}</span>
            </span>
            <Switch id={id} checked={prefs[item.key]} disabled={!userId} onCheckedChange={(v) => toggle(item.key, v)} />
          </label>
        );
      })}
    </div>
  );

  // اختيارات صاحب الحساب على جهازه هو، فلا نعرض للأدمن مفاتيح بقيم ليست قيمه
  if (viewOnly) {
    return (
      <AccountNote icon={Eye} className="rounded-2xl bg-card p-4 shadow-soft">
        {t("pgSettings.notificationsViewOnly")}
      </AccountNote>
    );
  }

  return (
    <div className="space-y-6">
      <AccountNote className="rounded-2xl bg-card p-4 shadow-soft">{t("pgSettings.notificationsNote")}</AccountNote>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title={t("pgSettings.emailNotifications")}>
          {rows([
            { key: "emailNewRegistration", label: tp("newRegistration"), desc: tp("newRegistrationDesc") },
            { key: "emailEventReminder", label: tp("eventReminder"), desc: tp("eventReminderDesc") },
            { key: "emailWeeklyReport", label: tp("weeklyReport"), desc: tp("weeklyReportDesc") },
          ])}
        </Panel>
        <Panel title={t("pgSettings.appNotifications")}>
          {rows([
            { key: "pushNewRegistration", label: tp("newRegistration"), desc: tp("pushNewRegistrationDesc") },
            { key: "pushEventUpdate", label: tp("eventUpdates"), desc: tp("eventUpdatesDesc") },
          ])}
        </Panel>
      </div>
    </div>
  );
};

export default NotificationPrefs;
