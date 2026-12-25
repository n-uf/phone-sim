// The foldable page: which addresses it shows, and how its phone is held. The page itself is tried in a browser.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { resolvePhoneGeometry } from "@n-uf/phone-sim";
import { addressOf, EXAMPLE, EXAMPLE_PATH } from "../src/components/demos/foldable/address.mjs";
import { boxAt, restAt, wayAt, WAYS } from "../src/components/demos/foldable/ways.mjs";
import { GUARD } from "../src/lib/guard.mjs";
import { asExample } from "./template.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const OWN = ["phone-sim.n-uf.com"];

test("an address is shown as one types it, and always by https", () => {
  for (const [typed, url] of [
    ["your-site.com", "https://your-site.com/"],
    ["  https://your-site.com/a?b=1#c ", "https://your-site.com/a?b=1#c"],
    ["your-site.com:8443/x", "https://your-site.com:8443/x"],
    ["//your-site.com", "https://your-site.com/"],
    ["HTTPS://Your-Site.com", "https://your-site.com/"],
  ]) assert.equal(addressOf(typed, OWN).url, url, typed);
});

test("what isn't a site's address is said to be none, and nothing of it is shown", () => {
  for (const typed of ["http://your-site.com", "javascript:alert(1)", "data:text/html,x", "file:///etc", "localhost", "localhost:3000", "app.localhost", "127.0.0.1", "127.1:4321", "2130706433", "0x7f000001", "192.168.1.1", "1", "[::1]", "nonsense", "two words", "https://", "https://your-site.com@other.com", "blob:https://your-site.com/x"]) {
    const { error, url } = addressOf(typed, OWN);
    assert.ok(error, typed);
    assert.equal(url, undefined, typed);
  }
});

test("a name that only leads to a computer nearby, or that is made to fool somebody, is no site's", () => {
  const long = `${"a".repeat(63)}.`;
  for (const typed of ["printer.local", "router.home.arpa", "metadata.google.internal", "app.lan", "localhost.localdomain", "your-bank.com,evil.com", 'a"b.com', "a'b.com", "-a.com", "a-.com", `${"a".repeat(64)}.com`, `${long.repeat(4)}com`, `your-site.com/${"a".repeat(2000)}`, "your-site.com."]) assert.ok(addressOf(typed, OWN).error, typed);
  for (const typed of ["local.your-site.com", "my_draft.your-site.com", "home.your-site.com", "1.your-site.com", `${long.repeat(3)}com`]) assert.ok(addressOf(typed, OWN).url, typed);
});

test("a name in other letters, and signs that turn or hide a text, are shown as what they are", () => {
  for (const [typed, host, url] of [
    ["https://\u0430pple.com/\u202etest", "xn--pple-43d.com", "https://xn--pple-43d.com/%E2%80%AEtest"],
    ["https://your-bank.com\u2044evil.com/", "your-bank.xn--comevil-3d7c.com", "https://your-bank.xn--comevil-3d7c.com/"],
  ]) assert.deepEqual(addressOf(typed, OWN), { url, host }, typed);
});

test("every page of ours first looks whether it stands in the frame of another site", () => {
  for (const page of ["../src/layouts/Base.astro", "../src/pages/examples/media-demo.astro", "../src/pages/examples/seven-walks.astro"]) {
    const html = read(page).slice(read(page).indexOf("<head>"));
    assert.ok(html.includes("set:html={GUARD}") && html.search(/<script|<ThemeBoot|<StageBoot/) === html.indexOf("<script is:inline set:html={GUARD} />"), page);
  }
  const example = asExample('<head><meta charset="utf-8" /><script src=x></script>');
  assert.ok(example.indexOf(`<script>${GUARD}</script>`) > 0 && example.indexOf("<script>") < example.indexOf("<script src=x>"), example);
  // Every other page has the base layout.
  for (const name of readdirSync(new URL("../src/pages/", import.meta.url), { recursive: true })) if (name.endsWith(".astro")) assert.match(read(`../src/pages/${name}`), /GUARD|layouts\/|<Base/, name);
});

test("our own address, and none, is the example: this site never stands in itself", () => {
  for (const typed of ["", "  ", EXAMPLE, EXAMPLE.toUpperCase(), `https://${EXAMPLE}/`, "phone-sim.n-uf.com", "PHONE-SIM.n-uf.com:443", "https://phone-sim.n-uf.com/docs/"]) assert.deepEqual(addressOf(typed, OWN), { url: null, host: EXAMPLE }, typed);
});

test("the four widths are what the library leaves a page, or what Safari gives it under a bar on top", () => {
  for (const { id, width, fold, orientation } of WAYS) {
    const { screen, insets } = resolvePhoneGeometry("iphone-duo", { fold, orientation, finish: "black" });
    // Open, Safari's bar is on top with the time in it, and the page has the whole width.
    assert.equal(fold === 0 ? screen.width - insets.left - insets.right : screen.width, width, id);
  }
});

test("the table of the text has the same sizes under the same names", () => {
  const text = read("../src/content/use-cases/foldable-phone.md");
  for (const { label, width, height } of WAYS) assert.match(text, new RegExp(`^\\| ${label} \\| ${width} \\| ${height} \\|`, "m"));
  assert.ok(text.includes("## Let your site be shown here"), "where the word under the field leads");
  assert.ok(read("../src/components/demos/foldable/AddressField.astro").includes("#let-your-site-be-shown-here"));
});

test("a phone folded by hand never rests where both halves are dark", () => {
  assert.deepEqual([[40, 180], [89, 120], [20, 0], [60, 0]].map(([fold, before]) => restAt(fold, before)), [0, 0, 90, 90]);
  assert.deepEqual([0, 90, 130, 180].map((fold) => restAt(fold, 0)), [0, 90, 130, 180]);
  assert.deepEqual([[0, "portrait"], [0, "landscape"], [130, "portrait"], [130, "landscape"], [180, "landscape"]].map(([fold, held]) => boxAt(fold, held)), ["closed", "side", "folded", "laptop", "upright"]);
  assert.equal(wayAt(130, "portrait").id, "open");
});

test("the example stays out of search results", () => {
  assert.match(read("../src/pages/examples/seven-walks.astro"), /name="robots" content="noindex"/);
  assert.equal(EXAMPLE_PATH, "/examples/seven-walks/");
});
