import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { cn } from "@/lib/utils";
import SectionHeader from "./SectionHeader";
import type { InvitationDemo } from "./invitationDemo";
import { SECTION } from "./ui";

// الأسئلة الشائعة: ما يسأل عنه المضيف قبل أن يبدأ، وإجاباته مأخوذة مما تفعله المنصة فعلاً.

type Props = { demo: InvitationDemo };

const FaqSection = ({ demo }: Props) => {
  const { faq } = demo.copy;
  return (
    <section id="faq" className={cn(SECTION, "bg-white")}>
      <div className="lp-container grid gap-x-16 gap-y-2 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SectionHeader title={faq.title} lede={faq.lede} className="mb-8 lg:mb-0" />
        </div>

        <Accordion type="single" collapsible defaultValue="q0" className="border-t border-lp-line">
          {faq.items.map((item, i) => (
            <AccordionItem key={item.q} value={`q${i}`} className="border-lp-line">
              <AccordionTrigger className="lp-focus gap-4 rounded-lg py-5 text-start text-lg font-bold leading-snug text-lp-heading hover:no-underline [&>svg]:h-5 [&>svg]:w-5 [&>svg]:text-lp-muted">
                {item.q}
              </AccordionTrigger>
              <AccordionContent className="max-w-[40rem] pb-6 text-base leading-[1.9] text-lp-muted">{item.a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
};

export default FaqSection;
