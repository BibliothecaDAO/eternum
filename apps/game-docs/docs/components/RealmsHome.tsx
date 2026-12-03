import BRAND from "../brand.gen.json";
import { firstLinkOf, gameSections } from "../utils/sidebar-tree";
import { playOrigin } from "./PlayLink";
import { SeasonBadge } from "./SeasonStatus";

export function RealmsHome() {
  const games = gameSections();

  return (
    <div className="docs-realms-home">
      <section className="docs-home-section" aria-label="Games">
        <div className="docs-home-kicker">Games</div>
        <div className="docs-game-grid">
          {games.map((game) => (
            <div key={game.id} className="docs-game-card">
              <div className="docs-game-card-body">
                <div className="docs-game-card-head">
                  <img src={BRAND.marks.lockups[game.id]} alt={game.text} className="docs-game-lockup" />
                  <SeasonBadge />
                </div>
                <p className="docs-game-summary">{game.summary}</p>
              </div>
              <div className="docs-game-actions">
                <a href={firstLinkOf(game)} className="docs-btn-primary">
                  Open {game.text} docs
                </a>
                <a href={playOrigin} className="docs-btn-secondary">
                  Play
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
