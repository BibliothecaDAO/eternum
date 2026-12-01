import "./oath-hero-figure.css";

import { Fragment } from "react";

import { heroPieces, type OathHero } from "./oath-details";

export const OathHeroFigure = ({ hero }: { hero: OathHero }) => {
  const [first, ...rest] = heroPieces(hero);
  if (rest.length === 0) return first;
  return (
    <span className="oath-hero" data-oath-hero-change>
      <span>{first}</span>
      {rest.map((piece) => (
        <Fragment key={piece}>
          {" "}
          <span>{piece}</span>
        </Fragment>
      ))}
    </span>
  );
};
