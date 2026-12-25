pnpm monorepo: the library `@n-uf/phone-sim` (`packages/phone-sim`) and a Vite playground (`playground`) with a
real-browser spec. See README.md.

- One public MIT package with subpath entries. The core entry (`src/index.ts` and `src/core`) has no DOM types and
  no host globals; `./dom` uses the DOM only; each framework entry imports only its own framework. Never import a
  framework or `@n-uf/motion` outside its entry; `scripts/check-dist.mjs` enforces it, with isolated
  `skipLibCheck: false` type fixtures in `packages/phone-sim/type-fixtures`.
- Every renderer draws the same chrome from `src/internal/view.ts` and runs the same client side from
  `src/internal/frame.ts`. Keep the fixed child slots: toggling `active` must never remount children.
- `styles.css` stays unlayered and Tailwind-free, and never centres the frame.
- No synthetic touch events outside `./touch`, which no other entry imports; the mouse swipe uses pointer, mouse, keyboard
  and focus events only. `playground/scripts/touch-compare.mjs` holds the finger against real touch: run it on any
  change to `./touch`, in Chromium, Firefox and WebKit.
- Inside the library, import siblings by relative path (`.js` suffix), never by the package name.
- Versions are calendar versions `YY.M.R`: a release PR runs `pnpm version:bump` and adds a CHANGELOG entry; merging
  to `main` publishes through `.github/workflows/release.yml` (see its header). Never hand-type a version or publish
  from a laptop.
- `pnpm check` runs lint (with the public-words check), build, types, tests and the dist check. `pnpm spec:browser`
  runs the playground in a local headless Chromium.
- Where browser checks run: on the machines of `nuf.yaml`, whose sets cover Chromium, Firefox and WebKit, for a pushed
  commit. A change of the site sends what `node apps/web/scripts/sets.mjs` prints, six sets at most, once, for the commit
  that is to be merged; after a red one that set alone; all of them (`--all`) only before a release. A commit that changes
  only checks sends none. Where several people or agents work, one of them sends the sets, for the joined commit only, and
  stops the older commit's runs first. A laptop's browser is for pictures, measurements and hunting one fault: no whole specs beside them,
  and one checkout at a time.
- README.md is kept identical in the repository root and `packages/phone-sim` (the dist check compares them), and
  so is LICENSE.
