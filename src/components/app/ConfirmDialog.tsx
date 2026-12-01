import { useEffect, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  // الإجراءات التي لا يمكن التراجع عنها (حذف، إلغاء) تأخذ زراً أحمر
  destructive?: boolean;
}

interface Pending extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

let present: ((p: Pending) => void) | null = null;

/**
 * بديل confirm() المتصفح: نافذة تأكيد بتصميم المنصة تعمل من أي مكان.
 * الاستخدام: if (!(await confirmAction({ title: "حذف المدعو؟", destructive: true }))) return;
 */
export const confirmAction = (options: ConfirmOptions): Promise<boolean> =>
  new Promise((resolve) => {
    // إن لم يكن المضيف مركّباً (اختبارات مثلاً) نرجع للتأكيد الأصلي حتى لا يُنفَّذ إجراء بلا سؤال
    if (!present) return resolve(window.confirm(options.title));
    present({ ...options, resolve });
  });

/** يُركَّب مرة واحدة في App */
export const ConfirmHost = () => {
  const [pending, setPending] = useState<Pending | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    present = (p) => {
      setPending(p);
      setOpen(true);
    };
    return () => {
      present = null;
    };
  }, []);

  const settle = (ok: boolean) => {
    pending?.resolve(ok);
    setOpen(false);
  };

  return (
    <AlertDialog open={open} onOpenChange={(v) => !v && settle(false)}>
      <AlertDialogContent dir="rtl" className="max-w-md">
        <AlertDialogHeader className="text-start">
          <AlertDialogTitle>{pending?.title}</AlertDialogTitle>
          {pending?.description && <AlertDialogDescription className="leading-6">{pending.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row gap-2 sm:justify-start">
          <AlertDialogAction
            className={cn("flex-1 sm:flex-none", pending?.destructive && buttonVariants({ variant: "destructive" }))}
            onClick={() => settle(true)}
          >
            {pending?.confirmLabel ?? "تأكيد"}
          </AlertDialogAction>
          <AlertDialogCancel className="mt-0 flex-1 sm:flex-none" onClick={() => settle(false)}>
            {pending?.cancelLabel ?? "إلغاء"}
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
