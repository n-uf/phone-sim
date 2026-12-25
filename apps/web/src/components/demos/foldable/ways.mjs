// The ways the foldable page holds its phone (no DOM); tested by apps/web/scripts/demo-foldable.test.mjs.

/**
 * The four widths that Safari gives a page on iPhone Duo, each with how the phone is held for it and looked at.
 * https://webkit.org/blog/18486/webkit-features-for-safari-27-1/
 */
export const WAYS = Object.freeze(
  /** @type {const} */ ([
    { id: "closed", width: 382, height: 580, label: "Closed", fold: 0, orientation: "portrait", pose: { yaw: -20, pitch: 6 } },
    { id: "side", width: 594, height: 368, label: "Closed, turned", fold: 0, orientation: "landscape", pose: { yaw: 14, pitch: 8 } },
    { id: "upright", width: 669, height: 867, label: "Open, turned", fold: 180, orientation: "landscape", pose: { yaw: -14, pitch: 6 } },
    { id: "open", width: 951, height: 585, label: "Open", fold: 180, orientation: "portrait", pose: { yaw: -9, pitch: 7 } },
  ]),
);

/** @typedef {(typeof WAYS)[number]["id"]} WayId */

/** The way a phone folded by hand is nearest to: under 90 degrees the page is on the cover. @param {number} fold @param {string} orientation */
export const wayAt = (fold, orientation) =>
  /** @type {(typeof WAYS)[number]} */ (WAYS.find((way) => way.orientation === orientation && way.fold === (fold < 90 ? 0 : 180)));

/**
 * Where a phone comes to rest that was let go at `fold`, having rested at `before`. Nearly closed one would look at two dark
 * halves: it goes on to the next place where there is a page to be seen.
 * @param {number} fold @param {number} before
 */
export const restAt = (fold, before) => (fold > 0 && fold < 90 ? (before < 90 ? 90 : 0) : fold);

/** What of the glass the page has, for the stylesheet: a way's id, or `folded` and `laptop` half open. @param {number} fold @param {string} orientation */
export const boxAt = (fold, orientation) => (fold >= 90 && fold < 180 ? (orientation === "portrait" ? "folded" : "laptop") : wayAt(fold, orientation).id);
