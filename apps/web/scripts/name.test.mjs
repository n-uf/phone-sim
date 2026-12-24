// The name that doesn't break after its hyphen (src/lib/name.mjs), in each of the three places it is put in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { satteri } from "@astrojs/markdown-satteri";
import { inlineHtml } from "../src/lib/jsonld.mjs";
import { keepName, nameParts } from "../src/lib/name.mjs";

const NAME = "<no-break>phone-sim</no-break>";

test("only the name alone is a part of its own", () => {
  assert.deepEqual(nameParts("phone-sim watches. Install phone-sim."), ["phone-sim", " watches. Install ", "phone-sim", "."]);
  assert.deepEqual(nameParts("(phone-sim's)"), ["(", "phone-sim", "'s)"]);
  for (const text of ["@n-uf/phone-sim", "phone-sim.n-uf.com", "github.com/n-uf/phone-sim", "phone-sim-tap", "data-phone-sim", "https://example.com/?q=phone-sim&a=1", "https://example.com/?phone-sim", "no name"]) assert.deepEqual(nameParts(text), [text]);
});

test("in Markdown it is kept in text, headings and links, and code and attributes are left alone", async () => {
  const markdown = await satteri({ hastPlugins: [keepName] }).createRenderer({ syntaxHighlight: false });
  const { code, metadata } = await markdown.render(
    ["## Why phone-sim", "1 < 2, it's phone-sim and [phone-sim](https://phone-sim.n-uf.com 'phone-sim').", "`phone-sim` in code, `</code>` too.", '<p title="phone-sim">phone-sim</p>', "```html\n<phone-sim>phone-sim</phone-sim>\n```"].join("\n\n"),
  );
  // The heading's address and its words in the table of contents know nothing of it.
  assert.ok(code.includes(`<h2 id="why-phone-sim">Why ${NAME}</h2>`), code);
  assert.deepEqual(metadata.headings, [{ depth: 2, slug: "why-phone-sim", text: "Why phone-sim" }]);
  assert.ok(code.includes(`phone-sim.n-uf.com" title="phone-sim">${NAME}</a>.`), code);
  assert.ok(code.includes("<code>phone-sim</code> in code"), code);
  assert.equal(code.split("<no-break>").length - 1, 3, code);
});

test("in a question or a takeaway too, and not in its code", () => {
  assert.equal(inlineHtml("Does phone-sim need <code>phone-sim</code> & <b>?"), `Does ${NAME} need <code>phone-sim</code> &amp; &lt;b&gt;?`);
});
