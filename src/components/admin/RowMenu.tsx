import { Loader2, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface RowMenuProps {
  // وصف الزر لقارئ الشاشة، مثل «إجراءات حفل الزفاف»
  label: string;
  // إجراء على هذا الصف قيد التنفيذ
  busy?: boolean;
  // بإطار عندما يجاور أزراراً أخرى في ترويسة الصفحة
  outlined?: boolean;
  // أصناف إضافية على زر الفتح، مثل إخفائه حين تخلو قائمته على الشاشات الواسعة
  className?: string;
  children: React.ReactNode;
}

/** قائمة «⋯» لإجراءات صف الجدول في لوحة الأدمن، بزر لمس 40 */
const RowMenu = ({ label, busy, outlined, className, children }: RowMenuProps) => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button size="icon" variant={outlined ? "outline" : "ghost"} className={cn("h-10 w-10 flex-none", !outlined && "text-muted-foreground", className)} aria-label={label} disabled={busy}>
        {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <MoreHorizontal className="h-[18px] w-[18px]" />}
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52">
      {children}
    </DropdownMenuContent>
  </DropdownMenu>
);

type RowMenuItemProps = React.ComponentPropsWithoutRef<typeof DropdownMenuItem> & {
  // إجراء لا يمكن التراجع عنه
  destructive?: boolean;
};

/** عنصر القائمة بارتفاع لمس 40 */
export const RowMenuItem = ({ className, destructive, ...props }: RowMenuItemProps) => (
  <DropdownMenuItem className={cn("min-h-10 cursor-pointer", destructive && "text-destructive focus:text-destructive", className)} {...props} />
);

export default RowMenu;
