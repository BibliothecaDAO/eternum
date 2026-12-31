import type { ReactNode } from "react";

/** The "ve" of veLORDS, in any case the copy writes it, where it starts the word. */
const VE_LORDS = /\b(ve)(?=lords\b)/i;

/**
 * Text that may name veLORDS, for a title or label CSS sets in capitals: its "ve" skips the capitals and keeps the
 * case the copy writes, so "veLORDS" never reads "VELORDS". The copy stays as written; anything but a string passes
 * through unchanged. The marked text is one inline element, so a flex parent's gap never opens inside a word.
 */
export function TokenText({ children }: { children: ReactNode }) {
  if (typeof children !== "string" || !VE_LORDS.test(children)) return children;
  return (
    <span>
      {children.split(VE_LORDS).map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} className="normal-case">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  );
}
