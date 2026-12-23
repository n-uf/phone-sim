# Changelog

Versions are calendar versions, `YY.M.R`: the two-digit year, the month of the release, and a counter that starts at
`0` each month.

## 26.12.1 — 2026-12-22

First automated release published from GitHub Actions with npm trusted publishing (OIDC) and SLSA provenance, plus
GitHub Packages.

## 26.12.0 — 2026-12-22

First release.

- Core (`@n-uf/phone-sim`, no DOM): five device presets (`iphone`, `iphone-max`, `iphone-notch`, `iphone-se`,
  `android`) and `defineDevicePreset`; `resolvePhoneGeometry` for portrait and landscape with safe areas;
  `toPhoneStyleVars`; the status bar's `PHONE_ICONS` and `DEFAULT_PHONE_TIME`; the mouse swipe's press rules
  `decidePress` and `shouldCommitSwipe` with `DEFAULT_SWIPE_THRESHOLDS`.
- DOM (`/dom`): `attachMouseSwipe` (axis-aware keep attributes, semantic exclusions, axis scrollers, scrollbar
  gutters, scale-normalized coordinates, a bounded click swallow, no idle window listeners), `lockOverscroll` and
  `composeSinks`, with per-document reference-counted markers.
- Motion bridge (`/motion`): `motionSwipeSink` and `connectPhoneSimMotion` for `@n-uf/motion`'s paged swipe.
- Renderers: the light-DOM `<phone-sim>` element (`/element`, `/element/register`), React 18 and 19 (`/react`),
  Vue 3 (`/vue`), Svelte 5 (`/svelte`) and Astro 5 to 7 (`/astro`, `/astro/motion`). Toggling `active` never remounts
  the children; server rendering is deterministic.
- Unlayered `styles.css`, themed with `--phone-sim-*` custom properties.
