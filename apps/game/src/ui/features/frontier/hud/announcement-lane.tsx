import "./announcement-lane.css";

import type { ReactNode } from "react";

import { words } from "@/ui/design-system/kit/words";
import { FeedToasts } from "@/ui/features/event-feed/quick-feed";

export const AnnouncementLane = ({ banner }: { banner: ReactNode }) => (
  <div className="announcement-lane" data-announcements>
    {banner}
    <div aria-label={words.notices} role="status" className="ui ui-panel announcement-lane__toast empty:hidden">
      <FeedToasts />
    </div>
  </div>
);
