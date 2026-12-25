// The address somebody types on the foldable page; tested by apps/web/scripts/demo-foldable.test.mjs.

/** What our own example is called on the glass. */
export const EXAMPLE = "seven-walks.example";
/** Where it is. */
export const EXAMPLE_PATH = "/examples/seven-walks/";

const NOT_HTTPS = "Only addresses with https:// can be shown here.";
const NO_SITE = "That isn't the address of a website.";

const LONGEST = 2000;
/** One part of a host's name, as DNS has them: `new URL` lets quotes, commas and more through, which only serve to fool somebody. */
const PART = /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/;
/** Names of one's own computer, or of others in the network it is in. A last part of digits is a number: `127.1` and `1` are ones too. */
const NEAR = /(^|\.)(localhost|localdomain|local|internal|intranet|corp|home|lan|home\.arpa|\d+)$/;
/** @param {string} name */
const isSite = (name) => {
  const parts = name.split(".");
  return name.length <= 253 && parts.length > 1 && parts.every((part) => PART.test(part)) && !NEAR.test(name);
};

/**
 * The address somebody typed, as one that may be shown: https only, and one of `own` (or nothing) is our example (`url` is
 * `null`), so the site never stands in itself.
 * @param {string} text
 * @param {readonly string[]} [own] the names of this site's hosts
 * @returns {{ url: string | null, host: string, error?: undefined } | { error: string }}
 */
export function addressOf(text, own = []) {
  const typed = text.trim();
  if (typed === "") return { url: null, host: EXAMPLE };
  const scheme = /^([a-z][a-z0-9+.-]*):(?!\d)/i.exec(typed)?.[1].toLowerCase();
  if (scheme === "http") return { error: NOT_HTTPS };
  if (scheme !== undefined && scheme !== "https") return { error: NO_SITE };
  let url;
  try {
    url = new URL(scheme === undefined ? `https://${typed.replace(/^\/+/, "")}` : typed);
  } catch {
    return { error: NO_SITE };
  }
  // A name and a password in an address only ever serve to fool somebody, too.
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.href.length > LONGEST || !isSite(url.hostname)) return { error: NO_SITE };
  return [...own, EXAMPLE].includes(url.hostname) ? { url: null, host: EXAMPLE } : { url: url.href, host: url.host };
}
