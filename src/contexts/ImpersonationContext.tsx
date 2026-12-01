import { createContext, useCallback, useContext, useMemo, useState, ReactNode } from "react";

interface ImpersonatedUser {
  id: string;
  full_name: string | null;
  email: string | null;
  account_type: string;
}

interface ImpersonationContextType {
  isImpersonating: boolean;
  impersonatedUser: ImpersonatedUser | null;
  // صفحة الأدمن التي بدأ منها الدخول، ويعود إليها زر الخروج
  returnTo: string;
  startImpersonation: (user: ImpersonatedUser, returnTo?: string) => void;
  stopImpersonation: () => void;
}

const USER_KEY = "impersonated_user";
const RETURN_KEY = "impersonation_return_to";
const DEFAULT_RETURN = "/admin";

// العودة تكون لصفحات الأدمن فقط، وأي قيمة أخرى ترجع للوحة التحكم
const safeReturn = (path?: string | null) => (path && path.startsWith("/admin") ? path : DEFAULT_RETURN);

// التخزين قد يكون محجوباً أو تالفاً، وعندها يبدأ التطبيق بلا دخول كحساب آخر
const readUser = (): ImpersonatedUser | null => {
  try {
    const saved = sessionStorage.getItem(USER_KEY);
    return saved ? (JSON.parse(saved) as ImpersonatedUser) : null;
  } catch {
    return null;
  }
};
const readReturn = () => {
  try {
    return safeReturn(sessionStorage.getItem(RETURN_KEY));
  } catch {
    return DEFAULT_RETURN;
  }
};

const ImpersonationContext = createContext<ImpersonationContextType>({
  isImpersonating: false,
  impersonatedUser: null,
  returnTo: DEFAULT_RETURN,
  startImpersonation: () => {},
  stopImpersonation: () => {},
});

export const useImpersonation = () => useContext(ImpersonationContext);

export const ImpersonationProvider = ({ children }: { children: ReactNode }) => {
  const [impersonatedUser, setImpersonatedUser] = useState<ImpersonatedUser | null>(readUser);
  const [returnTo, setReturnTo] = useState<string>(readReturn);

  const startImpersonation = useCallback((user: ImpersonatedUser, from?: string) => {
    const back = safeReturn(from);
    setImpersonatedUser(user);
    setReturnTo(back);
    try {
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
      sessionStorage.setItem(RETURN_KEY, back);
    } catch {
      // التخزين محجوب: يبقى الدخول للجلسة الحالية فقط
    }
  }, []);

  const stopImpersonation = useCallback(() => {
    setImpersonatedUser(null);
    setReturnTo(DEFAULT_RETURN);
    try {
      sessionStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(RETURN_KEY);
    } catch {
      // لا شيء محفوظ لنزيله
    }
  }, []);

  const value = useMemo(
    () => ({ isImpersonating: !!impersonatedUser, impersonatedUser, returnTo, startImpersonation, stopImpersonation }),
    [impersonatedUser, returnTo, startImpersonation, stopImpersonation],
  );

  return <ImpersonationContext.Provider value={value}>{children}</ImpersonationContext.Provider>;
};
