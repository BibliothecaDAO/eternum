import { useNavigate } from "react-router-dom";

import { stepBack } from "@/utils/page-layers";

import { windowAt } from "./window-address";

export const useLeaveWindow = () => {
  const navigate = useNavigate();
  return () => {
    if (windowAt(window.location) === null) return;
    if (hasStepBehind()) stepBack();
    else navigate("/", { replace: true });
  };
};

const hasStepBehind = (): boolean => {
  const { idx = 0, kitSheets = [] } = (window.history.state ?? {}) as { idx?: number; kitSheets?: string[] };
  return idx > 0 || kitSheets.length > 0;
};
