// The landing page template and our page about it: the screens that the text names are there, the app that lies in the template is
// the one of its source, and it finds its files in a folder of this site too. The pages themselves are tried in a browser.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { GET, PARTS, TEMPLATE_PATH, WIDE } from "../src/components/demos/landing/parts.mjs";
import { asExample, moved } from "./template.mjs";

const template = new URL("../../../templates/app-landing-page/", import.meta.url);
const read = (path) => readFileSync(new URL(path, template), "utf8");
const page = read("index.html");
const teas = read("app/src/teas.ts");
const built = (() => {
  const folder = "public/app/_expo/static/js/web/";
  const files = readdirSync(new URL(folder, template));
  assert.equal(files.length, 1, `one build of the app, not ${files}`);
  return read(`${folder}${files[0]}`);
})();

test("each part of the template's text names a screen that the app has", () => {
  const named = [...page.matchAll(/data-app="([^"]*)"/g)].map(([, address]) => address);
  const ids = [...teas.matchAll(/id: "([^"]+)"/g)].map(([, id]) => id);
  assert.equal(ids.length, 6);
  assert.equal(named.length, PARTS.length - 1); // the last one is the page's end
  for (const address of named) {
    const [screen, id] = address.slice(1).split("/");
    assert.ok(address.startsWith("#") && (screen === "notes" || (screen === "tea" && ids.includes(id))), address);
  }
});

test("the built app is that of the source", () => {
  // What one sees of each tea and of each note, and what a screen reader says: a build that was forgotten has other words or colours.
  const words = [...teas.matchAll(/(?:name|say|color|on|water|text|day): "([^"]+)"/g)].map(([, word]) => word);
  for (const file of ["Cup", "Notes"]) words.push(...[...read(`app/src/${file}.tsx`).matchAll(/(?:aria-label|placeholder)="([^"]+)"/g)].map(([, word]) => word));
  assert.ok(words.length > 40, `${words.length} words`);
  for (const word of words) assert.ok(built.includes(JSON.stringify(word).slice(1, -1)) || built.includes(word.replaceAll("°", "\\xb0")), `npm run app in the template: "${word}" is not in the build`);
});

test("the licenses of what is in the template go along into what is built from it", () => {
  assert.equal(read("public/app/LICENSES.txt"), read("app/public/LICENSES.txt"));
  for (const name of ["react-native-web", "react-dom", "expo", "hyphenate-style-name"]) assert.match(read("public/app/LICENSES.txt"), new RegExp(`^(.*, )?${name}(,|$)`, "m"));
  assert.match(read("public/OFL.txt"), /SIL OPEN FONT LICENSE Version 1\.1/);
});

test("the choice between a desktop and a phone is there at the same sizes in the script and in the styles", () => {
  const styles = readFileSync(new URL("../src/components/demos/landing/LandingDemo.astro", import.meta.url), "utf8");
  assert.equal(styles.split(`@media ${WIDE} {`).length, 3); // the phone, and the words for it
});

test("in a folder of this site the app's files are asked for there", () => {
  assert.equal(moved('a("/app/assets/x.ttf") <script src="/app/_expo/y.js">', TEMPLATE_PATH), `a("${TEMPLATE_PATH}app/assets/x.ttf") <script src="${TEMPLATE_PATH}app/_expo/y.js">`);
  for (const text of [built, read("public/app/index.html")]) assert.ok(!/["'(]\/app\//.test(moved(text, TEMPLATE_PATH)));
  assert.match(read("app/app.json"), /"baseUrl": "\/app"/);
});

test("an example isn't found by search, and has a picture when it is shared", () => {
  const html = asExample(page);
  assert.match(html, /<head>\s*<meta name="robots" content="noindex" \/>/);
  assert.match(html, /property="og:image" content="https:\/\/phone-sim\.n-uf\.com\//);
});

test("the command gets the folder that is there, and the guide says the same", () => {
  assert.equal(GET, "npx degit n-uf/phone-sim/templates/app-landing-page my-landing-page");
  assert.ok(read("README.md").includes(GET));
});
