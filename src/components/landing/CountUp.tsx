import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";

// عدّاد يصعد إلى القيمة عند ظهوره، ويتحرك بنعومة إذا تغيرت القيمة بعدها
const CountUp = ({ value, live = true }: { value: number; live?: boolean }) => {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  const current = useRef(0);

  useEffect(() => {
    if (!live) return;
    if (reduce) {
      current.current = value;
      setShown(value);
      return;
    }
    const controls = animate(current.current, value, {
      duration: 1.1,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        current.current = v;
        setShown(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [value, live, reduce]);

  return <>{shown.toLocaleString("en-US")}</>;
};

export default CountUp;
