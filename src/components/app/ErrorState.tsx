import { RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
}

/** فشل التحميل يُعرض صريحاً مع إعادة المحاولة، حتى لا يُفهم على أنه «لا توجد بيانات» */
const ErrorState = ({ title = "تعذّر تحميل البيانات", description = "تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.", onRetry }: ErrorStateProps) => (
  <div className="flex flex-col items-center px-6 py-14 text-center" role="alert">
    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#FBECEA] text-[#B42F24]">
      <WifiOff className="h-6 w-6" />
    </span>
    <p className="mt-4 text-[15px] font-bold leading-6">{title}</p>
    <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
    {onRetry && (
      <Button variant="outline" className="mt-5" onClick={onRetry}>
        <RefreshCw className="h-4 w-4" /> إعادة المحاولة
      </Button>
    )}
  </div>
);

export default ErrorState;
