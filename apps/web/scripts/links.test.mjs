// Tests for scripts/check-links.mjs on small built sites made per test.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "check-links.mjs");
const HOST = "phone-sim.n-uf.com";

const head = `<meta property="og:image" content="https://${HOST}/og.png"><meta name="twitter:image" content="https://${HOST}/og.png">`;
const page = (body = "", extra = head) => `<!doctype html><html><head>${extra}</head><body>${body}</body></html>`;

/** An app folder with `dist` and `src/content`; `files` are relative to it. */
function site(files) {
  const root = mkdtempSync(join(tmpdir(), "check-links-"));
  for (const [rel, text] of Object.entries({ "dist/og.png": "png", "dist/index.html": page(), ...files })) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}

function run(root, env = {}) {
  return spawnSync(process.execPath, [script, "--host", HOST, "--content", root, join(root, "dist")], {
    encoding: "utf8",
    env: { ...process.env, VERCEL_ENV: "", ...env },
  });
}
const ok = (r) => assert.equal(r.status, 0, r.stderr);
const bad = (r, re) => {
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, re);
};

test("internal links that exist pass: absolute, relative, own host, query, hash, files, other hosts", () => {
  const body = `<a href="/blog/a/">a</a><a href="blog/a/?x=1#y">b</a><a href="https://${HOST}/blog/a/">c</a><a href="/og.png">d</a>
    <a href="https://example.org/nowhere/">e</a><a href="#top">f</a><a href="mailto:x@example.org">g</a>`;
  ok(run(site({ "dist/index.html": page(body), "dist/blog/a/index.html": page(`<a href="../../">home</a>`) })));
});

test("a broken internal link fails, absolute, relative or with the own host", () => {
  for (const href of ["/nope/", "nope/", `https://${HOST}/nope/`, `//${HOST}/nope/`, "/nope.png"]) {
    bad(run(site({ "dist/index.html": page(`<a href="${href}">x</a>`) })), /no built file/);
  }
});

test("a missing script, stylesheet or image file fails; text inside a script is not markup", () => {
  for (const body of [`<img src="/gone.png">`, `<script src="/_astro/gone.js"></script>`, `<link rel="stylesheet" href="/gone.css">`]) {
    bad(run(site({ "dist/index.html": page(body) })), /gone/);
  }
  ok(run(site({ "dist/index.html": page(`<script>const html = '<a href="/nope/">';</script>`) })));
});

test("a page without og:image or twitter:image, or with one that is not built, fails", () => {
  bad(run(site({ "dist/index.html": page("", "") })), /no og:image[\s\S]*no twitter:image/);
  bad(run(site({ "dist/index.html": page("", head.replace("/og.png", "/og/x.png")) })), /og:image \/og\/x\.png: no built file/);
});

test("a {{live marker left in a page or in llms.txt fails", () => {
  bad(run(site({ "dist/index.html": page("<p>{{live:/blog/a/}}x{{/live}}</p>") })), /marker is left/);
  bad(run(site({ "dist/llms.txt": "x {{/live}}" })), /marker is left/);
});

test("`{{ liveCount }}` in a page is ordinary text; a broken marker is not", () => {
  ok(run(site({ "dist/index.html": page("<p>{{ liveCount }} {{ livePreview }}</p>") })));
  for (const text of ["{{live", "{{live:/x/", "{{/live}}", "{{ /live }}"]) {
    bad(run(site({ "dist/index.html": page(`<p>${text}</p>`) })), /marker is left/);
  }
});

const DRAFT = "---\ntitle: x\nupdated: 2026-11-01\ndraft: True # later\n---\nBody\n";
const draftSite = (files) => site({ "src/content/blog/soon.md": DRAFT, ...files });

test("a draft that is not built passes", () => {
  ok(run(draftSite({})));
});

test("a built draft, or one listed in the sitemap or llms.txt, is a leak", () => {
  bad(run(draftSite({ "dist/blog/soon/index.html": page() })), /a draft is built/);
  bad(run(draftSite({ "dist/sitemap-0.xml": `<loc>https://${HOST}/blog/soon/</loc>` })), /lists the draft/);
  bad(run(draftSite({ "dist/llms.txt": `- [x](https://${HOST}/blog/soon/): y` })), /lists the draft/);
});

test("a preview may build a draft, with noindex only, and never lists it", () => {
  const preview = { VERCEL_ENV: "preview" };
  ok(run(draftSite({ "dist/blog/soon/index.html": page("", `${head}<meta name="robots" content="noindex">`) }), preview));
  bad(run(draftSite({ "dist/blog/soon/index.html": page() }), preview), /without noindex/);
  bad(run(draftSite({ "dist/llms.txt": `- [x](https://${HOST}/blog/soon/): y` }), preview), /lists the draft/);
});

const noindex = page("", `${head}<meta name="robots" content="noindex">`);
const locs = (...paths) => paths.map((path) => `<url><loc>https://${HOST}${path}</loc></url>`).join("");

test("the list page of a section with only drafts is a draft too", () => {
  const preview = { VERCEL_ENV: "preview" };
  const built = { "dist/blog/index.html": noindex, "dist/blog/soon/index.html": noindex };
  ok(run(draftSite({ ...built, "dist/sitemap-0.xml": locs("/") }), preview));
  bad(run(draftSite({ ...built, "dist/sitemap-0.xml": locs("/", "/blog/") }), preview), /sitemap-0\.xml: lists the draft \/blog\/ /);
  bad(run(draftSite({ ...built, "dist/llms.txt": `- [Blog](https://${HOST}/blog/): b` }), preview), /llms\.txt: lists the draft \/blog\/ /);
  bad(run(draftSite({ "dist/blog/index.html": page() }), preview), /\/blog\/: a draft preview without noindex/);
  bad(run(draftSite({ "dist/blog/index.html": noindex })), /\/blog\/: a draft is built/);
});

test("once a section has a live page, its list page may be listed", () => {
  const files = {
    "src/content/blog/now.md": "---\nupdated: 2026-11-01\n---\nBody\n",
    "dist/blog/index.html": page(),
    "dist/blog/now/index.html": page(),
    "dist/sitemap-0.xml": locs("/blog/", "/blog/now/"),
  };
  ok(run(draftSite(files)));
  ok(run(draftSite({ ...files, "dist/blog/soon/index.html": noindex }), { VERCEL_ENV: "preview" }));
});

test("usage: no host, or a host with a scheme, exits 2", () => {
  assert.equal(spawnSync(process.execPath, [script], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, "--host", `https://${HOST}`], { encoding: "utf8" }).status, 2);
});
