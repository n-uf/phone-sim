// The name that doesn't break after its hyphen (src/lib/keep-name.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepName } from "../src/lib/keep-name.mjs";

const NAME = "<no-break>phone-sim</no-break>";

test("the name in running text is kept together, wherever it stands", () => {
  assert.equal(keepName("<p>phone-sim watches the drag. Install phone-sim.</p>"), `<p>${NAME} watches the drag. Install ${NAME}.</p>`);
  assert.equal(keepName("<a href=\"/\">phone-sim's</a>, (phone-sim)"), `<a href="/">${NAME}'s</a>, (${NAME})`);
});

test("addresses, packages, code, attributes and what isn't text stay as they are", () => {
  for (const html of [
    "<p>@n-uf/phone-sim, phone-sim.n-uf.com, github.com/n-uf/phone-sim, phone-sim-tap, data-phone-sim</p>",
    '<a title="phone-sim > all" href="/phone-sim">x</a>',
    "<title>phone-sim</title><style>.a{content:'phone-sim'}</style><script>const a = 'phone-sim <b>';</script>",
    "<pre><code>phone-sim</code> phone-sim</pre><p><code>phone-sim</code></p><!-- phone-sim -->",
    "<astro-island props=\"{}\"><p>phone-sim</p></astro-island>",
  ]) assert.equal(keepName(html), html);
});

test("nothing else changes, and the text one copies is the same", () => {
  const html = "<!doctype html><html><body>1 < 2 &amp; phone-sim</body></html>";
  assert.equal(keepName(html).replace(/<\/?no-break>/g, ""), html);
});
