import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface SegmentedProps {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  // اسم الاختيار لقارئ الشاشة
  label?: string;
}

/** اختيار بين قيمتين متقابلتين بعرض الحقل كاملاً */
const Segmented = ({ value, onChange, options, label }: SegmentedProps) => (
  <Tabs value={value} onValueChange={onChange}>
    <TabsList aria-label={label} className="grid h-10 w-full grid-cols-2">
      {options.map((o) => (
        <TabsTrigger key={o.value} value={o.value} className="px-2">{o.label}</TabsTrigger>
      ))}
    </TabsList>
  </Tabs>
);

export default Segmented;
