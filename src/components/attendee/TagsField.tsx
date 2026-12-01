import { useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatNumber } from "@/lib/format";
import { CARD_TAGS_MAX } from "./cardLimits";

// الفاصلة العربية أو اللاتينية تنهي الكلمة، فلوحة المفاتيح العربية تكتب «،»
const SEPARATORS = /[,،]/;

interface TagsFieldProps {
  // اسم الحقل لقارئ الشاشة (العنوان الظاهر يأتي من البطاقة المحيطة)
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  max?: number;
  placeholder?: string;
}

/** حقل كلمات قصيرة (تخصصات، اهتمامات): تُضاف بزر ظاهر أو بفاصلة أو Enter، وتُحذف بزر مريح للإصبع */
const TagsField = ({ label, values, onChange, max = CARD_TAGS_MAX, placeholder }: TagsFieldProps) => {
  const { t } = useLanguage();
  const [draft, setDraft] = useState("");
  const full = values.length >= max;

  const commit = (text: string) => {
    const next = [...values];
    for (const part of text.split(SEPARATORS)) {
      const tag = part.trim();
      if (!tag || next.includes(tag)) continue;
      if (next.length >= max) break;
      next.push(tag);
    }
    if (next.length !== values.length) onChange(next);
  };

  const handleChange = (text: string) => {
    if (!SEPARATORS.test(text)) {
      setDraft(text);
      return;
    }
    // ما قبل آخر فاصلة اكتمل، وما بعدها ما زال يُكتب فيبقى في الحقل
    const parts = text.split(SEPARATORS);
    const rest = parts.pop() ?? "";
    commit(parts.join(","));
    setDraft(rest.trimStart());
  };

  const addDraft = () => {
    if (!draft.trim()) return;
    commit(draft);
    setDraft("");
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    addDraft();
  };

  return (
    <div className="space-y-2.5">
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          // من كتب ثم انتقل للحفظ مباشرة لا يفقد ما كتبه
          onBlur={addDraft}
          placeholder={placeholder}
          aria-label={label}
          enterKeyHint="done"
          disabled={full}
          className="min-w-0 flex-1"
        />
        <Button type="button" variant="outline" className="flex-none" onClick={addDraft} disabled={full || !draft.trim()}>
          {t("common.add")}
        </Button>
      </div>

      <p className="flex items-center justify-between gap-3 text-xs leading-[18px] text-muted-foreground">
        <span>{full ? t("pgProfile.tags.limit") : t("pgProfile.tags.hint")}</span>
        <span className="flex-none">
          {formatNumber(values.length)} {t("pgProfile.completion.of")} {formatNumber(max)}
        </span>
      </p>

      {values.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {values.map((tag) => (
            <li key={tag} className="inline-flex h-10 max-w-full items-center rounded-full bg-secondary ps-3.5 text-sm font-medium text-primary sm:h-8 sm:ps-3 sm:text-[13px]">
              <span className="truncate">{tag}</span>
              <button
                type="button"
                onClick={() => onChange(values.filter((v) => v !== tag))}
                aria-label={t("pgProfile.tags.remove").replace("{tag}", tag)}
                className="grid h-10 w-10 flex-none place-items-center rounded-full text-primary/70 transition-colors hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:h-8 sm:w-8"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default TagsField;
