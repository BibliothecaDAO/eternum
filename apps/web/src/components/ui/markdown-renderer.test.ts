import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { MarkdownRenderer } from "./markdown-renderer";

vi.mock("env", () => ({ env: { VITE_PUBLIC_IPFS_GATEWAY: "https://gateway.test/ipfs/" } }));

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

  expect(html).toMatch(/<img alt="A map"[^>]* src="https:\/\/gateway\.test\/ipfs\/QmMap"/);
  expect(html).not.toMatch(/<p[ >]/);
});

const gateway = (path: string) => `https://gateway.test/ipfs/${path}`;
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

const linkNames = (html: string) => [...html.matchAll(/<a [^>]*aria-label="([^"]*)"/g)].map(([, name]) => name);
const descriptions = (html: string) => [...html.matchAll(/<img[^>]* alt="([^"]*)"/g)].map(([, text]) => text);

it.each([
  ["a picture", "[![](ipfs://QmImage)](https://forum.test/t/1)", "forum.test/t/1"],
  ["an ipfs page", "[![](ipfs://QmImage)](ipfs://QmPage)", "gateway.test/ipfs/QmPage"],
  ["HTML", '<a href="https://forum.test"><img src="ipfs://QmImage"></a>', "forum.test"],
  ["a comment", '<a href="https://forum.test/t/1"><!-- banner --><img src="ipfs://QmImage"></a>', "forum.test/t/1"],
  ["a blank description", '<a href="https://forum.test/t/1"><img src="ipfs://QmImage" alt=" "></a>', "forum.test/t/1"],
  ["a query", "[![](ipfs://QmImage)](https://forum.test/t/1?utm_source=mail&id=2#reply)", "forum.test/t/1"],
  ["a place on this page", "[![](ipfs://QmImage)](#votes)", "this page"],
  ["an empty address", "[![](ipfs://QmImage)]()", "this page"],
  ["the home page", "[![](ipfs://QmImage)](/)", "the home page"],
  ["the home page with a query", "[![](ipfs://QmImage)](/?start=true)", "the home page"],
  ["another page of the site", "[![](ipfs://QmImage)](/games/?tab=live)", "/games"],
  ["only a query", "[![](ipfs://QmImage)](?tab=live)", "?tab=live"],
])("names a link that holds only pictures by where it leads: %s", (_case, content, address) => {
  const html = render(content);

  expect(linkNames(html)).toEqual([`Leads to ${address}`]);
  expect(descriptions(html)).toEqual([""]);
});

it("names a link in a browser that has no URL.canParse", () => {
  vi.stubGlobal("URL", class extends URL {});
  Object.defineProperty(URL, "canParse", { value: undefined });
  try {
    expect(linkNames(render("[![](ipfs://QmImage)](https://forum.test/t/1)"))).toEqual(["Leads to forum.test/t/1"]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("names a link once, however many pictures it holds", () => {
  const html = render("[![](ipfs://QmA) ![](ipfs://QmB)](https://forum.test/t/1)");

  expect(imageSources(html)).toHaveLength(2);
  expect(html.match(/Leads to/g)).toHaveLength(1);
});

it("cuts the name of a very long address", () => {
  const [name] = linkNames(render(`[![](ipfs://QmImage)](https://forum.test/${"a".repeat(500)})`));

  expect(name).toBe(`Leads to forum.test/${"a".repeat(49)}…`);
});

it("gives no name to a link the sanitizer left without an address", () => {
  const html = render('<a href="javascript:alert(1)"><img src="ipfs://QmImage"></a>');

  expect(imageSources(html)).toEqual([gateway("QmImage")]);
  expect(html).not.toContain("Leads to");
});

it("keeps the name a link or a picture already has", () => {
  expect(render("[![A map](ipfs://QmImage)](https://forum.test)")).toContain('alt="A map"');
  expect(render("[![A map](ipfs://QmImage)](https://forum.test)")).not.toContain("Leads to");
  expect(render("[The forum ![](ipfs://QmImage)](https://forum.test)")).toContain('alt=""');
  expect(render("![](ipfs://QmImage)")).toContain('alt=""');
  expect(
    linkNames(render('<a href="https://forum.test" aria-label="The forum"><img src="ipfs://QmImage"></a>')),
  ).toEqual(["The forum"]);
});

it("lets the keyboard into a block of code", () => {
  expect(render("```\ncode\n```")).toMatch(/<pre [^>]*tabindex="0"/i);
});
