import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// رأس موحّد لأقسام الصفحة الرئيسية: الضربة الذهبية من الشعار علامةً للعنوان (كما في دليل الهوية)،
// ثم العنوان فالوصف، بنفس المقاسات والمسافات في كل قسم.

type Props = {
  title: ReactNode;
  lede?: ReactNode;
  align?: "start" | "center";
  tone?: "light" | "dark";
  className?: string;
};

const SectionHeader = ({ title, lede, align = "start", tone = "light", className }: Props) => (
  <div className={cn("mb-12 max-w-[42rem] lg:mb-16", align === "center" && "mx-auto text-center", className)}>
    <span
      aria-hidden
      className={cn("mb-6 block h-1.5 w-11 -rotate-[31deg] rounded-full bg-[#CC8E3D]", align === "center" && "mx-auto")}
    />
    <h2
      className={cn(
        "text-balance font-landing text-[clamp(2rem,4.2vw,3.25rem)] font-extrabold leading-[1.25]",
        tone === "dark" ? "text-white" : "text-lp-heading",
      )}
    >
      {title}
    </h2>
    {lede && (
      <p className={cn("mt-4 text-pretty text-lg leading-[1.85]", tone === "dark" ? "text-white/70" : "text-lp-muted")}>{lede}</p>
    )}
  </div>
);

export default SectionHeader;
