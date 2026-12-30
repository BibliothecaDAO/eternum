import "./kept-oaths.css";

import { heldOaths } from "@bibliothecadao/eternum";
import { Icon } from "@/ui/design-system/icon";
import { orderMeaning } from "@/ui/design-system/icon-meaning";

import { oathName, oathRule } from "./oath-details";

export const KeptOaths = ({ oaths, size }: { oaths: number; size: number }) =>
  oaths === 0 ? null : (
    <span data-kept-oaths={oaths} className="kept-oaths">
      {heldOaths(oaths).map((oath) => (
        <span key={oath} role="img" aria-label={oathName(oath)} data-tip={`${oathName(oath)}: ${oathRule(oath)}`}>
          <Icon name={orderMeaning(oath)} size={size} />
        </span>
      ))}
    </span>
  );
