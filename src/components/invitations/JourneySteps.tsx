import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Journey } from "@/lib/invitations";
import { cn } from "@/lib/utils";

interface JourneyStepsProps {
  journey: Journey;
  onNext?: () => void;
  className?: string;
}

/** أين وصل صاحب المناسبة وما الخطوة التالية: خمس مراحل وزر واحد */
const JourneySteps = ({ journey, onNext, className }: JourneyStepsProps) => {
  const { steps, next } = journey;
  const currentIndex = steps.findIndex((s) => s.state === "current");
  return (
    <section className={cn("overflow-hidden rounded-2xl bg-card shadow-soft", className)} aria-label="مراحل المناسبة">
      <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-secondary text-primary">
            <next.icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium leading-[18px] text-muted-foreground">
              {next.action === "none" ? "حالة المناسبة" : currentIndex < 0 ? "انتهت المناسبة" : `الخطوة التالية، ${currentIndex + 1} من ${steps.length}`}
            </p>
            <p className="text-base font-bold leading-6">{next.label}</p>
            <p className="mt-0.5 text-[13px] leading-5 text-muted-foreground">{next.hint}</p>
          </div>
        </div>
        {next.action !== "none" && onNext && (
          <Button className="h-11 w-full flex-none sm:w-auto sm:min-w-[11rem]" onClick={onNext}>
            <next.icon className="h-4 w-4" /> {next.label}
          </Button>
        )}
      </div>

      <ol className="grid grid-cols-5 border-t border-border px-2 py-4 sm:px-4">
        {steps.map((step, i) => (
          <li key={step.key} className="relative flex flex-col items-center gap-1.5 px-0.5 text-center" aria-current={step.state === "current" ? "step" : undefined}>
            {i > 0 && (
              <span aria-hidden className={cn("absolute -start-1/2 top-[13px] h-0.5 w-full", steps[i - 1].state === "done" ? "bg-primary" : "bg-border")} />
            )}
            <span
              className={cn(
                "relative z-10 grid h-7 w-7 place-items-center rounded-full text-xs font-bold ring-4 ring-card",
                step.state === "done" && "bg-primary text-primary-foreground",
                step.state === "current" && "bg-card text-primary shadow-[inset_0_0_0_2px_hsl(var(--primary))]",
                step.state === "todo" && "bg-muted text-muted-foreground",
              )}
            >
              {step.state === "done" ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn("text-xs leading-[18px] sm:text-[13px] sm:leading-5", step.state === "todo" ? "text-muted-foreground" : "font-semibold text-foreground")}>{step.label}</span>
            <span className="hidden text-xs leading-[18px] text-muted-foreground sm:block">{step.note}</span>
          </li>
        ))}
      </ol>
    </section>
  );
};

export default JourneySteps;
