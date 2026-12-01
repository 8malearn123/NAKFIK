import { Link } from "react-router-dom";
import { Mail, MessagesSquare, Plus, ScanLine, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";

const STEPS = [
  { icon: Mail, title: "أنشئ مناسبتك", text: "اختر نوعها واكتب اسمها وموعدها، واختر بطاقة تعجبك." },
  { icon: UserPlus, title: "أضف المدعوين وأرسل", text: "اكتب الأسماء أو الصق قائمتك، ثم أرسل لكل مدعو دعوته بواتساب." },
  { icon: MessagesSquare, title: "تابع الردود", text: "يؤكد المدعو أو يعتذر من رابطه، وترى الأعداد أولاً بأول." },
  { icon: ScanLine, title: "سجّل الحضور عند الباب", text: "يوم المناسبة امسح رمز المدعو أو ابحث عن اسمه." },
];

/** بداية الحساب الجديد: ما الذي ستفعله المنصة لك، بأربع خطوات وزر واحد */
const InvitationsWelcome = () => (
  <section className="rounded-2xl bg-card px-5 py-10 shadow-soft sm:px-10 sm:py-12">
    <div className="mx-auto max-w-xl text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary"><Mail className="h-6 w-6" /></span>
      <h2 className="mt-4 text-xl font-bold leading-8">ابدأ مناسبتك الأولى</h2>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">عرس، ملكة، تخرج أو أي مناسبة: دعوة إلكترونية باسم كل مدعو، وردود تصلك مرتبة.</p>
      <Button asChild className="mt-5 h-11 px-6"><Link to="/dashboard/invitations/new"><Plus className="h-4 w-4" /> أنشئ مناسبتك الأولى</Link></Button>
    </div>
    <ol className="mx-auto mt-10 grid max-w-4xl gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map((s, i) => (
        <li key={s.title} className="rounded-xl bg-muted/50 p-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-card text-xs font-bold text-primary shadow-soft">{i + 1}</span>
            <p className="text-sm font-bold leading-[22px]">{s.title}</p>
          </div>
          <p className="mt-2 text-[13px] leading-5 text-muted-foreground">{s.text}</p>
        </li>
      ))}
    </ol>
  </section>
);

export default InvitationsWelcome;
