import { useCallback, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { keepEntryThrough } from "@/utils/page-layers";

export const useReplaceBootAddress = (changed?: () => void): ((href: string) => void) => {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return useCallback(
    (href) => {
      if (window.location.pathname !== pathname || window.location.search !== search) return;
      keepEntryThrough(() => navigate(href, { replace: true }));
      changed?.();
    },
    [pathname, search, navigate, changed],
  );
};

export const BootAddress = ({ to }: { to: string }) => {
  const replaceBootAddress = useReplaceBootAddress();
  useEffect(() => {
    replaceBootAddress(to);
  }, [replaceBootAddress, to]);
  return null;
};
