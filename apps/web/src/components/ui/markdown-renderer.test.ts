import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { MarkdownRenderer } from "./markdown-renderer";

const env = vi.hoisted(() => ({ VITE_PUBLIC_IPFS_GATEWAY: "https://gateway.test/ipfs/" }));
vi.mock("env", () => ({ env }));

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

const IPFS_CODE = "QmSLowoHFTCm3AmxNBDtLpjmsKg8rsPw9QgG9JfHhJemwi";
const linkNames = (html: string) => [...html.matchAll(/<a [^>]*aria-label="([^"]*)"/g)].map(([, name]) => name);
const descriptions = (html: string) => [...html.matchAll(/<img[^>]* alt="([^"]*)"/g)].map(([, text]) => text);

it.each([
  ["a picture", "[![](ipfs://QmImage)](https://forum.test/t/1)", "forum.test/t/1"],
  ["an ipfs file", `[![](ipfs://QmImage)](ipfs://${IPFS_CODE})`, "a file on IPFS"],
  ["a named ipfs file", `[![](ipfs://QmImage)](https://other.test/ipfs/${IPFS_CODE}/map.pdf?x=1)`, "a file on IPFS"],
  ["HTML", '<a href="https://forum.test"><img src="ipfs://QmImage"></a>', "forum.test"],
  ["a comment", '<a href="https://forum.test/t/1"><!-- banner --><img src="ipfs://QmImage"></a>', "forum.test/t/1"],
  ["a blank description", '<a href="https://forum.test/t/1"><img src="ipfs://QmImage" alt=" "></a>', "forum.test/t/1"],
  ["a query", "[![](ipfs://QmImage)](https://forum.test/t/1?utm_source=mail&id=2#reply)", "forum.test/t/1"],
  ["a place on this page", "[![](ipfs://QmImage)](#votes)", "this page"],
  ["an empty address", "[![](ipfs://QmImage)]()", "this page"],
  ["an address of only spaces", '<a href="  "><img src="ipfs://QmImage"></a>', "this page"],
  ["spaces round an address", '<a href=" /games "><img src="ipfs://QmImage"></a>', "/games"],
  ["the home page", "[![](ipfs://QmImage)](/)", "the home page"],
  ["the home page with a query", "[![](ipfs://QmImage)](/?start=true)", "the home page"],
  ["another page of the site", "[![](ipfs://QmImage)](/games/?tab=live)", "/games"],
  ["only a query", "[![](ipfs://QmImage)](?tab=live)", "?tab=live"],
])("names a link that holds only pictures by where it leads: %s", (_case, content, address) => {
  const html = render(content);

  expect(linkNames(html)).toEqual([`Leads to ${address}`]);
  expect(descriptions(html)).toEqual([""]);
});

it.each([
  `https://other.test/ipfs/${IPFS_CODE}`,
  `https://other.test/ipfs/${IPFS_CODE}/picture.png`,
  `https://other.test/ipfs/${IPFS_CODE}?filename=map.png`,
  "https://other.test/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
  "https://other.test/ipfs/bafkqaatine",
  `//other.test/ipfs/${IPFS_CODE}`,
  "https://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi.ipfs.other.test/",
  "https://bafkqaatine.ipfs.other.test/a/b",
  `https://other.test/public/ipfs/${IPFS_CODE}`,
  `/ipfs/${IPFS_CODE}`,
])("says that %s is a file on IPFS", (address) => {
  expect(linkNames(render(`[![](ipfs://QmImage)](${address})`))).toEqual(["Leads to a file on IPFS"]);
});

it.each([
  ["https://other.test/ipfs/bafkqaatine.html", "other.test/ipfs/bafkqaatine.html"],
  [`https://o.test/ipfs/${IPFS_CODE}.html`, `o.test/ipfs/${IPFS_CODE}.h…`],
  [`https://o.test/ipfs/${IPFS_CODE}x`, `o.test/ipfs/${IPFS_CODE}x`],
  [`https://o.test/ipfs/0${IPFS_CODE.slice(1)}`, `o.test/ipfs/0${IPFS_CODE.slice(1)}`],
  [`https://o.test/?from=/ipfs/${IPFS_CODE}`, "o.test"],
  ["https://docs.ipfs.test/ipfs/install", "docs.ipfs.test/ipfs/install"],
  ["https://docs.ipfs.tech/concepts/", "docs.ipfs.tech/concepts"],
  [`https://${IPFS_CODE}.ipfs.o.test`, `${IPFS_CODE.toLowerCase()}.ipfs.o.test`],
  ["https://bafkqaatine.ipfs.docs@forum.test/t", "forum.test/t"],
  ["bafkqaatine.ipfs.png", "bafkqaatine.ipfs.png"],
  [`?from=/ipfs/${IPFS_CODE}`, `?from=/ipfs/${IPFS_CODE}`],
  [`#/ipfs/${IPFS_CODE}`, "this page"],
  [`https://o.test/#/ipfs/${IPFS_CODE}`, "o.test"],
  ["https://github.com/ipfs/kubo", "github.com/ipfs/kubo"],
  ["https://github.com/ipfs/baffled", "github.com/ipfs/baffled"],
  ["//forum.test/t/1?x=1", "forum.test/t/1"],
])("does not say that %s is a file on IPFS", (address, spoken) => {
  expect(linkNames(render(`[![](ipfs://QmImage)](${address})`))).toEqual([`Leads to ${spoken}`]);
});

it("knows a file on IPFS at a gateway that has a path of its own", () => {
  const { VITE_PUBLIC_IPFS_GATEWAY } = env;
  env.VITE_PUBLIC_IPFS_GATEWAY = "https://gateway.test/public/ipfs/";
  try {
    const html = render(`[![](ipfs://QmImage)](ipfs://${IPFS_CODE})`);

    expect(html).toContain(`href="https://gateway.test/public/ipfs/${IPFS_CODE}"`);
    expect(linkNames(html)).toEqual(["Leads to a file on IPFS"]);
  } finally {
    env.VITE_PUBLIC_IPFS_GATEWAY = VITE_PUBLIC_IPFS_GATEWAY;
  }
});

it.each([
  ["https://ipfs.io/ipfs/", "https://ipfs.io/ipfs/"],
  ["ipfs://", gateway("")],
])("trims an address that starts with %s before anything reads it", (written, kept) => {
  const html = render(`<a href="  ${written}${IPFS_CODE} "><img src=" ${written}${IPFS_CODE}  "></a>`);

  expect(html).toContain(`href="${kept}${IPFS_CODE}"`);
  expect(imageSources(html)).toEqual([gateway(IPFS_CODE)]);
  expect(linkNames(html)).toEqual(["Leads to a file on IPFS"]);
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

it.each(["javascript:alert(1)", "  javascript:alert(1)", "&#160;&#9;javascript:alert(1)"])(
  "refuses %j, and gives its link no name",
  (address) => {
    const html = render(`<a href="${address}"><img src="ipfs://QmImage"></a>`);

    expect(imageSources(html)).toEqual([gateway("QmImage")]);
    expect(html).not.toMatch(/href|javascript|Leads to/);
  },
);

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
