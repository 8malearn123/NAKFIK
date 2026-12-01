import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { describeError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { Loader2, Wallet } from "lucide-react";

// زر "أضف إلى Apple Wallet" — يطلب ملف .pkpass من الخادم لتذكرة محددة.
// كل فعالية تنزل كبطاقة مستقلة في المحفظة بهويتها وتصنيف حاملها.

// Apple Wallet لا يفتح البطاقة إلا على أجهزة Apple: آيفون وآيباد بأي متصفح، وماك عبر Safari.
const supportsAppleWallet = () => {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  if (!/Macintosh/.test(ua)) return false;
  // آيباد بوضع سطح المكتب يعرّف نفسه كماك لكنه يدعم اللمس
  if (navigator.maxTouchPoints > 1) return true;
  return /Safari/.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR/.test(ua);
};

const COMING_SOON = "بطاقات Apple Wallet ستتوفر قريباً";

const AddToWalletButton = ({ registrationId, className }: { registrationId: string; className?: string }) => {
  const [loading, setLoading] = useState(false);
  const [supported] = useState(supportsAppleWallet);

  if (!supported) return null;

  const addToWallet = async () => {
    setLoading(true);
    try {
      // invoke يمر عبر عميل Supabase نفسه: يرفق جلسة المستخدم ويعمل في الوضع التجريبي
      const { data, error, response } = await supabase.functions.invoke("apple-wallet-pass", {
        body: { registration_id: registrationId },
      });

      if (error) {
        // رد الدالة برمز خطأ: نقرأ السبب من جسم الرد
        const status = response?.status;
        let code = "";
        try { code = (await response?.clone().json())?.error || ""; } catch { /* الرد ليس JSON */ }
        if (code === "wallet_not_configured" || status === 501 || status === 404) {
          toast.info(COMING_SOON);
        } else if (code === "unauthorized" || status === 401) {
          toast.error("سجّل الدخول أولاً");
        } else {
          toast.error(describeError(error, "تعذّر إنشاء بطاقة المحفظة. حاول مرة أخرى"));
        }
        return;
      }

      // invoke يسلّم الملف Blob فقط إذا كان نوع الرد application/octet-stream، ويقرأ أي نوع آخر نصاً
      // فيتلف الملف. الدالة ترد حالياً بنوع application/vnd.apple.pkpass، فعند تفعيل شهادة Apple
      // يجب أن ترد بـ application/octet-stream. إلى ذلك الحين، ومع رد الوضع التجريبي، البطاقة غير متاحة.
      if (!(data instanceof Blob)) {
        if (typeof data === "string") console.warn("[nakfeek] apple-wallet-pass must answer with application/octet-stream to be read through functions.invoke");
        toast.info(COMING_SOON);
        return;
      }

      const url = URL.createObjectURL(new Blob([data], { type: "application/vnd.apple.pkpass" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `nakfeek-${registrationId}.pkpass`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(describeError(e, "تعذّر إنشاء بطاقة المحفظة. حاول مرة أخرى"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      // 40px على الجوال. لون النص صريح لأن الزر يظهر أيضاً فوق خلفية داكنة نصها أبيض
      className={cn("h-10 text-foreground sm:h-9", className)}
      onClick={addToWallet}
      disabled={loading}
      title="أضف هذه الفعالية بطاقةً مستقلة في Apple Wallet"
    >
      {loading ? <Loader2 className="animate-spin" /> : <Wallet />}
      <bdi dir="ltr">Apple Wallet</bdi>
    </Button>
  );
};

export default AddToWalletButton;
