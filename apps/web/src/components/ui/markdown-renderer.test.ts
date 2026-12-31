import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";

import { MarkdownRenderer } from "./markdown-renderer";

const render = (content: string) => renderToString(createElement(MarkdownRenderer, { content, className: "outer" }));

it("renders a proposal's body in the look it is given", () => {
  const html = render(
    "# Title\n\nSee [the forum](https://forum.test/t/1).\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n- one\n\n```\ncode\n```",
  );

  expect(html).toMatch(/^<div class="[^"]*\bouter\b/);
  expect(html).toContain('<h1 class="realm-prose-h1">Title</h1>');
  expect(html).toMatch(/<a class="[^"]+" href="https:\/\/forum\.test\/t\/1">the forum<\/a>/);
  expect(html).toMatch(/<table[^>]*>.*<th[^>]*>A<\/th>.*<td[^>]*>1<\/td>/s);
  expect(html).toMatch(/<ul[^>]*>\s*<li>one<\/li>/);
  expect(html).toMatch(/<pre[^>]*><code[^>]*>code\n<\/code><\/pre>/);
  expect(html).not.toContain("[object Object]");
});

it("shows an ipfs image through the gateway, in a frame its paragraph can hold", () => {
  const html = render("![A map](ipfs://QmMap)");

  expect(html).toMatch(/<img alt="A map"[^>]* src="https:\/\/[^"]+\/ipfs\/QmMap"/);
  expect(html).not.toMatch(/<p[ >]/);
});

const gateway = (path: string) => `https://ipfs.filebase.io/ipfs/${path}`;
const imageSources = (html: string) => [...html.matchAll(/<img[^>]* src="([^"]*)"/g)].map(([, src]) => src);

it("shows both of two ipfs images with no space between them", () => {
  const html = render("![A](ipfs://QmA)![B](ipfs://QmB)");

  expect(imageSources(html)).toEqual([gateway("QmA"), gateway("QmB")]);
});

it("keeps the link round an ipfs image", () => {
  const html = render("[![Map](ipfs://QmImage)](ipfs://QmPage)");

  expect(imageSources(html)).toEqual([gateway("QmImage")]);
  expect(html).toMatch(new RegExp(`<a [^>]*href="${gateway("QmPage")}"[^>]*>.*<img .*</a>`));
});

it("leaves an ipfs address in code, and any other address, as written", () => {
  const html = render("`ipfs://QmA`\n\n```\nipfs://QmB\n```\n\n[C](https://other.test/ipfs/QmC)");

  expect(html).toMatch(/<code[^>]*>ipfs:\/\/QmA<\/code>/);
  expect(html).toMatch(/<pre[^>]*><code[^>]*>ipfs:\/\/QmB\n<\/code><\/pre>/);
  expect(html).toContain('href="https://other.test/ipfs/QmC"');
});

it("sends a plain ipfs link and an HTML image to the gateway", () => {
  expect(render("[the page](ipfs://QmPage)")).toContain(`href="${gateway("QmPage")}"`);
  expect(imageSources(render('<img src="ipfs://QmMap" alt="A map">'))).toEqual([gateway("QmMap")]);
});
