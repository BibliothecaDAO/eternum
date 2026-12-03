import { useEffect, useState } from "react";
import { loadDirectory } from "../utils/dashboard-data";
import { seasonBadgeOf, seasonDatesOf, seasonStatusOf, type SeasonStatus } from "../utils/season-status";

type SeasonRead = { status: SeasonStatus | null } | { failed: true } | null;

function useSeasonStatus(): SeasonRead {
  const [read, setRead] = useState<SeasonRead>(null);
  useEffect(() => {
    let cancelled = false;
    loadDirectory()
      .then((directory) => !cancelled && setRead({ status: seasonStatusOf(directory.games, Date.now()) }))
      .catch(() => !cancelled && setRead({ failed: true }));
    return () => {
      cancelled = true;
    };
  }, []);
  return read;
}

export function SeasonBadge() {
  const read = useSeasonStatus();
  if (!read || "failed" in read || !read.status) return null;
  return <span className="docs-game-badge">{seasonBadgeOf(read.status)}</span>;
}

export function SeasonDates() {
  const read = useSeasonStatus();
  if (!read) return <>Reading the season's dates from the game…</>;
  if ("failed" in read) return <>The game did not answer; its dates show in the game.</>;
  if (!read.status) return <>No season game is listed yet.</>;
  return <>{seasonDatesOf(read.status)}</>;
}
