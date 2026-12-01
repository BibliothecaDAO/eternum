import "./oath-hero-figure.css";

import type { OathHero } from "./oath-details";

export const OathHeroFigure = ({ hero }: { hero: OathHero }) =>
  typeof hero === "string" ? (
    hero
  ) : (
    <span className="oath-hero" data-oath-hero-change>
      <span>{hero.from}</span>
      <span>→ {hero.to}</span>
    </span>
  );
