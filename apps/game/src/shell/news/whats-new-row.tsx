import { useNavigate } from "react-router-dom";
import { formatContentDay } from "@bibliothecadao/types";

import { Icon } from "@/ui/design-system/icon";
import { AppRow } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { WHATS_NEW_PATH } from "./news-route";
import { patchNotes } from "../generated/patch-notes";

export const WhatsNewRow = () => {
  const navigate = useNavigate();
  const newest = patchNotes[0];
  return (
    <AppRow
      lead={<Icon name="book" size={32} />}
      title={words.app.whatsNew}
      detail={words.news.newest(newest.title, formatContentDay(newest.date))}
      onClick={() => navigate(WHATS_NEW_PATH)}
    />
  );
};
