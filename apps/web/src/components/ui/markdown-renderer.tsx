import { resolveIpfsMediaUrl } from "@/lib/media-url";
import { cn } from "@/utils/utils";
import { env } from "env";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";

import Media from "../modules/realms/media";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

interface TreeNode {
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: TreeNode[];
}

const everyNode = (node: TreeNode): TreeNode[] => [node, ...(node.children ?? []).flatMap(everyNode)];

const LONGEST_ADDRESS = 60;

/** An address short enough to be read out: its host and path. */
function spokenAddress(href: string) {
  if (href === "" || href.startsWith("#")) return "this page";

  let address = href.replace(/[?#].*/s, "");
  if (address === "/") return "the home page";
  try {
    const url = new URL(href);
    address = url.host + url.pathname;
  } catch {
    // An address on this site has no host to name.
  }

  // An address that is only a query has no path to name.
  const spoken = address.replace(/\/$/, "") || href;
  return spoken.length > LONGEST_ADDRESS ? `${spoken.slice(0, LONGEST_ADDRESS)}…` : spoken;
}

const isBlank = (text: unknown) => typeof text !== "string" || text.trim() === "";

/**
 * A link that holds only pictures without a description is named by where it leads.
 * It reads the sanitized tree, so it sees only what the page will show.
 */
function nameBareLinks(tree: TreeNode) {
  for (const link of everyNode(tree)) {
    const { href, ariaLabel } = link.properties ?? {};
    if (link.tagName !== "a" || !link.properties || typeof href !== "string" || !isBlank(ariaLabel)) continue;

    const inside = everyNode(link);
    // A picture that lost its address is not drawn, so its description is not there to read.
    if (inside.some(({ value, properties }) => !isBlank(value) || (properties?.src && !isBlank(properties.alt))))
      continue;

    link.properties.ariaLabel = `Leads to ${spokenAddress(href)}`;
    for (const { tagName, properties } of inside) {
      if (tagName === "img" && properties) properties.alt = "";
    }
  }
}

/** The sanitizer drops an address it does not know, so an ipfs:// link or image is given its gateway's first. */
function withGatewayAddresses(node: TreeNode) {
  for (const name of ["href", "src"]) {
    const address = node.properties?.[name];
    if (node.properties && typeof address === "string" && address.startsWith("ipfs://")) {
      node.properties[name] = resolveIpfsMediaUrl(address, env.VITE_PUBLIC_IPFS_GATEWAY);
    }
  }
  node.children?.forEach(withGatewayAddresses);
}

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  return (
    <div className={cn("wrap-break-word", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeRaw, () => withGatewayAddresses, rehypeSanitize, () => nameBareLinks]}
        components={{
          h1: ({ node: _node, ...props }) => <h1 className="realm-prose-h1" {...props} />,
          h2: ({ node: _node, ...props }) => <h2 className="realm-prose-h2 first:mt-0" {...props} />,
          h3: ({ node: _node, ...props }) => <h3 className="realm-prose-h3" {...props} />,
          h4: ({ node: _node, ...props }) => <h4 className="realm-prose-h4" {...props} />,
          // A paragraph may hold an image, whose frame is a block that a p element cannot contain.
          p: ({ node: _node, ...props }) => (
            <div role="paragraph" className="mb-4 leading-7 [&:not(:first-child)]:mt-6" {...props} />
          ),
          a: ({ node: _node, ...props }) => (
            <a
              className="text-primary hover:text-primary/80 [&_img]:border-primary font-medium underline underline-offset-4 [&_img]:border-2"
              {...props}
            />
          ),
          blockquote: ({ node: _node, ...props }) => (
            <blockquote className="border-muted mt-6 border-l-2 pl-6 italic" {...props} />
          ),
          ul: ({ node: _node, ...props }) => <ul className="my-6 ml-6 list-disc [&>li]:mt-2" {...props} />,
          ol: ({ node: _node, ...props }) => <ol className="my-6 ml-6 list-decimal [&>li]:mt-2" {...props} />,
          li: ({ node: _node, ...props }) => <li {...props} />,
          table: ({ node: _node, ...props }) => (
            <div className="my-6 w-full overflow-y-auto">
              <table className="w-full border-collapse text-sm" {...props} />
            </div>
          ),
          thead: ({ node: _node, ...props }) => <thead {...props} />,
          tbody: ({ node: _node, ...props }) => <tbody {...props} />,
          tr: ({ node: _node, ...props }) => <tr className="even:bg-muted m-0 border-t p-0" {...props} />,
          th: ({ node: _node, ...props }) => (
            <th
              className="border px-4 py-2 text-left font-bold [&[align=center]]:text-center [&[align=right]]:text-right"
              {...props}
            />
          ),
          td: ({ node: _node, ...props }) => (
            <td
              className="border px-4 py-2 text-left [&[align=center]]:text-center [&[align=right]]:text-right"
              {...props}
            />
          ),
          hr: ({ node: _node, ...props }) => <hr className="my-4 md:my-8" {...props} />,
          img: ({ node: _node, alt, src, ...props }) => {
            if (!src) {
              return null;
            }
            return <Media src={src} className="mx-auto rounded-md border" alt={alt ?? "Markdown image"} {...props} />;
          },
          pre: ({ node: _node, ...props }) => (
            <pre
              // Wide code scrolls in its box, which the keyboard has to reach first.
              tabIndex={0}
              className="focus-visible:ring-ring mt-6 mb-4 overflow-x-auto rounded-lg border bg-black p-4 focus-visible:ring-2 focus-visible:outline-hidden"
              {...props}
            />
          ),
          code: ({ node: _node, className: _className, ...props }) => (
            <code
              className="bg-muted relative rounded px-[0.3rem] py-[0.2rem] font-mono text-sm in-[pre]:bg-transparent in-[pre]:p-0 in-[pre]:text-white"
              {...props}
            />
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
