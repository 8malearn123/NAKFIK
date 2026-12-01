import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * تبويب محفوظ في رابط الصفحة، مثل ?status=published.
 * يصلح للروابط المباشرة من صفحات أخرى، ويبقى كما هو عند العودة من «دخول كالمنظم».
 */
export const useQueryTab = <T extends string>(key: string, allowed: readonly T[], fallback: T): [T, (next: T) => void] => {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key);
  const value = allowed.includes(raw as T) ? (raw as T) : fallback;

  const setValue = useCallback(
    (next: T) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          if (next === fallback) p.delete(key);
          else p.set(key, next);
          return p;
        },
        { replace: true },
      );
    },
    [fallback, key, setParams],
  );

  return [value, setValue];
};
