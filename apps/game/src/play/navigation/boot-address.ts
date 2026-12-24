import { useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { keepEntryThrough } from "@/utils/page-layers";

export const useReplaceBootAddress = (): ((href: string) => void) => {
  const navigate = useNavigate();
  return useCallback((href) => keepEntryThrough(() => navigate(href, { replace: true })), [navigate]);
};

export const BootAddress = ({ to }: { to: string }) => {
  const replaceBootAddress = useReplaceBootAddress();
  useEffect(() => {
    replaceBootAddress(to);
  }, [replaceBootAddress, to]);
  return null;
};
