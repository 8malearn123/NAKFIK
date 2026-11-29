import { useEffect, useState } from "react";

// يتابع استعلام CSS (مثل عرض الشاشة) ويعيد التصيير عند تغيّره
const useMediaQuery = (query: string) => {
  const [matches, setMatches] = useState(() => typeof window.matchMedia === "function" && window.matchMedia(query).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
};

export default useMediaQuery;
