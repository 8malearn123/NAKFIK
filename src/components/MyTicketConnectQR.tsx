import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { ExternalLink, PauseCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useConnectCard } from "@/components/attendee/connectCard";
import { useLanguage } from "@/contexts/LanguageContext";

interface MyTicketConnectQRProps {
  // يعرض زر الفتح في مكانه (مثل قائمة الإجراءات) والنافذة تبقى هنا حتى لا تُغلق معه.
  // تصل قيمة null حين لا يملك المستخدم بطاقة تواصل بعد.
  children: (openCard: (() => void) | null) => ReactNode;
}

export default function MyTicketConnectQR({ children }: MyTicketConnectQRProps) {
  const { t, dir } = useLanguage();
  const [open, setOpen] = useState(false);
  const { code, enabled } = useConnectCard();

  const url = code ? `${window.location.origin}/connect/${code}` : "";

  return (
    <>
      {children(code ? () => setOpen(true) : null)}
      {code && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent dir={dir} className="w-[calc(100vw-2rem)] max-w-sm">
            <DialogTitle className="text-center">{t("pgTickets.connectCardTitle")}</DialogTitle>
            {enabled ? (
              <div className="flex flex-col items-center gap-3 pt-2">
                <div className="rounded-2xl border bg-white p-5">
                  <QRCodeSVG value={url} size={240} level="H" fgColor="#492C5A" className="h-auto max-w-full" />
                </div>
                <DialogDescription className="text-center">{t("pgTickets.connectCardHint")}</DialogDescription>
                <Button asChild variant="outline" className="w-full">
                  <Link to={`/connect/${code}`} target="_blank">
                    <ExternalLink className="h-4 w-4" /> {t("pgTickets.openCardPage")}
                  </Link>
                </Button>
              </div>
            ) : (
              // البطاقة الموقوفة لا تفتح لأحد، فلا نعرض رمزاً ولا رابطاً يقود إلى «البطاقة غير موجودة»
              <div className="flex flex-col items-center gap-3 pt-2 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary">
                  <PauseCircle className="h-6 w-6" />
                </span>
                <p className="text-[15px] font-bold leading-6">{t("pgTickets.cardPaused")}</p>
                <DialogDescription>{t("pgTickets.cardPausedHint")}</DialogDescription>
                <Button asChild className="w-full">
                  <Link to="/my/profile">{t("pgTickets.openProfile")}</Link>
                </Button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
