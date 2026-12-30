import { useNavigate } from "react-router-dom";

import { stepBack } from "@/utils/page-layers";

import { windowAt } from "./window-address";

export const useLeaveWindow = () => {
  const navigate = useNavigate();
  return () => {
    if (windowAt(window.location) === null) return;
    const { idx = 0, kitSheets = [] } = (window.history.state ?? {}) as { idx?: number; kitSheets?: string[] };
    if (kitSheets.length) navigate(-1);
    else if (idx > 0) stepBack();
    else navigate("/", { replace: true });
  };
};
