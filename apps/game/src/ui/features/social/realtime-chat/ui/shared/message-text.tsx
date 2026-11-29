import { isRealmsSite } from "@/config/app-address";
import { Icon } from "@/ui/design-system/icon";
import { HudAspectName } from "@/ui/design-system/kit/hud-elements";
import type { AspectId } from "@bibliothecadao/types";

import { messageParts } from "../../model/mentions";

/**
 * A message's words as they read: a mention of a player in the accent (the reader's own in gold), a link as its site and
 * path, pressable, one off Realms' own sites marked as leaving, and the rest as written.
 */
export const MessageText = ({
  content,
  names,
  me,
  aspectOfName,
  onLink,
}: {
  content: string;
  /** The players a mention may name. */
  names: readonly string[];
  /** The reader's own name, lit where it is mentioned. */
  me: string | null;
  aspectOfName?: (name: string) => AspectId | null;
  onLink: (url: URL) => void;
}) =>
  messageParts(content, names).map((part, index) => {
    if (part.type === "text") return <span key={index}>{part.text}</span>;
    if (part.type === "mention") {
      const isSelf = part.name === me;
      const mentionAspect = isSelf ? null : (aspectOfName?.(part.name) ?? null);
      return (
        <span key={index} data-mention={part.name} className={isSelf ? "text-hud-gold" : "text-hud-accent"}>
          {mentionAspect !== null ? <HudAspectName aspect={mentionAspect}>{part.text}</HudAspectName> : part.text}
        </span>
      );
    }
    return (
      <a
        key={index}
        href={part.url.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => {
          event.preventDefault();
          onLink(part.url);
        }}
        className="break-all text-hud-accent underline underline-offset-2"
      >
        {linkWords(part.url)}
        {!isRealmsSite(part.url) && (
          <Icon name="external-link" size={14} className="ml-0.5 inline-block align-hud-icon" alt="" />
        )}
      </a>
    );
  });

/** A link as a reader reads it: its site and where on it, without the protocol or a leading www. */
const linkWords = (url: URL) =>
  `${url.host.replace(/^www\./, "")}${url.pathname === "/" ? "" : url.pathname}${url.search}`;
