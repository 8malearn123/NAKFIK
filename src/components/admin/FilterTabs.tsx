import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatNumber } from "@/lib/format";

export interface FilterTab<T extends string> {
  key: T;
  label: string;
  count?: number;
}

interface FilterTabsProps<T extends string> {
  tabs: FilterTab<T>[];
  value: T;
  onChange: (value: T) => void;
  // اسم مجموعة التبويبات لقارئ الشاشة، مثل «حالة الفعالية»
  label: string;
}

/** تبويبات تصفية بأعدادها. الشريط يمرر داخل مكانه على الجوال حتى لا تتمدد الصفحة أفقياً */
const FilterTabs = <T extends string>({ tabs, value, onChange, label }: FilterTabsProps<T>) => (
  <Tabs value={value} onValueChange={(v) => onChange(v as T)} className="max-w-full">
    <TabsList aria-label={label} className="max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((t) => (
        // منطقة اللمس تمتد على ارتفاع الشريط كاملاً (44)
        <TabsTrigger key={t.key} value={t.key} className="relative gap-1.5 after:absolute after:inset-x-0 after:-inset-y-1.5">
          {t.label}
          {t.count !== undefined && <span className="text-xs font-normal text-muted-foreground">{formatNumber(t.count)}</span>}
        </TabsTrigger>
      ))}
    </TabsList>
  </Tabs>
);

export default FilterTabs;
