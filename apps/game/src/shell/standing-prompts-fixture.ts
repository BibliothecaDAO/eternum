import { loadOpening } from "@/ui/features/frontier/opening/opening-store";

import { useClearPlace } from "./standing-prompts";

export const ClearPlace = ({ place, isClear = true }: { place: "match" | "home"; isClear?: boolean }) => {
  useClearPlace(place, isClear);
  return null;
};

export const accountAnswers = () => {
  const account = {
    seen: new Set<string>(),
    reached: new Set<string>(),
    down: false,
    add: async (additions: { seen?: readonly string[]; reached?: readonly string[] }) => {
      if (account.down) throw new Error("the account's service is down");
      for (const line of additions.seen ?? []) account.seen.add(line);
      for (const moment of additions.reached ?? []) account.reached.add(moment);
      return { reached: [...account.reached], seen: [...account.seen] };
    },
  };
  return account;
};

export const leaveThePage = async (device: "same" | "another" = "same") => {
  await loadOpening(null);
  window.sessionStorage.clear();
  if (device === "same") return;
  window.localStorage.clear();
};
