import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { closeOnEscape } from "@/utils/page-layers";

import { HALL_TAB_PATH } from "./hall-tabs";

const OVER_THE_HALL = { overTheHall: true };

export const useHallPanes = (isOpen: boolean) => {
  const navigate = useNavigate();
  const { key, state } = useLocation();
  const closed = useRef<string | null>(null);
  const isOverTheHall = (state as Partial<typeof OVER_THE_HALL> | null)?.overTheHall === true;
  const open = useCallback(
    (path: string) => navigate(path, isOpen ? { replace: true, state } : { state: OVER_THE_HALL }),
    [navigate, isOpen, state],
  );
  const close = useCallback(() => {
    if (!isOpen || closed.current === key) return;
    closed.current = key;
    if (isOverTheHall) navigate(-1);
    else navigate(HALL_TAB_PATH.achievements, { replace: true });
  }, [navigate, isOpen, isOverTheHall, key]);
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  }, [close]);
  useEffect(() => {
    if (isOpen) return closeOnEscape(() => () => latest.current());
  }, [isOpen]);
  return { open, close };
};
