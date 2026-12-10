import "./announcement-lane.css";

import type { ReactNode } from "react";

import { NoticeCard } from "@/ui/features/event-feed/quick-feed";

export const AnnouncementLane = ({ banner }: { banner: ReactNode }) => (
  <div className="announcement-lane" data-announcements>
    {banner}
    <NoticeCard />
  </div>
);
