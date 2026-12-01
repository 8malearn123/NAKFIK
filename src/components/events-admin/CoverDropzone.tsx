import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { coverFileError, fileSizeLabel, MAX_COVER_MB } from "./eventForm";
import { DROPZONE, ERROR_TEXT } from "./ui";

interface CoverDropzoneProps {
  id: string;
  file: File | null;
  onFile: (file: File) => void;
  // نص الدعوة قبل اختيار ملف
  prompt?: string;
  compact?: boolean;
  // خطأ من النموذج (صورة مطلوبة مثلاً)، يُبرز الحد ويُقرأ مع الحقل
  invalid?: boolean;
}

/** اختيار صورة الغلاف بالضغط أو بالسحب، مع رفض ما ليس صورة أو تجاوز الحجم المسموح */
const CoverDropzone = ({ id, file, onFile, prompt = "اسحب الصورة هنا أو اضغط للاختيار", compact, invalid }: CoverDropzoneProps) => {
  const [rejected, setRejected] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  // معاينة محلية للملف المختار قبل رفعه
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (candidate: File | null | undefined) => {
    if (!candidate) return;
    const problem = coverFileError(candidate);
    setRejected(problem);
    if (!problem) onFile(candidate);
  };

  return (
    <div className="space-y-2">
      <label
        className={cn(DROPZONE, compact ? "p-5" : "p-6 sm:p-8", dragging && "border-primary bg-secondary/50", (invalid || rejected) && "border-destructive")}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]); }}
      >
        <input
          id={id}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-invalid={invalid || !!rejected || undefined}
          aria-describedby={`${id}-message`}
          // تفريغ القيمة يسمح باختيار الملف نفسه مرة أخرى
          onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }}
        />
        {file && preview ? (
          <span className="block space-y-2.5">
            <img src={preview} alt="" className="mx-auto max-h-40 w-full rounded-lg object-cover" />
            <span className="block truncate text-sm font-semibold" dir="auto">{file.name}</span>
            <span className="block text-xs text-muted-foreground"><bdi dir="ltr">{fileSizeLabel(file.size)}</bdi>، اضغط لتغيير الصورة</span>
          </span>
        ) : (
          <>
            <span className="mx-auto mb-2.5 grid h-9 w-9 place-items-center rounded-[10px] bg-secondary text-primary"><Upload className="h-[18px] w-[18px]" /></span>
            <span className="block text-sm font-medium">{prompt}</span>
            <span className="mt-1 block text-xs text-muted-foreground"><bdi dir="ltr">PNG, JPG</bdi>، حد أقصى <bdi dir="ltr">{MAX_COVER_MB}MB</bdi></span>
          </>
        )}
      </label>
      {rejected && <p className={ERROR_TEXT} role="alert">{rejected}</p>}
    </div>
  );
};

export default CoverDropzone;
