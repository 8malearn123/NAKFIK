import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

// مراحل رسالة واتساب: تُكتب ← تُرسل ← تُقرأ (العلامتان تصبحان زرقاوين)
export type MessageStage = "typing" | "sent" | "read";

// تبدأ المراحل حين يصير live صحيحاً لأول مرة، ثم تكتمل ولو خرج العنصر من الشاشة،
// فلا تتوقف الرسالة في منتصفها ولا تُعاد عند الرجوع إليها.
const useMessageStage = (live: boolean, withTyping: boolean) => {
  const reduce = useReducedMotion();
  const [stage, setStage] = useState<MessageStage>(reduce ? "read" : withTyping ? "typing" : "sent");
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (live) setStarted(true);
  }, [live]);

  useEffect(() => {
    if (!started || reduce) return;
    const sent = withTyping ? setTimeout(() => setStage("sent"), 1100) : undefined;
    const read = setTimeout(() => setStage("read"), withTyping ? 2400 : 2800);
    return () => {
      clearTimeout(sent);
      clearTimeout(read);
    };
  }, [started, reduce, withTyping]);

  return stage;
};

export default useMessageStage;
