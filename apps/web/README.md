# The site of phone-sim

An Astro site: `pnpm web:build` builds it, `pnpm web:test` runs its unit tests.

## Its checks in a browser

`scripts/stage-spec.mjs` tries the built site in Chromium, Firefox and WebKit. It comes in parts, and its head says how to run
one. The sets `site-…` of [`nuf.yaml`](../../nuf.yaml) run those parts on rented machines, and few changes need all of them:

```sh
node apps/web/scripts/sets.mjs                          # what this branch has changed since origin/main
git diff --name-only HEAD~1 | node apps/web/scripts/sets.mjs -
```

It prints the names of the sets, and says why. The table is what it goes by. The first row that fits a file counts, and a file
that no row fits needs all parts: the stage, the layouts, the styles, the library.

| Files | Parts | Why |
|---|---|---|
| `apps/web/scripts/stage-spec.mjs`, `nuf.yaml` | by hand | the parts whose checks or sets have changed |
| `apps/web/scripts/samples.mjs` | samples | it builds the code of the docs pages |
| `apps/web/scripts/**`, `apps/web/README.md`, `apps/web/public/**`, `apps/web/src/lib/{jsonld,schema,lastmod,llms}.mjs`, `apps/web/src/pages/*.txt.ts` | none | the unit tests and the build cover it |
| `*.md`, `.github/**`, `playground/**`, `packages/phone-sim/{test,type-fixtures,scripts}/**`, `packages/phone-sim/*.md` | none | it isn't part of the site |
| `apps/web/src/docs/**`, `apps/web/src/pages/docs/**`, `apps/web/src/lib/site.mjs` | docs, guides, samples, routes, home | the texts and the menu of the docs |
| `apps/web/src/content/**`, `apps/web/src/pages/use-cases/**`, `apps/web/src/pages/blog/**` | demos, routes | the articles |
| `apps/web/src/components/demos/{controls,keyboard,whole-site,flash}/**` | guides, tools, samples, apps-3 | one page's demo |
| `apps/web/src/components/demos/{phones,mouse-swipe,five-frameworks}/**` | docs, apps | one page's demo |
| `apps/web/src/components/demos/use-cases/**` | demos | an article's demo |
| `apps/web/src/components/demos/phone/**` | demos, docs, guides, tools, apps, routes, pocket | the phone that all those pages share |
| `apps/web/src/pages/index.astro`, `apps/web/src/components/home/**`, `apps/web/src/scripts/home.ts`, `apps/web/src/styles/home.css` | home, feel, phones, torch, routes, plain, pocket, room, contrast | the home page |
| `apps/web/src/lib/home.mjs` | home, feel, phones, torch, routes, plain, pocket, room, contrast, demos, tools | the words of the home page, and of the controls around every phone |

`docs` and `guides` try each docs page in one window in Chromium, in two in WebKit and in all four in Firefox. So whoever makes
or changes a page also looks at pictures of it, wide and narrow, light and dark, in all three engines.

`room` and `contrast` run in Firefox only on those machines. In Chromium they need a graphics card, and `sets.mjs` prints the
line for it.
